import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Review, StorefrontBootstrap } from '../types';

interface StorefrontContextValue {
  data: StorefrontBootstrap | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  getSetting: (key: string, fallback?: string) => string;
  getContent: (key: string, fallback?: string) => string;
  getContentImage: (key: string, fallback?: string) => string;
  getWhatsAppHref: (prefilledMessage?: string) => string;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);
const STOREFRONT_SYNC_CHANNEL = 'bigname-storefront-sync';
const STOREFRONT_SYNC_KEY = 'bigname_storefront_updated_at';

export function dedupeReviewsList(reviews: Review[]): Review[] {
  const seenIds = new Set<number>();
  const seenContent = new Set<string>();
  const out: Review[] = [];
  for (const rev of reviews) {
    if (rev.status && rev.status !== 'approved') continue;
    if (seenIds.has(rev.id)) continue;
    const sig = `${(rev.customer_name || '').trim().toLowerCase()}|${rev.rating}|${(rev.comment || '').trim().toLowerCase()}`;
    if (seenContent.has(sig)) continue;
    seenIds.add(rev.id);
    seenContent.add(sig);
    out.push(rev);
  }
  return out;
}

export function notifyStorefrontUpdated(): void {
  try {
    localStorage.setItem(STOREFRONT_SYNC_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(STOREFRONT_SYNC_CHANNEL);
      ch.postMessage({ updatedAt: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
}

export function formatNaira(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return 'Price pending';
  return `₦${Number(amount).toLocaleString('en-NG')}`;
}

export function normalizeWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length >= 13) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length === 10) return `234${digits}`;
  return digits || '2348053569549';
}

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<StorefrontBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/bootstrap', { cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load restaurant data.');
      const json = (await res.json()) as StorefrontBootstrap;
      setData({
        ...json,
        reviews: dedupeReviewsList(json.reviews ?? []),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load storefront.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void reload();
      }
    };
    const handleFocus = () => {
      void reload();
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STOREFRONT_SYNC_KEY) {
        void reload();
      }
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(STOREFRONT_SYNC_CHANNEL);
        channel.onmessage = () => {
          void reload();
        };
      }
    } catch {
      // Ignore BroadcastChannel unavailability
    }

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
      channel?.close();
    };
  }, [reload]);

  const getSetting = useCallback(
    (key: string, fallback = '') => data?.settings?.[key] ?? fallback,
    [data]
  );

  const getContent = useCallback(
    (key: string, fallback = '') => data?.content?.[key]?.content_value ?? fallback,
    [data]
  );

  const getContentImage = useCallback(
    (key: string, fallback = '') => data?.content?.[key]?.image_url || fallback,
    [data]
  );

  const getWhatsAppHref = useCallback(
    (prefilledMessage?: string) => {
      const num = normalizeWhatsAppDigits(data?.settings?.whatsapp_number || '08053569549');
      const base = `https://wa.me/${num}`;
      return prefilledMessage ? `${base}?text=${encodeURIComponent(prefilledMessage)}` : base;
    },
    [data]
  );

  return (
    <StorefrontContext.Provider
      value={{
        data,
        loading,
        error,
        reload,
        getSetting,
        getContent,
        getContentImage,
        getWhatsAppHref,
      }}
    >
      {children}
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) throw new Error('useStorefront must be used inside StorefrontProvider');
  return ctx;
}
