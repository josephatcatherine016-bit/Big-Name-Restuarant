import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { useStorefront } from '../../../context/StorefrontContext';
import type { GalleryImage, HeroSlide } from '../../../types';
import { FoodImage } from '../../../components/FoodImage';
import { uploadAdminImage } from '../../../lib/uploadAdminImage';

interface ContentRow {
  key: string;
  section: string;
  label: string;
  content_value: string;
  image_url: string;
  is_visible: number;
}

export function ContentCmsSection({ mode }: { mode: 'homepage' | 'slides' | 'gallery' | 'about' }) {
  const { adminFetch } = useAdminAuth();
  const { reload: reloadStorefront } = useStorefront();

  const [slides, setSlides] = useState<HeroSlide[]>([]);
  const [contentRows, setContentRows] = useState<ContentRow[]>([]);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [galleryForm, setGalleryForm] = useState<{
    id?: number;
    title: string;
    description: string;
    category: string;
    image_url: string;
    sort_order: string;
    is_active: boolean;
  } | null>(null);

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const readError = async (res: Response, fallback: string) => {
    try {
      const json = await res.json();
      return json.error || fallback;
    } catch {
      return fallback;
    }
  };

  const loadData = useCallback(async () => {
    if (mode === 'slides') {
      const res = await adminFetch('/api/admin/slides');
      if (res.ok) setSlides((await res.json()).slides ?? []);
    } else if (mode === 'gallery') {
      const res = await adminFetch('/api/admin/gallery');
      if (res.ok) setGallery((await res.json()).images ?? []);
    } else {
      const res = await adminFetch('/api/admin/content');
      if (res.ok) setContentRows((await res.json()).content ?? []);
    }
  }, [adminFetch, mode]);

  useEffect(() => {
    setMsg(null);
    setErrMsg(null);
    void loadData();
  }, [loadData]);

  const uploadImage = async (file: File, key: string) => {
    setErrMsg(null);
    setUploadingKey(key);
    try {
      const result = await uploadAdminImage(adminFetch, file);
      if (!result.url) {
        setErrMsg(result.error || 'Image upload failed. Please try again.');
        return null;
      }
      return result.url;
    } finally {
      setUploadingKey(null);
    }
  };

  const saveSlide = async (slide: HeroSlide, customMessage?: string) => {
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch(`/api/admin/slides/${slide.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        headline: slide.headline,
        description: slide.description,
        button_label: slide.button_label,
        button_link: slide.button_link,
        image_url: slide.image_url,
        is_enabled: slide.is_enabled === 1,
      }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, `Failed to save Slide #${slide.slide_order}.`));
      return false;
    }
    setMsg(customMessage || `Slide #${slide.slide_order} updated and live on public website.`);
    await loadData();
    await reloadStorefront();
    return true;
  };

  const saveAllSlides = async () => {
    setErrMsg(null);
    setMsg(null);
    for (const slide of slides) {
      const res = await adminFetch(`/api/admin/slides/${slide.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          headline: slide.headline,
          description: slide.description,
          button_label: slide.button_label,
          button_link: slide.button_link,
          image_url: slide.image_url,
          is_enabled: slide.is_enabled === 1,
        }),
      });
      if (!res.ok) {
        setErrMsg(await readError(res, `Failed to save Slide #${slide.slide_order}.`));
        return;
      }
    }
    setMsg('All homepage slides saved and live on public website.');
    await loadData();
    await reloadStorefront();
  };

  const moveSlide = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setErrMsg(null);
    setMsg(null);
    const reordered = [...slides];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(target, 0, moved);
    const res = await adminFetch('/api/admin/slides/reorder', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: reordered.map((s) => s.id) }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to reorder slides.'));
      return;
    }
    setMsg('Slide order updated.');
    await loadData();
    await reloadStorefront();
  };

  const saveContentRows = async (rowsToSave: ContentRow[], customMessage?: string) => {
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch('/api/admin/content', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: rowsToSave }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to save website content.'));
      return false;
    }
    setMsg(customMessage || 'Content saved and live on public website.');
    await loadData();
    await reloadStorefront();
    return true;
  };

  const saveGalleryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryForm) return;
    setErrMsg(null);
    setMsg(null);
    const url = galleryForm.id ? `/api/admin/gallery/${galleryForm.id}` : '/api/admin/gallery';
    const method = galleryForm.id ? 'PUT' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...galleryForm,
        sort_order: Number(galleryForm.sort_order || 0),
      }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to save gallery image.'));
      return;
    }
    setGalleryForm(null);
    setMsg('Gallery updated and live on public website.');
    await loadData();
    await reloadStorefront();
  };

  const filteredContent =
    mode === 'about'
      ? contentRows.filter((c) => c.section === 'about')
      : contentRows.filter((c) => c.section !== 'about');

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && !galleryForm && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
          {errMsg}
        </div>
      )}

      {mode === 'slides' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Homepage Slider Management (3 Slide Positions)</h1>
              <p className="text-xs text-neutral-400 mt-1">
                Edit headlines, descriptions, CTA buttons, images, order, and active state for all three homepage hero slides.
              </p>
            </div>
            <button
              type="button"
              onClick={saveAllSlides}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              <Save className="w-4 h-4" />
              Save All Slides
            </button>
          </div>

          <div className="space-y-5">
            {slides.map((slide, idx) => (
              <div key={slide.id} className="p-5 rounded-xl bg-[#111111] border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="font-bold text-white">Slide Position #{idx + 1}</div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlide(idx, -1)}
                      className="p-1.5 rounded bg-white/10 disabled:opacity-30 cursor-pointer"
                      aria-label="Move slide up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => moveSlide(idx, 1)}
                      className="p-1.5 rounded bg-white/10 disabled:opacity-30 cursor-pointer"
                      aria-label="Move slide down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <label className="flex items-center gap-2 text-xs ml-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={slide.is_enabled === 1}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s) => (s.id === slide.id ? { ...s, is_enabled: e.target.checked ? 1 : 0 } : s))
                          )
                        }
                        className="accent-[#FFD700]"
                      />
                      Enabled
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-4 space-y-2">
                    <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#181818]">
                      <FoodImage src={slide.image_url} alt={slide.headline} />
                    </div>
                    <label className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded bg-white/10 text-xs font-semibold cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingKey === `slide-${slide.id}` ? 'Uploading & Saving...' : 'Replace Slide Image'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploadingKey === `slide-${slide.id}`}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          const url = await uploadImage(f, `slide-${slide.id}`);
                          if (url) {
                            const updatedSlide = { ...slide, image_url: url };
                            setSlides((prev) =>
                              prev.map((s) => (s.id === slide.id ? updatedSlide : s))
                            );
                            await saveSlide(
                              updatedSlide,
                              `Slide #${idx + 1} image uploaded and published to public website.`
                            );
                          }
                        }}
                      />
                    </label>
                  </div>

                  <div className="lg:col-span-8 space-y-3 text-sm">
                    <div className="space-y-1">
                      <label className="text-xs text-neutral-400">Headline</label>
                      <input
                        type="text"
                        value={slide.headline}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s) => (s.id === slide.id ? { ...s, headline: e.target.value } : s))
                          )
                        }
                        className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-neutral-400">Description</label>
                      <textarea
                        rows={2}
                        value={slide.description}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s) => (s.id === slide.id ? { ...s, description: e.target.value } : s))
                          )
                        }
                        className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-neutral-400">Button Text</label>
                        <input
                          type="text"
                          value={slide.button_label}
                          onChange={(e) =>
                            setSlides((prev) =>
                              prev.map((s) => (s.id === slide.id ? { ...s, button_label: e.target.value } : s))
                            )
                          }
                          className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-neutral-400">Button Destination (e.g. /menu, /contact)</label>
                        <input
                          type="text"
                          value={slide.button_link}
                          onChange={(e) =>
                            setSlides((prev) =>
                              prev.map((s) => (s.id === slide.id ? { ...s, button_link: e.target.value } : s))
                            )
                          }
                          className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white font-sans text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => saveSlide(slide)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Slide #{idx + 1}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(mode === 'homepage' || mode === 'about') && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-white">
                {mode === 'about' ? 'About Us Content Management' : 'Homepage & Website Copy Management'}
              </h1>
              <p className="text-xs text-neutral-400 mt-1">
                Edit public headings, story text, mission/vision/values, and accompanying photography.
              </p>
            </div>
            <button
              type="button"
              onClick={() => saveContentRows(filteredContent)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save All Changes
            </button>
          </div>

          <div className="space-y-4">
            {filteredContent.map((row) => (
              <div key={row.key} className="p-5 rounded-xl bg-[#111111] border border-white/10 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#FFD700]">{row.label}</span>
                  <span className="text-neutral-500 capitalize">{row.section.replace('_', ' ')}</span>
                </div>
                <textarea
                  rows={row.content_value.length > 100 ? 3 : 2}
                  value={row.content_value}
                  onChange={(e) =>
                    setContentRows((prev) =>
                      prev.map((c) => (c.key === row.key ? { ...c, content_value: e.target.value } : c))
                    )
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white"
                />
                {(row.image_url || row.key === 'home_intro_heading' || row.key === 'event_promo_heading' || row.key === 'about_intro') && (
                  <div className="space-y-2">
                    {row.image_url && (
                      <div className="w-36 aspect-[16/10] rounded-lg overflow-hidden bg-[#181818]">
                        <FoodImage src={row.image_url} alt={row.label} />
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2 items-center">
                      <input
                        type="text"
                        value={row.image_url}
                        onChange={(e) =>
                          setContentRows((prev) =>
                            prev.map((c) => (c.key === row.key ? { ...c, image_url: e.target.value } : c))
                          )
                        }
                        placeholder="Section Image URL"
                        className="flex-1 w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-white/10 text-xs font-semibold cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingKey === `content-${row.key}` ? 'Uploading & Saving...' : 'Upload Image'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={uploadingKey === `content-${row.key}`}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            const url = await uploadImage(f, `content-${row.key}`);
                            if (url) {
                              const updatedRow = { ...row, image_url: url };
                              setContentRows((prev) =>
                                prev.map((c) => (c.key === row.key ? updatedRow : c))
                              );
                              await saveContentRows(
                                [updatedRow],
                                `${row.label} image uploaded and published to public website.`
                              );
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'gallery' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-white">Gallery Management</h1>
              <p className="text-xs text-neutral-400 mt-1">
                Upload new photos, replace placeholder imagery, organize categories, and adjust display order.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrMsg(null);
                setMsg(null);
                setGalleryForm({
                  title: '',
                  description: '',
                  category: 'Food Photography',
                  image_url: '',
                  sort_order: String(gallery.length + 1),
                  is_active: true,
                });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Upload Gallery Image
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {gallery.map((img) => (
              <div key={img.id} className="p-4 rounded-xl bg-[#111111] border border-white/10 space-y-3">
                <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#181818]">
                  <FoodImage src={img.image_url} alt={img.title} />
                </div>
                <div>
                  <div className="text-xs text-[#FFD700]">
                    {img.category} · Order #{img.sort_order}
                  </div>
                  <div className="font-semibold text-white text-sm">{img.title}</div>
                  <p className="text-xs text-neutral-400 line-clamp-2 mt-1">{img.description}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setErrMsg(null);
                      setMsg(null);
                      setGalleryForm({
                        id: img.id,
                        title: img.title,
                        description: img.description,
                        category: img.category,
                        image_url: img.image_url,
                        sort_order: String(img.sort_order),
                        is_active: img.is_active === 1,
                      });
                    }}
                    className="flex-1 py-1.5 rounded bg-white/10 text-xs font-semibold cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]"
                  >
                    Edit / Replace
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setErrMsg(null);
                      setMsg(null);
                      const res = await adminFetch(`/api/admin/gallery/${img.id}`, { method: 'DELETE' });
                      if (!res.ok) {
                        setErrMsg(await readError(res, 'Failed to delete gallery photo.'));
                        return;
                      }
                      setMsg('Gallery photo deleted.');
                      await loadData();
                      await reloadStorefront();
                    }}
                    className="px-3 py-1.5 rounded bg-red-600/20 text-red-300 text-xs cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {galleryForm && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
              <form onSubmit={saveGalleryItem} className="bg-[#111111] border border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-3 my-8">
                <h3 className="font-bold text-white">{galleryForm.id ? 'Edit Gallery Photo' : 'Add Gallery Photo'}</h3>
                {errMsg && (
                  <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                    {errMsg}
                  </div>
                )}
                {galleryForm.image_url && (
                  <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#181818]">
                    <FoodImage src={galleryForm.image_url} alt={galleryForm.title || 'Gallery preview'} />
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Title"
                  value={galleryForm.title}
                  onChange={(e) => setGalleryForm({ ...galleryForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Category (e.g. Native Dishes, Events, Drinks & Bar)"
                  value={galleryForm.category}
                  onChange={(e) => setGalleryForm({ ...galleryForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <textarea
                  rows={2}
                  placeholder="Description"
                  value={galleryForm.description}
                  onChange={(e) => setGalleryForm({ ...galleryForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Image URL"
                    value={galleryForm.image_url}
                    onChange={(e) => setGalleryForm({ ...galleryForm, image_url: e.target.value })}
                    className="flex-1 px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded bg-white/10 text-xs cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingKey === 'gallery' ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploadingKey === 'gallery'}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const url = await uploadImage(f, 'gallery');
                        if (url) setGalleryForm((prev) => (prev ? { ...prev, image_url: url } : prev));
                      }}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <label className="text-neutral-400 mr-2">Order</label>
                    <input
                      type="number"
                      value={galleryForm.sort_order}
                      onChange={(e) => setGalleryForm({ ...galleryForm, sort_order: e.target.value })}
                      className="w-20 px-2 py-1 rounded bg-[#080808] border border-white/15 text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={galleryForm.is_active}
                      onChange={(e) => setGalleryForm({ ...galleryForm, is_active: e.target.checked })}
                      className="accent-[#FFD700]"
                    />
                    Visible
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setGalleryForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" disabled={uploadingKey === 'gallery'} className="px-4 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer disabled:opacity-50">
                    Save Photo
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
