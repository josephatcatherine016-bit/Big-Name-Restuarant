const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareUploadFile(file: File): Promise<{ blob: Blob; filename: string; dataUrl?: string }> {
  // Compress large camera photos so uploads stay fast and under the 6MB limit
  if (file.size <= 2 * 1024 * 1024) {
    return { blob: file, filename: file.name };
  }

  try {
    const dataUrl = await readFileAsDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image.'));
      el.src = dataUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, filename: file.name };

    ctx.drawImage(img, 0, 0, width, height);
    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outMime, 0.85));
    if (!blob) return { blob: file, filename: file.name };
    return { blob, filename: file.name };
  } catch {
    return { blob: file, filename: file.name };
  }
}

export async function uploadAdminImage(
  adminFetch: (input: string, init?: RequestInit) => Promise<Response>,
  file: File
): Promise<{ url: string | null; error?: string }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { url: null, error: 'Only JPG, PNG, or WEBP images are allowed.' };
  }

  try {
    const prepared = await prepareUploadFile(file);
    if (prepared.blob.size > MAX_UPLOAD_BYTES) {
      return { url: null, error: 'Image is too large. Please choose an image under 6MB.' };
    }

    // Primary path: multipart FormData upload
    try {
      const fd = new FormData();
      fd.append('image', prepared.blob, prepared.filename);
      const res = await adminFetch('/api/admin/upload', { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.url) {
        return { url: String(json.url) };
      }
      if (res.status === 401) {
        return { url: null, error: 'Session expired. Please sign in again.' };
      }
      if (res.status >= 400 && res.status < 500 && json.error) {
        return { url: null, error: String(json.error) };
      }
    } catch {
      // Fall through to JSON base64 upload when multipart fetch fails in proxy/network
    }

    // Fallback path: JSON base64 upload
    const dataUrl = prepared.dataUrl || (await readFileAsDataUrl(prepared.blob));
    const fallbackRes = await adminFetch('/api/admin/upload-base64', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });
    const fallbackJson = await fallbackRes.json().catch(() => ({}));
    if (fallbackRes.ok && fallbackJson.url) {
      return { url: String(fallbackJson.url) };
    }
    return {
      url: null,
      error: String(fallbackJson.error || 'Image upload failed. Please try again.'),
    };
  } catch (err) {
    return {
      url: null,
      error: err instanceof Error ? err.message : 'Image upload failed. Please try again.',
    };
  }
}
