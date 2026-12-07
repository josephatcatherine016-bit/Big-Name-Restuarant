import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_PUBLIC_MEDIA_BUCKET = 'public-media';
export const SUPABASE_RECEIPTS_BUCKET = 'receipts';

let cachedAdminClient: SupabaseClient | null = null;
let bucketsEnsured = false;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_ANON_KEY?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdminClient) return cachedAdminClient;
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.');
  }
  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return cachedAdminClient;
}

export function createSupabaseAuthClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured.');
  }
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function ensureSupabaseBuckets(): Promise<void> {
  if (bucketsEnsured) return;
  const supabase = getSupabaseAdmin();
  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    const existing = new Set((buckets ?? []).map((b) => b.id));

    if (!existing.has(SUPABASE_PUBLIC_MEDIA_BUCKET)) {
      await supabase.storage.createBucket(SUPABASE_PUBLIC_MEDIA_BUCKET, {
        public: true,
        fileSizeLimit: 6 * 1024 * 1024,
      });
    }
    if (!existing.has(SUPABASE_RECEIPTS_BUCKET)) {
      await supabase.storage.createBucket(SUPABASE_RECEIPTS_BUCKET, {
        public: false,
        fileSizeLimit: 5 * 1024 * 1024,
      });
    }
    bucketsEnsured = true;
  } catch (err) {
    console.error('Supabase storage bucket check warning:', err);
  }
}

export async function logSupabaseActivity(
  actorUsername: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string
) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('activity_logs').insert({
      actor_username: actorUsername,
      action,
      entity_type: entityType,
      entity_id: entityId != null ? String(entityId) : null,
      details: details ?? null,
    });
  } catch (err) {
    console.error('Failed to log activity to Supabase:', err);
  }
}

export async function createSupabaseAdminNotification(
  type: string,
  title: string,
  message: string,
  link?: string
) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('admin_notifications').insert({
      type,
      title,
      message,
      link: link ?? null,
    });
  } catch (err) {
    console.error('Failed to save admin notification to Supabase:', err);
  }
}
