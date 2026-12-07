import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useStorefront } from '../../context/StorefrontContext';

export function AdminLoginPage() {
  const { user, checkingSession, setSession } = useAdminAuth();
  const { getSetting } = useStorefront();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget =
    (location.state as { from?: string } | null)?.from?.startsWith('/admin') &&
    (location.state as { from?: string } | null)?.from !== '/admin/login'
      ? (location.state as { from?: string }).from!
      : '/admin/dashboard';

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authProvider, setAuthProvider] = useState<'local' | 'supabase'>('local');
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<'login' | 'setup' | 'forgot'>('login');

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot/Reset fields
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [recoveryAccessToken, setRecoveryAccessToken] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'apply'>('request');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const logoUrl = getSetting(
    'logo_url',
    '/assets/aistudio/WhatsApp_Image_2026-12-04_at_11.15.11_AM_cfd1c1e5.jpeg'
  );

  useEffect(() => {
    if (checkingSession) return;
    if (user) {
      navigate(redirectTarget, { replace: true });
      return;
    }

    // Detect Supabase recovery link hash (#access_token=...&type=recovery)
    if (window.location.hash) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashToken = hashParams.get('access_token');
      const hashType = hashParams.get('type');
      if (hashToken && hashType === 'recovery') {
        setRecoveryAccessToken(hashToken);
        setMode('forgot');
        setResetStep('apply');
        setInfoMsg('Recovery session verified. Set your new administrator password below.');
        window.history.replaceState(null, '', window.location.pathname);
      }
    }

    fetch('/api/admin/auth/status', { credentials: 'include', cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) {
          setError(json.error || 'Unable to reach authentication service.');
          return;
        }
        setNeedsSetup(Boolean(json.needsSetup));
        setAuthProvider(json.authProvider === 'supabase' ? 'supabase' : 'local');
        if (json.supabaseConfigured && json.supabaseSchemaReady === false) {
          setSchemaNotice(
            'Supabase credentials are present, but the Supabase SQL schema tables have not been created yet. Run supabase/schema.sql in Supabase SQL Editor to activate Supabase Auth.'
          );
        } else {
          setSchemaNotice(null);
        }
        if (json.needsSetup) setMode('setup');
      })
      .catch(() => {
        setError('Unable to reach authentication service.');
      })
      .finally(() => setCheckingStatus(false));
  }, [checkingSession, user, navigate, redirectTarget]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.user) {
        setError(json.error || 'Invalid credentials.');
        return;
      }
      setSession(json.token || '', json.user);
      navigate(redirectTarget, { replace: true });
    } catch {
      setError('Unable to sign in. Check network connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/bootstrap', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ username, fullName, email, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.user) {
        setError(json.error || 'Setup failed.');
        return;
      }
      setSession(json.token || '', json.user);
      navigate('/admin/dashboard', { replace: true });
    } catch {
      setError('Unable to initialize administrator account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier: resetIdentifier }),
      });
      const json = await res.json();
      setInfoMsg(json.message);
      setResetStep('apply');
    } catch {
      setError('Unable to submit password reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          username: resetIdentifier,
          token: resetToken,
          accessToken: recoveryAccessToken || undefined,
          recoveryKey,
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Password reset failed.');
        return;
      }
      setInfoMsg(json.message);
      setRecoveryAccessToken('');
      setMode('login');
    } catch {
      setError('Network error resetting password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111111] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-3">
          <Link to="/" className="inline-block">
            <img
              src={logoUrl}
              alt="BIG NAME Restaurant, Bar & Event Centre"
              className="h-20 w-auto mx-auto object-contain rounded"
              referrerPolicy="no-referrer"
            />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">
              {mode === 'setup'
                ? 'Claim Primary Admin Account'
                : mode === 'forgot'
                ? 'Reset Admin Password'
                : 'Administrator Sign In'}
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              {mode === 'setup'
                ? 'No administrator exists yet. Create your secure owner account below.'
                : 'Private management portal for BIG NAME Restaurant, Bar & Event Centre.'}
            </p>
          </div>
        </div>

        {schemaNotice && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
            {schemaNotice}
          </div>
        )}

        {checkingSession || checkingStatus ? (
          <div className="py-8 text-center text-sm text-neutral-400">Checking security status...</div>
        ) : mode === 'setup' && needsSetup ? (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div className="p-3 rounded-lg bg-[#FFD700]/10 border border-[#FFD700]/30 text-xs text-[#FFD700] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>One-time setup: This form locks permanently once the first administrator account is created.</span>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Username *</label>
              <input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Restaurant Owner"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">
                {authProvider === 'supabase'
                  ? 'Email (Required for Supabase Auth) *'
                  : 'Email (Optional — for password recovery)'}
              </label>
              <input
                type="email"
                required={authProvider === 'supabase'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Password (min 8 characters) *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Confirm Password *</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg bg-[#FFD700] text-[#080808] font-bold text-sm hover:bg-[#E6B800] cursor-pointer"
            >
              {loading ? 'Creating Account...' : 'Create Admin Account & Enter Dashboard'}
            </button>
          </form>
        ) : mode === 'forgot' ? (
          <div className="space-y-4">
            {resetStep === 'request' ? (
              <form onSubmit={handleForgotRequest} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-300">Username or Email</label>
                  <input
                    type="text"
                    required
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                  />
                </div>
                {error && <p className="text-xs text-red-400">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg bg-[#FFD700] text-[#080808] font-bold text-sm hover:bg-[#E6B800] cursor-pointer"
                >
                  Request Reset
                </button>
              </form>
            ) : (
              <form onSubmit={handleApplyReset} className="space-y-3">
                {infoMsg && <p className="text-xs text-[#FFD700]">{infoMsg}</p>}
                {!recoveryAccessToken && authProvider === 'local' && (
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-300">Email Reset Token (or leave empty if using Recovery Key)</label>
                    <input
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white"
                    />
                  </div>
                )}
                {!recoveryAccessToken && (
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-300">Server Recovery Key (ADMIN_RECOVERY_KEY, optional)</label>
                    <input
                      type="password"
                      value={recoveryKey}
                      onChange={(e) => setRecoveryKey(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs text-neutral-300">New Password (min 8 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white"
                  />
                </div>
                {error && <p className="text-xs text-red-400">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg bg-[#FFD700] text-[#080808] font-bold text-sm hover:bg-[#E6B800] cursor-pointer"
                >
                  Save New Password
                </button>
              </form>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setRecoveryAccessToken('');
                setError(null);
              }}
              className="w-full text-xs text-neutral-400 hover:text-white cursor-pointer"
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            {infoMsg && (
              <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
                {infoMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">
                {authProvider === 'supabase' ? 'Username or Email' : 'Username'}
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-bold text-sm hover:bg-[#E6B800] cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {loading ? 'Signing In...' : 'Sign In to Dashboard'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setResetStep('request');
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-neutral-400 hover:text-[#FFD700] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Forgot Password?
              </button>
              <Link to="/" className="text-neutral-400 hover:text-white">
                Public Website →
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
