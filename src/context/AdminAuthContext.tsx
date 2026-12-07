import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AdminUser } from '../types';

interface AdminAuthContextValue {
  token: string | null;
  user: AdminUser | null;
  checkingSession: boolean;
  setSession: (token: string, user: AdminUser) => void;
  clearSession: () => void;
  logout: () => Promise<void>;
  adminFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

function isJwtNearExpiry(token: string | null, bufferSeconds = 60): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now() + bufferSeconds * 1000;
  } catch {
    return false;
  }
}

function normalizeHeaders(initHeaders?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (!initHeaders) return headers;
  if (initHeaders instanceof Headers) {
    initHeaders.forEach((value, key) => {
      headers[key] = value;
    });
  } else if (Array.isArray(initHeaders)) {
    for (const [key, value] of initHeaders) {
      headers[key] = value;
    }
  } else {
    Object.assign(headers, initHeaders);
  }
  return headers;
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  // Keep optional Bearer token strictly in React memory; persist sessions server-side via HttpOnly cookies
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);

  const tokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback((newToken: string | null, newUser: AdminUser | null) => {
    tokenRef.current = newToken || null;
    setToken(newToken || null);
    setUser(newUser);
    setCheckingSession(false);
  }, []);

  const clearSession = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setCheckingSession(false);
  }, []);

  const setSession = useCallback(
    (newToken: string, newUser: AdminUser) => {
      applySession(newToken || null, newUser);
    },
    [applySession]
  );

  const refreshSession = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async (): Promise<string | null> => {
      try {
        const res = await fetch('/api/admin/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!res.ok) {
          return null;
        }
        const json = (await res.json().catch(() => ({}))) as { token?: string; user?: AdminUser };
        if (!json.user) {
          return null;
        }
        const nextToken = json.token || null;
        applySession(nextToken, json.user);
        return nextToken;
      } catch {
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, [applySession]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/me', {
      credentials: 'include',
      cache: 'no-store',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then(async (res) => {
        if (!active) return;
        if (res.ok) {
          const json = (await res.json()) as { user?: AdminUser; token?: string };
          if (json.user) {
            applySession(json.token || null, json.user);
          }
          return;
        }
        if (res.status === 401) {
          const refreshedToken = await refreshSession();
          if (active && !refreshedToken) {
            // Leave unauthenticated cleanly
          }
        }
      })
      .catch(() => {
        // Ignore network failure while checking existing session cookie
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [applySession, refreshSession]);

  const logout = useCallback(async () => {
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      const activeToken = tokenRef.current;
      if (activeToken) {
        headers.Authorization = `Bearer ${activeToken}`;
      }
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {
      // Ignore network errors on logout
    }
    clearSession();
  }, [clearSession]);

  const adminFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      let activeToken = tokenRef.current;
      if (activeToken && isJwtNearExpiry(activeToken, 60)) {
        const refreshed = await refreshSession();
        if (refreshed !== null) {
          activeToken = refreshed;
        }
      }

      const execute = (authToken: string | null) => {
        const headers = normalizeHeaders(init.headers);
        if (authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        return fetch(input, {
          ...init,
          credentials: 'include',
          cache: 'no-store',
          headers,
        });
      };

      let res = await execute(activeToken);
      if (res.status === 401) {
        const refreshedToken = await refreshSession();
        if (refreshedToken || tokenRef.current) {
          res = await execute(refreshedToken || tokenRef.current);
        }
        if (res.status === 401) {
          clearSession();
        }
      }
      return res;
    },
    [refreshSession, clearSession]
  );

  return (
    <AdminAuthContext.Provider
      value={{ token, user, checkingSession, setSession, clearSession, logout, adminFetch }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
