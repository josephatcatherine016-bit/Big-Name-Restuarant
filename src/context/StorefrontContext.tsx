import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { StorefrontBootstrap } from '../types';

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
      setData(json);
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
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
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
