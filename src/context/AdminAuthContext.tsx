import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  // Keep optional Bearer token strictly in React memory; persist sessions server-side via HttpOnly cookies
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);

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
          const json = (await res.json()) as { user?: AdminUser };
          if (json.user) {
            setUser(json.user);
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
  }, []);

  const setSession = useCallback((newToken: string, newUser: AdminUser) => {
    setToken(newToken);
    setUser(newUser);
    setCheckingSession(false);
  }, []);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    setCheckingSession(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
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
  }, [token, clearSession]);

  const adminFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (init.headers) {
        if (init.headers instanceof Headers) {
          init.headers.forEach((value, key) => {
            headers[key] = value;
          });
        } else if (Array.isArray(init.headers)) {
          for (const [key, value] of init.headers) {
            headers[key] = value;
          }
        } else {
          Object.assign(headers, init.headers);
        }
      }
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(input, {
        ...init,
        credentials: 'include',
        cache: 'no-store',
        headers,
      });
      if (res.status === 401) {
        clearSession();
      }
      return res;
    },
    [token, clearSession]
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

