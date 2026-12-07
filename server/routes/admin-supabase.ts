import crypto from 'node:crypto';
import path from 'node:path';
import { type NextFunction, type Response, Router } from 'express';
import multer from 'multer';
import {
  ADMIN_REFRESH_COOKIE,
  type AdminRequest,
  type AdminUser,
  clearAdminSessionCookie,
  extractAdminToken,
  parseCookies,
  setAdminSessionCookie,
  setCookieWithName,
  verifyCookieCsrf,
} from '../auth.ts';
import {
  createSupabaseAuthClient,
  ensureSupabaseBuckets,
  getSupabaseAdmin,
  logSupabaseActivity,
  SUPABASE_PUBLIC_MEDIA_BUCKET,
  SUPABASE_RECEIPTS_BUCKET,
} from '../supabase.ts';
import { formatNaira, sendCustomerEmail } from '../notify.ts';

export const adminSupabaseRouter = Router();

const publicImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, or WEBP images up to 6MB are allowed.'));
    }
  },
});

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseOptionalInt(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function parseIntOrZero(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function parsePermissions(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function hasPermission(user: AdminUser, permission: string): boolean {
  if (user.permissions.includes('*')) return true;
  return user.permissions.includes(permission);
}

async function getSupabaseAdminCount(): Promise<number> {
  const supabase = getSupabaseAdmin();
  const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true });
  return count ?? 0;
}

let lastSyncedEnvAdminFingerprint = '';

interface RefreshOutcome {
  accessToken: string;
  refreshToken: string | null;
  user: NonNullable<Awaited<ReturnType<ReturnType<typeof getSupabaseAdmin>['auth']['getUser']>>['data']['user']>;
}

const refreshInFlight = new Map<string, Promise<RefreshOutcome | null>>();

async function refreshSupabaseSessionSingleFlight(refreshToken: string): Promise<RefreshOutcome | null> {
  const existingPromise = refreshInFlight.get(refreshToken);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<RefreshOutcome | null> => {
    try {
      const authClient = createSupabaseAuthClient();
      const { data: refreshed, error } = await authClient.auth.refreshSession({
        refresh_token: refreshToken,
      });
      if (error || !refreshed?.session?.access_token || !refreshed?.user) {
        return null;
      }
      return {
        accessToken: refreshed.session.access_token,
        refreshToken: refreshed.session.refresh_token ?? null,
        user: refreshed.user,
      };
    } catch {
      return null;
    } finally {
      refreshInFlight.delete(refreshToken);
    }
  })();

  refreshInFlight.set(refreshToken, promise);
  return promise;
}

function setSupabaseSessionCookies(
  req: AdminRequest | Parameters<typeof setAdminSessionCookie>[0],
  res: Response,
  accessToken: string,
  refreshToken?: string | null
) {
  setAdminSessionCookie(req, res, accessToken);
  if (refreshToken) {
    setCookieWithName(req, res, ADMIN_REFRESH_COOKIE, refreshToken, 60 * 60 * 24 * 30);
  }
}

async function findSupabaseAuthUserByEmail(email: string) {
  const supabase = getSupabaseAdmin();
  for (let page = 1; page <= 5; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    const matched = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (matched) return matched;
    if (data.users.length < 200) break;
  }
  return null;
}

function getEnvAdminConfig(): { envUser: string; envEmail: string; envPass: string } | null {
  const explicitEmail = process.env.ADMIN_EMAIL?.trim() || '';
  const envUser =
    process.env.ADMIN_USERNAME?.trim() ||
    (explicitEmail ? explicitEmail.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'admin' : '');
  const envPass = process.env.ADMIN_PASSWORD?.trim() || '';
  if (!envUser || !envPass) return null;
  const safeLocal = envUser.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'admin';
  const envEmail = explicitEmail || `${safeLocal}@bignamerestaurant.ng`;
  return { envUser, envEmail, envPass };
}

async function resolveAdminUserFromAuthUser(authUser: { id: string; email?: string | null }): Promise<AdminUser | null> {
  const supabase = getSupabaseAdmin();
  let { data: profile } = await supabase
    .from('profiles')
    .select('id, auth_user_id, username, full_name, email, phone, role_id, is_active')
    .eq('auth_user_id', authUser.id)
    .maybeSingle();

  if (!profile && authUser.email) {
    const { data: byEmail } = await supabase
      .from('profiles')
      .select('id, auth_user_id, username, full_name, email, phone, role_id, is_active')
      .ilike('email', authUser.email)
      .maybeSingle();

    if (byEmail) {
      profile = byEmail;
      if (!byEmail.auth_user_id) {
        await supabase.from('profiles').update({ auth_user_id: authUser.id }).eq('id', byEmail.id);
      }
    }
  }

  if (!profile || profile.is_active !== 1) {
    return null;
  }

  const { data: role } = await supabase
    .from('staff_roles')
    .select('name, permissions_json')
    .eq('id', profile.role_id)
    .maybeSingle();

  if (!role) {
    return null;
  }

  return {
    id: profile.id,
    username: profile.username,
    full_name: profile.full_name,
    email: profile.email,
    phone: profile.phone,
    role_id: profile.role_id,
    role_name: role.name,
    permissions: parsePermissions(role.permissions_json),
  };
}

export async function ensureSupabaseEnvAdminSeeded(): Promise<void> {
  const cfg = getEnvAdminConfig();
  if (!cfg) return;
  const { envUser, envEmail, envPass } = cfg;

  const fingerprint = crypto
    .createHash('sha256')
    .update(`${envUser}|${envEmail}|${envPass}`)
    .digest('hex');

  const supabase = getSupabaseAdmin();

  const { data: superRole } = await supabase
    .from('staff_roles')
    .select('id')
    .eq('name', 'Super Admin')
    .maybeSingle();
  if (!superRole) {
    console.warn('ensureSupabaseEnvAdminSeeded: Super Admin role missing in staff_roles.');
    return;
  }

  let { data: existingProfile } = await supabase
    .from('profiles')
    .select('id, auth_user_id, email, role_id, is_active')
    .ilike('username', envUser)
    .maybeSingle();

  if (!existingProfile) {
    const byEmail = await supabase
      .from('profiles')
      .select('id, auth_user_id, email, role_id, is_active')
      .ilike('email', envEmail)
      .maybeSingle();
    existingProfile = byEmail.data;
  }

  if (
    lastSyncedEnvAdminFingerprint === fingerprint &&
    existingProfile?.auth_user_id &&
    existingProfile.is_active === 1 &&
    existingProfile.role_id === superRole.id
  ) {
    return;
  }

  let authUserId = existingProfile?.auth_user_id ?? null;

  if (authUserId) {
    const { data: existingAuth, error: getAuthErr } = await supabase.auth.admin.getUserById(authUserId);
    if (getAuthErr || !existingAuth?.user) {
      authUserId = null;
    } else if (!existingAuth.user.email_confirmed_at) {
      // Only confirm unconfirmed accounts; do not overwrite password on every cold start
      await supabase.auth.admin.updateUserById(authUserId, { email_confirm: true });
    }
  }

  if (!authUserId) {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email: envEmail,
      password: envPass,
      email_confirm: true,
      user_metadata: { username: envUser, full_name: 'Primary Administrator' },
    });

    if (created?.user) {
      authUserId = created.user.id;
    } else if (createErr) {
      const matched = await findSupabaseAuthUserByEmail(envEmail);
      if (matched) {
        authUserId = matched.id;
        if (!matched.email_confirmed_at) {
          await supabase.auth.admin.updateUserById(matched.id, { email_confirm: true });
        }
      }
    }
  }

  if (!authUserId) return;

  if (existingProfile) {
    const needsProfileUpdate =
      existingProfile.auth_user_id !== authUserId ||
      existingProfile.role_id !== superRole.id ||
      existingProfile.is_active !== 1 ||
      (!existingProfile.email && envEmail);
    if (needsProfileUpdate) {
      await supabase
        .from('profiles')
        .update({
          auth_user_id: authUserId,
          email: existingProfile.email || envEmail,
          role_id: superRole.id,
          is_active: 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingProfile.id);
    }
  } else {
    const { error: insertErr } = await supabase.from('profiles').insert({
      auth_user_id: authUserId,
      username: envUser,
      full_name: 'Primary Administrator',
      email: envEmail,
      role_id: superRole.id,
      is_active: 1,
    });
    if (insertErr) {
      console.error('Supabase env admin profile insert error:', insertErr.message);
      return;
    }
  }

  lastSyncedEnvAdminFingerprint = fingerprint;
}

function requireSupabaseAdminAuth(requiredPermission?: string) {
  return async (req: AdminRequest, res: Response, next: NextFunction) => {
    const { token, source } = extractAdminToken(req);
    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies[ADMIN_REFRESH_COOKIE]?.trim() || null;

    if (!token && !refreshToken) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if ((source === 'cookie' || (!token && refreshToken)) && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }

    try {
      const supabase = getSupabaseAdmin();
      let activeToken = token || '';
      let authUser = null as Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user'];

      if (activeToken) {
        const { data: userData, error: userErr } = await supabase.auth.getUser(activeToken);
        if (!userErr && userData?.user) {
          authUser = userData.user;
        }
      }

      // Single-flight refresh using HttpOnly refresh cookie when JWT is missing or expired
      if (!authUser && refreshToken && verifyCookieCsrf(req)) {
        const outcome = await refreshSupabaseSessionSingleFlight(refreshToken);
        if (outcome) {
          authUser = outcome.user;
          activeToken = outcome.accessToken;
          setSupabaseSessionCookies(req, res, outcome.accessToken, outcome.refreshToken);
        }
      }

      if (!authUser) {
        res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
        return;
      }

      const adminUser = await resolveAdminUserFromAuthUser(authUser);
      if (!adminUser) {
        res.status(401).json({ error: 'Account inactive or not authorized for administration.' });
        return;
      }

      if (requiredPermission && !hasPermission(adminUser, requiredPermission)) {
        res.status(403).json({ error: 'You do not have permission for this action.' });
        return;
      }

      req.adminUser = adminUser;
      req.authToken = activeToken;
      next();
    } catch (err) {
      console.error('Supabase auth middleware error:', err);
      res.status(401).json({ error: 'Authentication verification failed.' });
    }
  };
}

// ==========================================
// SUPABASE AUTHENTICATION ROUTES
// ==========================================

adminSupabaseRouter.get('/auth/status', async (_req, res) => {
  try {
    await ensureSupabaseEnvAdminSeeded();
    const count = await getSupabaseAdminCount();
    const envConfigured = Boolean(
      (process.env.ADMIN_USERNAME?.trim() || process.env.ADMIN_EMAIL?.trim()) && process.env.ADMIN_PASSWORD?.trim()
    );
    res.json({
      needsSetup: count === 0 && !envConfigured,
      envManaged: envConfigured,
      authProvider: 'supabase',
      supabaseConfigured: true,
      supabaseSchemaReady: true,
    });
  } catch (err) {
    console.error('Supabase auth status error:', err);
    res.status(500).json({ error: 'Unable to check Supabase authentication status.' });
  }
});

adminSupabaseRouter.post('/auth/bootstrap', async (req, res) => {
  try {
    await ensureSupabaseEnvAdminSeeded();
    const envConfigured = Boolean(
      (process.env.ADMIN_USERNAME?.trim() || process.env.ADMIN_EMAIL?.trim()) && process.env.ADMIN_PASSWORD?.trim()
    );
    if (envConfigured || (await getSupabaseAdminCount()) > 0) {
      res.status(403).json({ error: 'Administrator account is already initialized.' });
      return;
    }

    const username = String(req.body?.username ?? '').trim();
    const fullName = String(req.body?.fullName ?? '').trim() || 'Restaurant Owner';
    const email = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'A valid email address is required for Supabase Auth.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    const { data: superRole } = await supabase
      .from('staff_roles')
      .select('id, name, permissions_json')
      .eq('name', 'Super Admin')
      .maybeSingle();

    if (!superRole) {
      res.status(500).json({ error: 'System roles missing in Supabase. Run supabase/schema.sql first.' });
      return;
    }

    let createdAuthUserId: string | null = null;
    let createdNewAuthUser = false;

    const { data: createdAuth, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name: fullName },
    });

    if (createdAuth?.user) {
      createdAuthUserId = createdAuth.user.id;
      createdNewAuthUser = true;
    } else if (createErr) {
      // Handle case where user already exists in Supabase Auth (e.g. created in Dashboard)
      const existingAuthUser = await findSupabaseAuthUserByEmail(email);
      if (!existingAuthUser) {
        res.status(400).json({ error: createErr.message || 'Unable to create Supabase Auth user.' });
        return;
      }
      await supabase.auth.admin.updateUserById(existingAuthUser.id, {
        password,
        email_confirm: true,
        user_metadata: { username, full_name: fullName },
      });
      createdAuthUserId = existingAuthUser.id;
    }

    if (!createdAuthUserId) {
      res.status(400).json({ error: 'Unable to initialize Supabase Auth user.' });
      return;
    }

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .insert({
        auth_user_id: createdAuthUserId,
        username,
        full_name: fullName,
        email,
        role_id: superRole.id,
        is_active: 1,
      })
      .select('*')
      .single();

    if (profErr || !profile) {
      if (createdNewAuthUser) {
        await supabase.auth.admin.deleteUser(createdAuthUserId);
      }
      res.status(400).json({ error: profErr?.message || 'Unable to save administrator profile.' });
      return;
    }

    const authClient = createSupabaseAuthClient();
    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({ email, password });
    if (signInErr || !signInData.session) {
      res.status(500).json({ error: signInErr?.message || 'Created admin account, but failed to start session.' });
      return;
    }

    setSupabaseSessionCookies(req, res, signInData.session.access_token, signInData.session.refresh_token);
    await logSupabaseActivity(username, 'BOOTSTRAP_ADMIN', 'profile', profile.id, 'Initial administrator created via Supabase Auth');

    res.status(201).json({
      token: signInData.session.access_token,
      user: {
        id: profile.id,
        username: profile.username,
        full_name: profile.full_name,
        email: profile.email,
        phone: profile.phone,
        role_id: superRole.id,
        role_name: superRole.name,
        permissions: parsePermissions(superRole.permissions_json),
      },
    });
  } catch (err) {
    console.error('Supabase bootstrap error:', err);
    res.status(500).json({ error: 'Unable to create administrator account.' });
  }
});

adminSupabaseRouter.post('/auth/login', async (req, res) => {
  try {
    await ensureSupabaseEnvAdminSeeded();
    const identifier = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!identifier || !password) {
      res.status(400).json({ error: 'Username or email and password are required.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    let { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .ilike('username', identifier)
      .maybeSingle();

    if (!profile && identifier.includes('@')) {
      const resByEmail = await supabase
        .from('profiles')
        .select('*')
        .ilike('email', identifier)
        .maybeSingle();
      profile = resByEmail.data;
    }

    const loginEmail = profile?.email || (identifier.includes('@') ? identifier : null);
    if (!loginEmail) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    const authClient = createSupabaseAuthClient();
    let { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

    // If login fails with current env admin credentials (e.g. ADMIN_PASSWORD was rotated in Vercel env), sync & retry once
    if ((signInErr || !signInData.session || !signInData.user)) {
      const envCfg = getEnvAdminConfig();
      const matchesEnvIdentifier =
        envCfg &&
        (identifier.toLowerCase() === envCfg.envUser.toLowerCase() ||
          identifier.toLowerCase() === envCfg.envEmail.toLowerCase() ||
          loginEmail.toLowerCase() === envCfg.envEmail.toLowerCase());
      if (envCfg && matchesEnvIdentifier && password === envCfg.envPass && profile?.auth_user_id) {
        await supabase.auth.admin.updateUserById(profile.auth_user_id, {
          email: envCfg.envEmail,
          password: envCfg.envPass,
          email_confirm: true,
        });
        const retryRes = await authClient.auth.signInWithPassword({
          email: envCfg.envEmail,
          password,
        });
        signInData = retryRes.data;
        signInErr = retryRes.error;
      }
    }

    if (signInErr || !signInData.session || !signInData.user) {
      const msg = (signInErr?.message || '').toLowerCase();
      if (msg.includes('email not confirmed')) {
        res.status(401).json({
          error: 'Email address is not confirmed in Supabase Auth. Confirm it in Supabase Authentication -> Users or set ADMIN_USERNAME & ADMIN_PASSWORD.',
        });
        return;
      }
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    if (!profile) {
      const resByAuth = await supabase
        .from('profiles')
        .select('*')
        .eq('auth_user_id', signInData.user.id)
        .maybeSingle();
      profile = resByAuth.data;
    }

    if (!profile && signInData.user.email) {
      const resByAuthEmail = await supabase
        .from('profiles')
        .select('*')
        .ilike('email', signInData.user.email)
        .maybeSingle();
      profile = resByAuthEmail.data;
    }

    // If profiles table is still empty and user matches configured ADMIN_EMAIL, auto-create primary Super Admin profile
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim();
    if (
      !profile &&
      envAdminEmail &&
      signInData.user.email &&
      signInData.user.email.toLowerCase() === envAdminEmail.toLowerCase() &&
      (await getSupabaseAdminCount()) === 0
    ) {
      const { data: superRole } = await supabase
        .from('staff_roles')
        .select('id')
        .eq('name', 'Super Admin')
        .maybeSingle();
      if (superRole) {
        const derivedUsername =
          process.env.ADMIN_USERNAME?.trim() ||
          signInData.user.email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '') ||
          'admin';
        const { data: createdProf } = await supabase
          .from('profiles')
          .insert({
            auth_user_id: signInData.user.id,
            username: derivedUsername,
            full_name: 'Primary Administrator',
            email: signInData.user.email,
            role_id: superRole.id,
            is_active: 1,
          })
          .select('*')
          .single();
        profile = createdProf;
      }
    }

    if (!profile || profile.is_active !== 1) {
      res.status(401).json({
        error:
          'Account inactive or missing an administrator profile. Claim your first admin account on this page or ensure your profile exists in public.profiles.',
      });
      return;
    }

    if (!profile.auth_user_id) {
      await supabase.from('profiles').update({ auth_user_id: signInData.user.id }).eq('id', profile.id);
    }

    const { data: role } = await supabase
      .from('staff_roles')
      .select('name, permissions_json')
      .eq('id', profile.role_id)
      .maybeSingle();

    if (!role) {
      res.status(401).json({ error: 'Assigned staff role missing.' });
      return;
    }

    setSupabaseSessionCookies(req, res, signInData.session.access_token, signInData.session.refresh_token);
    await logSupabaseActivity(profile.username, 'LOGIN', 'session', profile.id, 'Admin signed in via Supabase Auth');

    res.json({
      token: signInData.session.access_token,
      user: {
        id: profile.id,
        username: profile.username,
        full_name: profile.full_name,
        email: profile.email,
        phone: profile.phone,
        role_id: profile.role_id,
        role_name: role.name,
        permissions: parsePermissions(role.permissions_json),
      },
    });
  } catch (err) {
    console.error('Supabase login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

adminSupabaseRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier ?? '').trim();
    if (!identifier) {
      res.status(400).json({ error: 'Please enter your username or email address.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    let { data: profile } = await supabase
      .from('profiles')
      .select('id, username, email, full_name')
      .ilike('username', identifier)
      .maybeSingle();

    if (!profile && identifier.includes('@')) {
      const resByEmail = await supabase
        .from('profiles')
        .select('id, username, email, full_name')
        .ilike('email', identifier)
        .maybeSingle();
      profile = resByEmail.data;
    }

    if (profile?.email) {
      const authClient = createSupabaseAuthClient();
      const appUrl = process.env.APP_URL?.trim();
      await authClient.auth.resetPasswordForEmail(
        profile.email,
        appUrl ? { redirectTo: `${appUrl.replace(/\/$/, '')}/admin/login` } : undefined
      );
    }

    res.json({
      message:
        'If an account with a configured email exists, Supabase password reset instructions have been sent. You may also use ADMIN_RECOVERY_KEY below if configured.',
    });
  } catch (err) {
    console.error('Supabase forgot password error:', err);
    res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

adminSupabaseRouter.post('/auth/reset-password', async (req, res) => {
  try {
    const recoveryKey = String(req.body?.recoveryKey ?? '').trim();
    const accessToken = String(req.body?.accessToken ?? '').trim();
    const identifier = String(req.body?.username ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');

    if (!newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const supabase = getSupabaseAdmin();

    if (accessToken) {
      const { data: tokenUser, error: tokenErr } = await supabase.auth.getUser(accessToken);
      if (tokenErr || !tokenUser?.user) {
        res.status(403).json({ error: 'Password reset link is invalid or expired.' });
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('id, username, is_active')
        .eq('auth_user_id', tokenUser.user.id)
        .maybeSingle();

      if (!profile || profile.is_active !== 1) {
        res.status(403).json({ error: 'Administrator profile not active or unauthorized.' });
        return;
      }

      const { error: updErr } = await supabase.auth.admin.updateUserById(tokenUser.user.id, {
        password: newPassword,
      });
      if (updErr) {
        res.status(400).json({ error: updErr.message });
        return;
      }

      await logSupabaseActivity(profile.username, 'PASSWORD_RESET_EMAIL', 'profile', profile.id, 'Password reset via email link');
      res.json({ message: 'Password updated successfully. You may now sign in.' });
      return;
    }

    const envRecovery = process.env.ADMIN_RECOVERY_KEY?.trim();
    if (!recoveryKey || !envRecovery || recoveryKey !== envRecovery) {
      res.status(403).json({ error: 'Invalid or missing server ADMIN_RECOVERY_KEY. Or use the reset link emailed by Supabase Auth.' });
      return;
    }

    let { data: profile } = await supabase
      .from('profiles')
      .select('id, auth_user_id, username')
      .ilike('username', identifier)
      .maybeSingle();

    if (!profile && identifier.includes('@')) {
      const resByEmail = await supabase
        .from('profiles')
        .select('id, auth_user_id, username')
        .ilike('email', identifier)
        .maybeSingle();
      profile = resByEmail.data;
    }

    if (!profile || !profile.auth_user_id) {
      res.status(404).json({ error: 'Matching administrator account not found.' });
      return;
    }

    const { error: updErr } = await supabase.auth.admin.updateUserById(profile.auth_user_id, {
      password: newPassword,
    });
    if (updErr) {
      res.status(400).json({ error: updErr.message });
      return;
    }

    await logSupabaseActivity(profile.username, 'PASSWORD_RESET_RECOVERY', 'profile', profile.id, 'Password reset via recovery key');
    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('Supabase reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

adminSupabaseRouter.post('/auth/refresh', async (req: AdminRequest, res) => {
  if (!verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  const cookies = parseCookies(req.headers.cookie);
  const refreshToken = cookies[ADMIN_REFRESH_COOKIE]?.trim() || null;
  if (!refreshToken) {
    res.status(401).json({ error: 'Refresh session not found.' });
    return;
  }

  const outcome = await refreshSupabaseSessionSingleFlight(refreshToken);
  if (!outcome) {
    clearAdminSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const adminUser = await resolveAdminUserFromAuthUser(outcome.user);
  if (!adminUser) {
    clearAdminSessionCookie(req, res);
    res.status(401).json({ error: 'Account inactive or not authorized for administration.' });
    return;
  }

  setSupabaseSessionCookies(req, res, outcome.accessToken, outcome.refreshToken);
  res.json({ token: outcome.accessToken, user: adminUser });
});

adminSupabaseRouter.post('/auth/logout', async (req: AdminRequest, res) => {
  const { token, source } = extractAdminToken(req);
  if (source === 'cookie' && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  if (token) {
    try {
      const supabase = getSupabaseAdmin();
      const { data: userData } = await supabase.auth.getUser(token);
      if (userData?.user) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, username')
          .eq('auth_user_id', userData.user.id)
          .maybeSingle();
        if (prof) {
          await logSupabaseActivity(prof.username, 'LOGOUT', 'session', prof.id);
        }
      }
      await supabase.auth.admin.signOut(token, 'local').catch(() => {});
    } catch {
      // Ignore expired token during logout
    }
  }
  clearAdminSessionCookie(req, res);
  res.json({ message: 'Logged out' });
});

adminSupabaseRouter.get('/auth/me', requireSupabaseAdminAuth(), (req: AdminRequest, res) => {
  res.json({ user: req.adminUser, token: req.authToken });
});

// ==========================================
// IMAGE UPLOAD (SUPABASE PUBLIC STORAGE)
// ==========================================

adminSupabaseRouter.post('/upload', requireSupabaseAdminAuth(), (req: AdminRequest, res) => {
  publicImageUpload.single('image')(req, res, async (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Image upload failed' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided' });
      return;
    }

    try {
      const supabase = getSupabaseAdmin();
      await ensureSupabaseBuckets();

      const ext = path.extname(req.file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      const fileName = `media-${crypto.randomUUID()}${safeExt}`;

      const { error: upErr } = await supabase.storage
        .from(SUPABASE_PUBLIC_MEDIA_BUCKET)
        .upload(fileName, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });
      if (upErr) throw upErr;

      const url = supabase.storage.from(SUPABASE_PUBLIC_MEDIA_BUCKET).getPublicUrl(fileName).data.publicUrl;
      await logSupabaseActivity(req.adminUser!.username, 'UPLOAD_IMAGE', 'media', fileName, url);
      res.json({ url });
    } catch (uploadErr) {
      console.error('Supabase public upload error:', uploadErr);
      res.status(500).json({ error: 'Unable to upload image to Supabase Storage.' });
    }
  });
});

adminSupabaseRouter.post('/upload-base64', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  try {
    const dataUrl = String(req.body?.dataUrl ?? '');
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPG, PNG, or WEBP images are allowed.' });
      return;
    }
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be smaller than 6MB.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    await ensureSupabaseBuckets();

    const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    const fileName = `media-${crypto.randomUUID()}${ext}`;

    const { error: upErr } = await supabase.storage
      .from(SUPABASE_PUBLIC_MEDIA_BUCKET)
      .upload(fileName, buffer, {
        contentType: mime,
        upsert: false,
      });
    if (upErr) throw upErr;

    const url = supabase.storage.from(SUPABASE_PUBLIC_MEDIA_BUCKET).getPublicUrl(fileName).data.publicUrl;
    await logSupabaseActivity(req.adminUser!.username, 'UPLOAD_IMAGE', 'media', fileName, url);
    res.json({ url });
  } catch (uploadErr) {
    console.error('Supabase base64 public upload error:', uploadErr);
    res.status(500).json({ error: 'Unable to upload image to Supabase Storage.' });
  }
});

// ==========================================
// OVERVIEW & ANALYTICS
// ==========================================

adminSupabaseRouter.get('/overview', requireSupabaseAdminAuth(), async (_req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const [ordersRes, orderItemsRes, customersRes, menuItemsRes, reviewsRes] = await Promise.all([
      supabase.from('orders').select('*').order('id', { ascending: false }),
      supabase.from('order_items').select('order_id, item_name, quantity, line_total'),
      supabase.from('customers').select('id', { count: 'exact', head: true }),
      supabase.from('menu_items').select('id, price'),
      supabase.from('reviews').select('*').order('id', { ascending: false }).limit(6),
    ]);

    const orders = ordersRes.data ?? [];
    const todayStr = new Date().toISOString().slice(0, 10);
    const cutoff14 = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);

    const totalOrders = orders.length;
    const todayOrders = orders.filter((o) => String(o.created_at).slice(0, 10) === todayStr).length;
    const pendingOrders = orders.filter((o) => !['Delivered', 'Cancelled'].includes(o.order_status)).length;
    const completedOrders = orders.filter((o) => o.order_status === 'Delivered').length;
    const confirmedRevenue = orders
      .filter((o) => o.payment_status === 'verified')
      .reduce((sum, o) => sum + Number(o.total_amount ?? 0), 0);
    const pendingVerifications = orders.filter((o) => o.payment_status === 'pending_verification').length;

    const totalCustomers = customersRes.count ?? 0;
    const menuItems = menuItemsRes.data ?? [];
    const totalMenuItems = menuItems.length;
    const pricedMenuItems = menuItems.filter((m) => m.price != null).length;

    const cancelledOrderIds = new Set(orders.filter((o) => o.order_status === 'Cancelled').map((o) => Number(o.id)));
    const mealStats = new Map<string, { item_name: string; total_qty: number; total_sales: number }>();
    for (const oi of orderItemsRes.data ?? []) {
      if (cancelledOrderIds.has(Number(oi.order_id))) continue;
      const key = String(oi.item_name);
      const entry = mealStats.get(key) ?? { item_name: key, total_qty: 0, total_sales: 0 };
      entry.total_qty += Number(oi.quantity ?? 0);
      entry.total_sales += Number(oi.line_total ?? 0);
      mealStats.set(key, entry);
    }
    const popularMeals = Array.from(mealStats.values())
      .sort((a, b) => b.total_qty - a.total_qty)
      .slice(0, 6);

    const dailyMap = new Map<string, { day: string; order_count: number; confirmed_revenue: number }>();
    const statusMap = new Map<string, number>();
    const paymentMap = new Map<string, { payment_method: string; count: number; total: number }>();

    for (const o of orders) {
      const day = String(o.created_at).slice(0, 10);
      if (day >= cutoff14) {
        const dEntry = dailyMap.get(day) ?? { day, order_count: 0, confirmed_revenue: 0 };
        dEntry.order_count += 1;
        if (o.payment_status === 'verified') {
          dEntry.confirmed_revenue += Number(o.total_amount ?? 0);
        }
        dailyMap.set(day, dEntry);
      }
      statusMap.set(o.order_status, (statusMap.get(o.order_status) ?? 0) + 1);
      const pm = String(o.payment_method);
      const pEntry = paymentMap.get(pm) ?? { payment_method: pm, count: 0, total: 0 };
      pEntry.count += 1;
      pEntry.total += Number(o.total_amount ?? 0);
      paymentMap.set(pm, pEntry);
    }

    res.json({
      stats: {
        totalOrders,
        todayOrders,
        pendingOrders,
        completedOrders,
        confirmedRevenue,
        pendingVerifications,
        totalCustomers,
        totalMenuItems,
        pricedMenuItems,
      },
      popularMeals,
      recentOrders: orders.slice(0, 8),
      recentReviews: reviewsRes.data ?? [],
      dailyRevenue: Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
      statusBreakdown: Array.from(statusMap.entries()).map(([order_status, count]) => ({ order_status, count })),
      paymentBreakdown: Array.from(paymentMap.values()),
    });
  } catch (err) {
    console.error('Supabase overview error:', err);
    res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

// ==========================================
// ORDERS & PAYMENTS MANAGEMENT
// ==========================================

adminSupabaseRouter.get('/orders', requireSupabaseAdminAuth('orders'), async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const status = String(req.query.status ?? '').trim();
    const search = String(req.query.search ?? '').trim().toLowerCase();

    let query = supabase.from('orders').select('*').order('id', { ascending: false });
    if (status && status !== 'all') {
      query = query.eq('order_status', status);
    }

    const { data: ordersData, error } = await query;
    if (error) throw error;

    const filteredOrders = (ordersData ?? []).filter((o) => {
      if (!search) return true;
      return (
        String(o.order_ref).toLowerCase().includes(search) ||
        String(o.customer_name).toLowerCase().includes(search) ||
        String(o.customer_phone).toLowerCase().includes(search)
      );
    });

    const orderIds = filteredOrders.map((o) => o.id);
    const paymentByOrder = new Map<number, Record<string, unknown>>();
    if (orderIds.length > 0) {
      const { data: paymentsData } = await supabase
        .from('payments')
        .select('order_id, status, receipt_path, receipt_mime, admin_note')
        .in('order_id', orderIds);
      for (const p of paymentsData ?? []) {
        paymentByOrder.set(Number(p.order_id), p);
      }
    }

    const orders = filteredOrders.map((o) => {
      const p = paymentByOrder.get(Number(o.id));
      return {
        ...o,
        payment_record_status: p?.status ?? null,
        receipt_path: p?.receipt_path ?? null,
        receipt_mime: p?.receipt_mime ?? null,
        payment_admin_note: p?.admin_note ?? null,
      };
    });

    res.json({ orders });
  } catch (err) {
    console.error('Supabase admin orders list error:', err);
    res.status(500).json({ error: 'Unable to fetch orders.' });
  }
});

adminSupabaseRouter.get('/orders/:id', requireSupabaseAdminAuth('orders'), async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderId = Number(req.params.id);
    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const [itemsRes, paymentRes, historyRes] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', orderId),
      supabase.from('payments').select('*').eq('order_id', orderId).maybeSingle(),
      supabase.from('order_status_history').select('*').eq('order_id', orderId).order('id', { ascending: true }),
    ]);

    res.json({
      order,
      items: itemsRes.data ?? [],
      payment: paymentRes.data ?? null,
      history: historyRes.data ?? [],
    });
  } catch (err) {
    console.error('Supabase order detail error:', err);
    res.status(500).json({ error: 'Unable to fetch order details.' });
  }
});

adminSupabaseRouter.patch('/orders/:id/status', requireSupabaseAdminAuth('orders'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderId = Number(req.params.id);
    const status = String(req.body?.status ?? '').trim();
    const note = String(req.body?.note ?? '').trim() || null;

    const validStatuses = [
      'Order Received',
      'Awaiting Payment',
      'Payment Under Verification',
      'Payment Confirmed',
      'Preparing Order',
      'Ready for Pickup',
      'Out for Delivery',
      'Delivered',
      'Cancelled',
    ];

    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    await supabase
      .from('orders')
      .update({ order_status: status, updated_at: new Date().toISOString() })
      .eq('id', orderId);

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      status,
      note: note || `Status updated to ${status}`,
      changed_by: req.adminUser!.username,
    });

    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_ORDER_STATUS', 'order', order.order_ref, status);

    if (order.customer_email) {
      await sendCustomerEmail(
        order.customer_email,
        `Order Update (${order.order_ref}): ${status}`,
        `<p>Hello ${order.customer_name},</p><p>Your order <strong>${order.order_ref}</strong> status is now: <strong>${status}</strong>.</p>${note ? `<p>Note: ${note}</p>` : ''}`
      );
    }

    res.json({ message: 'Order status updated.' });
  } catch (err) {
    console.error('Supabase update order status error:', err);
    res.status(500).json({ error: 'Unable to update order status.' });
  }
});

adminSupabaseRouter.patch('/orders/:id/notes', requireSupabaseAdminAuth('orders'), async (req: AdminRequest, res) => {
  const supabase = getSupabaseAdmin();
  const orderId = Number(req.params.id);
  const internalNotes = String(req.body?.internalNotes ?? '');
  await supabase
    .from('orders')
    .update({ internal_notes: internalNotes, updated_at: new Date().toISOString() })
    .eq('id', orderId);
  await logSupabaseActivity(req.adminUser!.username, 'UPDATE_ORDER_NOTES', 'order', orderId);
  res.json({ message: 'Internal notes saved.' });
});

adminSupabaseRouter.post('/payments/:orderId/verify', requireSupabaseAdminAuth('payments'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderId = Number(req.params.orderId);
    const adminNote = String(req.body?.adminNote ?? '').trim() || 'Payment verified manually by administrator.';

    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.payment_status !== 'verified' && order.customer_id) {
      const { data: cust } = await supabase.from('customers').select('total_spent').eq('id', order.customer_id).maybeSingle();
      if (cust) {
        await supabase
          .from('customers')
          .update({
            total_spent: Number(cust.total_spent ?? 0) + Number(order.total_amount ?? 0),
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.customer_id);
      }
    }

    await supabase
      .from('payments')
      .update({
        status: 'verified',
        verified_by: req.adminUser!.username,
        admin_note: adminNote,
        updated_at: new Date().toISOString(),
      })
      .eq('order_id', orderId);

    await supabase
      .from('orders')
      .update({
        payment_status: 'verified',
        order_status: 'Payment Confirmed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId);

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      status: 'Payment Confirmed',
      note: adminNote,
      changed_by: req.adminUser!.username,
    });

    await logSupabaseActivity(
      req.adminUser!.username,
      'VERIFY_PAYMENT',
      'payment',
      order.order_ref,
      `Verified ${formatNaira(order.total_amount)}`
    );

    if (order.customer_email) {
      await sendCustomerEmail(
        order.customer_email,
        `Payment Confirmed: ${order.order_ref} — BIG NAME Restaurant`,
        `<p>Hello ${order.customer_name},</p><p>Your payment of <strong>${formatNaira(order.total_amount)}</strong> for order <strong>${order.order_ref}</strong> has been verified. Our kitchen is preparing your order.</p>`
      );
    }

    res.json({ message: 'Payment verified and order confirmed.' });
  } catch (err) {
    console.error('Supabase verify payment error:', err);
    res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

adminSupabaseRouter.post('/payments/:orderId/reject', requireSupabaseAdminAuth('payments'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderId = Number(req.params.orderId);
    const adminNote = String(req.body?.adminNote ?? '').trim();

    if (!adminNote) {
      res.status(400).json({ error: 'Please provide a reason for rejecting this payment proof.' });
      return;
    }

    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    await supabase
      .from('payments')
      .update({
        status: 'rejected',
        verified_by: req.adminUser!.username,
        admin_note: adminNote,
        updated_at: new Date().toISOString(),
      })
      .eq('order_id', orderId);

    await supabase
      .from('orders')
      .update({
        payment_status: 'rejected',
        order_status: 'Awaiting Payment',
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId);

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      status: 'Awaiting Payment',
      note: `Payment proof rejected: ${adminNote}`,
      changed_by: req.adminUser!.username,
    });

    await logSupabaseActivity(req.adminUser!.username, 'REJECT_PAYMENT', 'payment', order.order_ref, adminNote);

    if (order.customer_email) {
      await sendCustomerEmail(
        order.customer_email,
        `Payment Verification Issue: ${order.order_ref}`,
        `<p>Hello ${order.customer_name},</p><p>We could not verify the payment receipt uploaded for order <strong>${order.order_ref}</strong>.</p><p>Reason: ${adminNote}</p><p>Please upload a valid receipt or contact us on WhatsApp.</p>`
      );
    }

    res.json({ message: 'Payment rejected and customer notified.' });
  } catch (err) {
    console.error('Supabase reject payment error:', err);
    res.status(500).json({ error: 'Unable to reject payment.' });
  }
});

adminSupabaseRouter.get('/receipts/:filename', requireSupabaseAdminAuth('payments'), async (req, res) => {
  try {
    const filename = path.basename(String(req.params.filename ?? ''));
    const supabase = getSupabaseAdmin();

    const { data: blob, error } = await supabase.storage.from(SUPABASE_RECEIPTS_BUCKET).download(filename);
    if (error || !blob) {
      res.status(404).json({ error: 'Receipt file not found.' });
      return;
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    res.setHeader('Content-Type', blob.type || 'application/octet-stream');
    res.send(buffer);
  } catch (err) {
    console.error('Supabase receipt download error:', err);
    res.status(404).json({ error: 'Receipt file not found.' });
  }
});

// ==========================================
// CATEGORIES CRUD
// ==========================================

adminSupabaseRouter.get('/categories', requireSupabaseAdminAuth('menu'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const [catsRes, itemsRes] = await Promise.all([
    supabase.from('categories').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_items').select('category_id'),
  ]);

  const counts = new Map<number, number>();
  for (const it of itemsRes.data ?? []) {
    counts.set(Number(it.category_id), (counts.get(Number(it.category_id)) ?? 0) + 1);
  }

  const categories = (catsRes.data ?? []).map((c) => ({
    ...c,
    item_count: counts.get(Number(c.id)) ?? 0,
  }));
  res.json({ categories });
});

adminSupabaseRouter.post('/categories', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const imageUrl = String(req.body?.image_url ?? '').trim();
    const sortOrder = Number(req.body?.sort_order ?? 0);
    const isActive = req.body?.is_active === false ? 0 : 1;
    const isAlcoholic = req.body?.is_alcoholic ? 1 : 0;

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const baseSlug = slugify(name) || `cat-${Date.now()}`;
    const { data: existing } = await supabase.from('categories').select('id').eq('slug', baseSlug).maybeSingle();
    const slug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const { data: created, error } = await supabase
      .from('categories')
      .insert({
        name,
        slug,
        description,
        image_url: imageUrl,
        sort_order: sortOrder,
        is_active: isActive,
        is_alcoholic: isAlcoholic,
      })
      .select('id')
      .single();

    if (error || !created) throw error || new Error('Insert failed');

    await logSupabaseActivity(req.adminUser!.username, 'CREATE_CATEGORY', 'category', created.id, name);
    res.status(201).json({ id: created.id, slug });
  } catch (err) {
    console.error('Supabase create category error:', err);
    res.status(500).json({ error: 'Unable to create category.' });
  }
});

adminSupabaseRouter.put('/categories/:id', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const imageUrl = String(req.body?.image_url ?? '').trim();
    const sortOrder = parseIntOrZero(req.body?.sort_order);
    const isActive = req.body?.is_active ? 1 : 0;
    const isAlcoholic = req.body?.is_alcoholic ? 1 : 0;

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const { error } = await supabase
      .from('categories')
      .update({
        name,
        description,
        image_url: imageUrl,
        sort_order: sortOrder,
        is_active: isActive,
        is_alcoholic: isAlcoholic,
      })
      .eq('id', id);

    if (error) throw error;

    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_CATEGORY', 'category', id, name);
    res.json({ message: 'Category updated.' });
  } catch (err) {
    console.error('Supabase update category error:', err);
    res.status(500).json({ error: 'Unable to update category.' });
  }
});

adminSupabaseRouter.delete('/categories/:id', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const { count } = await supabase.from('menu_items').select('id', { count: 'exact', head: true }).eq('category_id', id);
    if ((count ?? 0) > 0) {
      res.status(400).json({
        error: `Cannot delete category because it still contains ${count} menu item(s). Move or delete those items first.`,
      });
      return;
    }
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'DELETE_CATEGORY', 'category', id);
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    console.error('Supabase delete category error:', err);
    res.status(500).json({ error: 'Unable to delete category.' });
  }
});

// ==========================================
// MENU ITEMS, VARIANTS, EXTRAS & PRICING
// ==========================================

adminSupabaseRouter.get('/menu', requireSupabaseAdminAuth('menu'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const [catsRes, itemsRes, variantsRes, extrasRes] = await Promise.all([
    supabase.from('categories').select('id, name, sort_order'),
    supabase.from('menu_items').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_item_variants').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_item_extras').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
  ]);

  const catMap = new Map<number, { name: string; sort_order: number }>();
  for (const c of catsRes.data ?? []) {
    catMap.set(Number(c.id), { name: String(c.name), sort_order: Number(c.sort_order ?? 0) });
  }

  const result = (itemsRes.data ?? [])
    .sort((a, b) => {
      const ca = catMap.get(Number(a.category_id))?.sort_order ?? 0;
      const cb = catMap.get(Number(b.category_id))?.sort_order ?? 0;
      if (ca !== cb) return ca - cb;
      if ((a.sort_order ?? 0) !== (b.sort_order ?? 0)) return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      return Number(a.id) - Number(b.id);
    })
    .map((item) => ({
      ...item,
      category_name: catMap.get(Number(item.category_id))?.name ?? '',
      variants: (variantsRes.data ?? []).filter((v) => Number(v.menu_item_id) === Number(item.id)),
      extras: (extrasRes.data ?? []).filter((e) => Number(e.menu_item_id) === Number(item.id)),
    }));

  res.json({ items: result });
});

adminSupabaseRouter.post('/menu', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    const categoryId = Number(body.category_id);
    const description = String(body.description ?? '').trim();
    const imageUrl = String(body.image_url ?? '').trim();
    const price = body.price !== '' && body.price != null ? Math.round(Number(body.price)) : null;
    const promoPrice = body.promo_price !== '' && body.promo_price != null ? Math.round(Number(body.promo_price)) : null;
    const isAvailable = body.is_available === false ? 0 : 1;
    const isFeatured = body.is_featured ? 1 : 0;
    const isAlcoholic = body.is_alcoholic ? 1 : 0;
    const requiresSwallow = body.requires_swallow ? 1 : 0;
    const sortOrder = Number(body.sort_order ?? 0);

    if (!name || !categoryId) {
      res.status(400).json({ error: 'Item name and category are required.' });
      return;
    }

    const baseSlug = slugify(name) || `dish-${Date.now()}`;
    const { data: existing } = await supabase.from('menu_items').select('id').eq('slug', baseSlug).maybeSingle();
    const slug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const { data: created, error } = await supabase
      .from('menu_items')
      .insert({
        category_id: categoryId,
        name,
        slug,
        description,
        image_url: imageUrl,
        price,
        promo_price: promoPrice,
        is_available: isAvailable,
        is_featured: isFeatured,
        is_alcoholic: isAlcoholic,
        requires_swallow: requiresSwallow,
        sort_order: sortOrder,
      })
      .select('id')
      .single();

    if (error || !created) throw error || new Error('Menu insert failed');
    const itemId = created.id;

    if (Array.isArray(body.variants)) {
      const rows = (body.variants as Array<{ name: string; price?: number | null; is_available?: boolean }>)
        .filter((v) => v.name?.trim())
        .map((v, idx) => ({
          menu_item_id: itemId,
          name: v.name.trim(),
          price: v.price != null && String(v.price) !== '' ? Math.round(Number(v.price)) : null,
          is_available: v.is_available === false ? 0 : 1,
          sort_order: idx,
        }));
      if (rows.length > 0) await supabase.from('menu_item_variants').insert(rows);
    }

    if (Array.isArray(body.extras)) {
      const rows = (body.extras as Array<{ name: string; price?: number; is_available?: boolean }>)
        .filter((e) => e.name?.trim())
        .map((e, idx) => ({
          menu_item_id: itemId,
          name: e.name.trim(),
          price: Math.round(Number(e.price ?? 0)),
          is_available: e.is_available === false ? 0 : 1,
          sort_order: idx,
        }));
      if (rows.length > 0) await supabase.from('menu_item_extras').insert(rows);
    }

    await logSupabaseActivity(req.adminUser!.username, 'CREATE_MENU_ITEM', 'menu_item', itemId, name);
    res.status(201).json({ id: itemId });
  } catch (err) {
    console.error('Supabase create menu item error:', err);
    res.status(500).json({ error: 'Unable to create menu item.' });
  }
});

adminSupabaseRouter.put('/menu/:id', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    const categoryId = Number(body.category_id);
    const description = String(body.description ?? '').trim();
    const imageUrl = String(body.image_url ?? '').trim();
    const price = parseOptionalInt(body.price);
    const promoPrice = parseOptionalInt(body.promo_price);
    const isAvailable = body.is_available ? 1 : 0;
    const isFeatured = body.is_featured ? 1 : 0;
    const isAlcoholic = body.is_alcoholic ? 1 : 0;
    const requiresSwallow = body.requires_swallow ? 1 : 0;
    const sortOrder = parseIntOrZero(body.sort_order);

    if (!name || !Number.isFinite(categoryId) || categoryId <= 0) {
      res.status(400).json({ error: 'Item name and category are required.' });
      return;
    }

    const { error: updErr } = await supabase
      .from('menu_items')
      .update({
        category_id: categoryId,
        name,
        description,
        image_url: imageUrl,
        price,
        promo_price: promoPrice,
        is_available: isAvailable,
        is_featured: isFeatured,
        is_alcoholic: isAlcoholic,
        requires_swallow: requiresSwallow,
        sort_order: sortOrder,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (updErr) throw updErr;

    if (Array.isArray(body.variants)) {
      const { error: delVarErr } = await supabase.from('menu_item_variants').delete().eq('menu_item_id', id);
      if (delVarErr) throw delVarErr;
      const rows = (body.variants as Array<{ name: string; price?: number | null; is_available?: boolean }>)
        .filter((v) => v.name?.trim())
        .map((v, idx) => ({
          menu_item_id: id,
          name: v.name.trim(),
          price: parseOptionalInt(v.price),
          is_available: v.is_available === false ? 0 : 1,
          sort_order: idx,
        }));
      if (rows.length > 0) {
        const { error: insVarErr } = await supabase.from('menu_item_variants').insert(rows);
        if (insVarErr) throw insVarErr;
      }
    }

    if (Array.isArray(body.extras)) {
      const { error: delExtErr } = await supabase.from('menu_item_extras').delete().eq('menu_item_id', id);
      if (delExtErr) throw delExtErr;
      const rows = (body.extras as Array<{ name: string; price?: number; is_available?: boolean }>)
        .filter((e) => e.name?.trim())
        .map((e, idx) => ({
          menu_item_id: id,
          name: e.name.trim(),
          price: parseIntOrZero(e.price),
          is_available: e.is_available === false ? 0 : 1,
          sort_order: idx,
        }));
      if (rows.length > 0) {
        const { error: insExtErr } = await supabase.from('menu_item_extras').insert(rows);
        if (insExtErr) throw insExtErr;
      }
    }

    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_MENU_ITEM', 'menu_item', id, name);
    res.json({ message: 'Menu item updated.' });
  } catch (err) {
    console.error('Supabase update menu item error:', err);
    res.status(500).json({ error: 'Unable to update menu item.' });
  }
});

adminSupabaseRouter.delete('/menu/:id', requireSupabaseAdminAuth('menu'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const { error } = await supabase.from('menu_items').delete().eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'DELETE_MENU_ITEM', 'menu_item', id);
    res.json({ message: 'Menu item deleted.' });
  } catch (err) {
    console.error('Supabase delete menu item error:', err);
    res.status(500).json({ error: 'Unable to delete menu item.' });
  }
});

adminSupabaseRouter.patch('/pricing/bulk', requireSupabaseAdminAuth('pricing'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    for (const u of updates) {
      const price = parseOptionalInt(u.price);
      const promo = parseOptionalInt(u.promo_price);
      const patch: Record<string, unknown> = {
        price,
        promo_price: promo,
        updated_at: new Date().toISOString(),
      };
      if (u.is_available !== undefined) {
        patch.is_available = u.is_available ? 1 : 0;
      }
      const { error } = await supabase.from('menu_items').update(patch).eq('id', Number(u.id));
      if (error) throw error;
    }
    await logSupabaseActivity(req.adminUser!.username, 'BULK_PRICE_UPDATE', 'pricing', null, `Updated ${updates.length} item(s)`);
    res.json({ message: `Updated ${updates.length} item price(s).` });
  } catch (err) {
    console.error('Supabase bulk price update error:', err);
    res.status(500).json({ error: 'Unable to save prices.' });
  }
});

// ==========================================
// CUSTOMERS
// ==========================================

adminSupabaseRouter.get('/customers', requireSupabaseAdminAuth('customers'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: customers } = await supabase
    .from('customers')
    .select('*')
    .order('total_spent', { ascending: false })
    .order('id', { ascending: false });
  res.json({ customers: customers ?? [] });
});

adminSupabaseRouter.get('/customers/:id', requireSupabaseAdminAuth('customers'), async (req, res) => {
  const supabase = getSupabaseAdmin();
  const id = Number(req.params.id);
  const [custRes, ordersRes] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).maybeSingle(),
    supabase.from('orders').select('*').eq('customer_id', id).order('id', { ascending: false }),
  ]);
  res.json({ customer: custRes.data ?? null, orders: ordersRes.data ?? [] });
});

// ==========================================
// REVIEWS MODERATION
// ==========================================

adminSupabaseRouter.get('/reviews', requireSupabaseAdminAuth('reviews'), async (req, res) => {
  const supabase = getSupabaseAdmin();
  const status = String(req.query.status ?? '').trim();
  const rating = Number(req.query.rating ?? 0);

  let query = supabase.from('reviews').select('*').order('id', { ascending: false });
  if (status && status !== 'all') query = query.eq('status', status);
  if (rating >= 1 && rating <= 5) query = query.eq('rating', rating);

  const { data: reviews } = await query;
  res.json({ reviews: reviews ?? [] });
});

adminSupabaseRouter.patch('/reviews/:id', requireSupabaseAdminAuth('reviews'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid review ID.' });
      return;
    }

    const rawStatus = req.body?.status;
    const status = rawStatus !== undefined && rawStatus !== null ? String(rawStatus).trim().toLowerCase() : '';
    if (status && !['pending', 'approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }

    const isFeatured = req.body?.is_featured != null ? (req.body.is_featured ? 1 : 0) : null;

    const patch: Record<string, unknown> = {};
    if (status) patch.status = status;
    if (isFeatured != null) patch.is_featured = isFeatured;

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'No valid review changes provided.' });
      return;
    }

    const { data: updated, error } = await supabase
      .from('reviews')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!updated) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }

    await logSupabaseActivity(req.adminUser!.username, 'MODERATE_REVIEW', 'review', id, status || `featured=${isFeatured}`);
    res.json({ message: 'Review updated.', review: updated });
  } catch (err) {
    console.error('Supabase moderate review error:', err);
    res.status(500).json({ error: 'Unable to update review.' });
  }
});

adminSupabaseRouter.delete('/reviews/:id', requireSupabaseAdminAuth('reviews'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid review ID.' });
      return;
    }
    const { data: deleted, error } = await supabase.from('reviews').delete().eq('id', id).select('id').maybeSingle();
    if (error) throw error;
    if (!deleted) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    await logSupabaseActivity(req.adminUser!.username, 'DELETE_REVIEW', 'review', id);
    res.json({ message: 'Review deleted.' });
  } catch (err) {
    console.error('Supabase delete review error:', err);
    res.status(500).json({ error: 'Unable to delete review.' });
  }
});

// ==========================================
// PROMOTIONS & DISCOUNT CODES
// ==========================================

adminSupabaseRouter.get('/promotions', requireSupabaseAdminAuth('promotions'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const [promosRes, discountsRes] = await Promise.all([
    supabase.from('promotions').select('*').order('sort_order', { ascending: true }).order('id', { ascending: false }),
    supabase.from('discount_codes').select('*').order('id', { ascending: false }),
  ]);
  res.json({ promotions: promosRes.data ?? [], discounts: discountsRes.data ?? [] });
});

adminSupabaseRouter.post('/promotions', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const b = req.body ?? {};
    const title = String(b.title ?? '').trim();
    if (!title) {
      res.status(400).json({ error: 'Promotion title is required.' });
      return;
    }
    const { data: created, error } = await supabase
      .from('promotions')
      .insert({
        title,
        description: String(b.description ?? '').trim(),
        image_url: String(b.image_url ?? '').trim(),
        promo_type: String(b.promo_type ?? 'Special Offer').trim(),
        badge_text: String(b.badge_text ?? '').trim(),
        start_date: b.start_date || null,
        end_date: b.end_date || null,
        is_active: b.is_active === false ? 0 : 1,
        sort_order: parseIntOrZero(b.sort_order),
      })
      .select('id')
      .single();
    if (error || !created) throw error || new Error('Insert failed');
    await logSupabaseActivity(req.adminUser!.username, 'CREATE_PROMOTION', 'promotion', created.id, title);
    res.status(201).json({ id: created.id });
  } catch (err) {
    console.error('Supabase create promotion error:', err);
    res.status(500).json({ error: 'Unable to create promotion.' });
  }
});

adminSupabaseRouter.put('/promotions/:id', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const title = String(b.title ?? '').trim();
    if (!title) {
      res.status(400).json({ error: 'Promotion title is required.' });
      return;
    }
    const { error } = await supabase
      .from('promotions')
      .update({
        title,
        description: String(b.description ?? '').trim(),
        image_url: String(b.image_url ?? '').trim(),
        promo_type: String(b.promo_type ?? 'Special Offer').trim(),
        badge_text: String(b.badge_text ?? '').trim(),
        start_date: b.start_date || null,
        end_date: b.end_date || null,
        is_active: b.is_active ? 1 : 0,
        sort_order: parseIntOrZero(b.sort_order),
      })
      .eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_PROMOTION', 'promotion', id, title);
    res.json({ message: 'Promotion updated.' });
  } catch (err) {
    console.error('Supabase update promotion error:', err);
    res.status(500).json({ error: 'Unable to update promotion.' });
  }
});

adminSupabaseRouter.delete('/promotions/:id', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const { error } = await supabase.from('promotions').delete().eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'DELETE_PROMOTION', 'promotion', id);
    res.json({ message: 'Promotion deleted.' });
  } catch (err) {
    console.error('Supabase delete promotion error:', err);
    res.status(500).json({ error: 'Unable to delete promotion.' });
  }
});

adminSupabaseRouter.post('/discounts', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const b = req.body ?? {};
    const code = String(b.code ?? '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Discount code is required.' });
      return;
    }
    const { data: created, error } = await supabase
      .from('discount_codes')
      .insert({
        code,
        discount_type: b.discount_type === 'fixed' ? 'fixed' : 'percentage',
        discount_value: parseIntOrZero(b.discount_value),
        min_order_amount: parseIntOrZero(b.min_order_amount),
        start_date: b.start_date || null,
        expires_at: b.expires_at || null,
        is_active: b.is_active === false ? 0 : 1,
      })
      .select('id')
      .single();
    if (error || !created) throw error || new Error('Insert failed');
    await logSupabaseActivity(req.adminUser!.username, 'CREATE_DISCOUNT', 'discount_code', created.id, code);
    res.status(201).json({ id: created.id });
  } catch (err) {
    console.error('Supabase create discount error:', err);
    res.status(400).json({ error: 'Discount code already exists or is invalid.' });
  }
});

adminSupabaseRouter.put('/discounts/:id', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const { error } = await supabase
      .from('discount_codes')
      .update({
        code: String(b.code ?? '').trim().toUpperCase(),
        discount_type: b.discount_type === 'fixed' ? 'fixed' : 'percentage',
        discount_value: parseIntOrZero(b.discount_value),
        min_order_amount: parseIntOrZero(b.min_order_amount),
        start_date: b.start_date || null,
        expires_at: b.expires_at || null,
        is_active: b.is_active ? 1 : 0,
      })
      .eq('id', id);
    if (error) throw error;
    res.json({ message: 'Discount code updated.' });
  } catch (err) {
    console.error('Supabase update discount error:', err);
    res.status(500).json({ error: 'Unable to update discount code.' });
  }
});

adminSupabaseRouter.delete('/discounts/:id', requireSupabaseAdminAuth('promotions'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const { error } = await supabase.from('discount_codes').delete().eq('id', id);
    if (error) throw error;
    res.json({ message: 'Discount code deleted.' });
  } catch (err) {
    console.error('Supabase delete discount error:', err);
    res.status(500).json({ error: 'Unable to delete discount code.' });
  }
});

// ==========================================
// SLIDES, WEBSITE CONTENT, GALLERY, SETTINGS
// ==========================================

adminSupabaseRouter.get('/slides', requireSupabaseAdminAuth('content'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: slides } = await supabase.from('homepage_slides').select('*').order('slide_order', { ascending: true });
  res.json({ slides: slides ?? [] });
});

adminSupabaseRouter.put('/slides/:id', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const { error } = await supabase
      .from('homepage_slides')
      .update({
        headline: String(b.headline ?? '').trim(),
        description: String(b.description ?? '').trim(),
        button_label: String(b.button_label ?? '').trim(),
        button_link: String(b.button_link ?? '/menu').trim(),
        image_url: String(b.image_url ?? '').trim(),
        is_enabled: b.is_enabled ? 1 : 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_SLIDE', 'homepage_slide', id, b.headline);
    res.json({ message: 'Slide updated.' });
  } catch (err) {
    console.error('Supabase update slide error:', err);
    res.status(500).json({ error: 'Unable to update slide.' });
  }
});

adminSupabaseRouter.patch('/slides/reorder', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderedIds: number[] = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(Number) : [];
    if (orderedIds.length !== 3) {
      res.status(400).json({ error: 'All three slide IDs are required.' });
      return;
    }
    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase.from('homepage_slides').update({ slide_order: 100 + i }).eq('id', orderedIds[i]);
      if (error) throw error;
    }
    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase.from('homepage_slides').update({ slide_order: i + 1 }).eq('id', orderedIds[i]);
      if (error) throw error;
    }
    await logSupabaseActivity(req.adminUser!.username, 'REORDER_SLIDES', 'homepage_slide', null, orderedIds.join(','));
    res.json({ message: 'Slide order saved.' });
  } catch (err) {
    console.error('Supabase reorder slides error:', err);
    res.status(500).json({ error: 'Unable to reorder slides.' });
  }
});

adminSupabaseRouter.get('/content', requireSupabaseAdminAuth('content'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: content } = await supabase
    .from('website_content')
    .select('*')
    .order('section', { ascending: true })
    .order('key', { ascending: true });
  res.json({ content: content ?? [] });
});

adminSupabaseRouter.put('/content', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const item of items) {
      const { error } = await supabase
        .from('website_content')
        .update({
          content_value: String(item.content_value ?? ''),
          image_url: String(item.image_url ?? ''),
          is_visible: item.is_visible === false || item.is_visible === 0 ? 0 : 1,
          updated_at: new Date().toISOString(),
        })
        .eq('key', String(item.key));
      if (error) throw error;
    }
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_CONTENT', 'website_content', null, `Updated ${items.length} content keys`);
    res.json({ message: 'Website content updated.' });
  } catch (err) {
    console.error('Supabase update content error:', err);
    res.status(500).json({ error: 'Unable to update website content.' });
  }
});

adminSupabaseRouter.get('/gallery', requireSupabaseAdminAuth('content'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: images } = await supabase
    .from('gallery_images')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('id', { ascending: false });
  res.json({ images: images ?? [] });
});

adminSupabaseRouter.post('/gallery', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const b = req.body ?? {};
    const title = String(b.title ?? '').trim();
    const imageUrl = String(b.image_url ?? '').trim();
    if (!title || !imageUrl) {
      res.status(400).json({ error: 'Gallery title and image are required.' });
      return;
    }
    const { data: created, error } = await supabase
      .from('gallery_images')
      .insert({
        title,
        description: String(b.description ?? '').trim(),
        category: String(b.category ?? 'Food Photography').trim() || 'Food Photography',
        image_url: imageUrl,
        sort_order: parseIntOrZero(b.sort_order),
        is_active: b.is_active === false ? 0 : 1,
      })
      .select('id')
      .single();
    if (error || !created) throw error || new Error('Insert failed');
    await logSupabaseActivity(req.adminUser!.username, 'ADD_GALLERY_IMAGE', 'gallery', created.id, title);
    res.status(201).json({ id: created.id });
  } catch (err) {
    console.error('Supabase add gallery error:', err);
    res.status(500).json({ error: 'Unable to add gallery image.' });
  }
});

adminSupabaseRouter.put('/gallery/:id', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const title = String(b.title ?? '').trim();
    const imageUrl = String(b.image_url ?? '').trim();
    if (!title || !imageUrl) {
      res.status(400).json({ error: 'Gallery title and image are required.' });
      return;
    }
    const { error } = await supabase
      .from('gallery_images')
      .update({
        title,
        description: String(b.description ?? '').trim(),
        category: String(b.category ?? 'Food Photography').trim() || 'Food Photography',
        image_url: imageUrl,
        sort_order: parseIntOrZero(b.sort_order),
        is_active: b.is_active ? 1 : 0,
      })
      .eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_GALLERY_IMAGE', 'gallery', id, title);
    res.json({ message: 'Gallery image updated.' });
  } catch (err) {
    console.error('Supabase update gallery error:', err);
    res.status(500).json({ error: 'Unable to update gallery image.' });
  }
});

adminSupabaseRouter.delete('/gallery/:id', requireSupabaseAdminAuth('content'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const { error } = await supabase.from('gallery_images').delete().eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'DELETE_GALLERY_IMAGE', 'gallery', id);
    res.json({ message: 'Gallery image deleted.' });
  } catch (err) {
    console.error('Supabase delete gallery error:', err);
    res.status(500).json({ error: 'Unable to delete gallery image.' });
  }
});

adminSupabaseRouter.get('/settings', requireSupabaseAdminAuth(), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: rows } = await supabase.from('restaurant_settings').select('key, value');
  const settings: Record<string, string> = {};
  for (const r of rows ?? []) settings[String(r.key)] = String(r.value ?? '');
  res.json({ settings });
});

adminSupabaseRouter.put('/settings', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const updates = req.body?.settings ?? {};
    const upserts = Object.entries(updates).map(([key, value]) => ({
      key,
      value: String(value ?? ''),
      updated_at: new Date().toISOString(),
    }));
    if (upserts.length > 0) {
      const { error } = await supabase.from('restaurant_settings').upsert(upserts, { onConflict: 'key' });
      if (error) throw error;
    }
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_SETTINGS', 'settings', null, Object.keys(updates).join(', '));
    res.json({ message: 'Settings saved.' });
  } catch (err) {
    console.error('Supabase update settings error:', err);
    res.status(500).json({ error: 'Unable to save settings.' });
  }
});

// ==========================================
// DELIVERY ZONES
// ==========================================

adminSupabaseRouter.get('/delivery-zones', requireSupabaseAdminAuth(), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: zones } = await supabase
    .from('delivery_zones')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  res.json({ zones: zones ?? [] });
});

adminSupabaseRouter.post('/delivery-zones', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Delivery zone name is required.' });
      return;
    }
    const fee = parseOptionalInt(b.fee);
    const { data: created, error } = await supabase
      .from('delivery_zones')
      .insert({
        name,
        fee,
        min_order_amount: parseIntOrZero(b.min_order_amount),
        estimated_time: String(b.estimated_time ?? '').trim(),
        is_active: b.is_active === false ? 0 : 1,
        sort_order: parseIntOrZero(b.sort_order),
      })
      .select('id')
      .single();
    if (error || !created) throw error || new Error('Insert failed');
    await logSupabaseActivity(req.adminUser!.username, 'CREATE_DELIVERY_ZONE', 'delivery_zone', created.id, name);
    res.status(201).json({ id: created.id });
  } catch (err) {
    console.error('Supabase create zone error:', err);
    res.status(500).json({ error: 'Unable to create delivery zone.' });
  }
});

adminSupabaseRouter.put('/delivery-zones/:id', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Delivery zone name is required.' });
      return;
    }
    const fee = parseOptionalInt(b.fee);
    const { error } = await supabase
      .from('delivery_zones')
      .update({
        name,
        fee,
        min_order_amount: parseIntOrZero(b.min_order_amount),
        estimated_time: String(b.estimated_time ?? '').trim(),
        is_active: b.is_active ? 1 : 0,
        sort_order: parseIntOrZero(b.sort_order),
      })
      .eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_DELIVERY_ZONE', 'delivery_zone', id, name);
    res.json({ message: 'Delivery zone updated.' });
  } catch (err) {
    console.error('Supabase update zone error:', err);
    res.status(500).json({ error: 'Unable to update delivery zone.' });
  }
});

adminSupabaseRouter.delete('/delivery-zones/:id', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('delivery_zones').delete().eq('id', Number(req.params.id));
    if (error) throw error;
    res.json({ message: 'Delivery zone deleted.' });
  } catch (err) {
    console.error('Supabase delete zone error:', err);
    res.status(500).json({ error: 'Unable to delete delivery zone.' });
  }
});

// ==========================================
// EVENT ENQUIRIES & CONTACT MESSAGES
// ==========================================

adminSupabaseRouter.get('/events', requireSupabaseAdminAuth('events'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: events } = await supabase.from('event_enquiries').select('*').order('id', { ascending: false });
  res.json({ events: events ?? [] });
});

adminSupabaseRouter.patch('/events/:id', requireSupabaseAdminAuth('events'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '').trim();
    const adminNotes = String(req.body?.admin_notes ?? '');
    if (!['pending', 'reviewed', 'confirmed', 'declined'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const { error } = await supabase
      .from('event_enquiries')
      .update({ status, admin_notes: adminNotes, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_EVENT_ENQUIRY', 'event_enquiry', id, status);
    res.json({ message: 'Event enquiry updated.' });
  } catch (err) {
    console.error('Supabase update event error:', err);
    res.status(500).json({ error: 'Unable to update event enquiry.' });
  }
});

adminSupabaseRouter.delete('/events/:id', requireSupabaseAdminAuth('events'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('event_enquiries').delete().eq('id', Number(req.params.id));
    if (error) throw error;
    res.json({ message: 'Event enquiry removed.' });
  } catch (err) {
    console.error('Supabase delete event error:', err);
    res.status(500).json({ error: 'Unable to remove event enquiry.' });
  }
});

adminSupabaseRouter.get('/messages', requireSupabaseAdminAuth('messages'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: messages } = await supabase.from('contact_messages').select('*').order('id', { ascending: false });
  res.json({ messages: messages ?? [] });
});

adminSupabaseRouter.patch('/messages/:id', requireSupabaseAdminAuth('messages'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? 'read').trim();
    const note = String(req.body?.admin_reply_note ?? '');
    const { error } = await supabase.from('contact_messages').update({ status, admin_reply_note: note }).eq('id', id);
    if (error) throw error;
    await logSupabaseActivity(req.adminUser!.username, 'UPDATE_CONTACT_MESSAGE', 'contact_message', id, status);
    res.json({ message: 'Message updated.' });
  } catch (err) {
    console.error('Supabase update message error:', err);
    res.status(500).json({ error: 'Unable to update message.' });
  }
});

adminSupabaseRouter.delete('/messages/:id', requireSupabaseAdminAuth('messages'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('contact_messages').delete().eq('id', Number(req.params.id));
    if (error) throw error;
    res.json({ message: 'Message deleted.' });
  } catch (err) {
    console.error('Supabase delete message error:', err);
    res.status(500).json({ error: 'Unable to delete message.' });
  }
});

// ==========================================
// STAFF, ROLES, LOGS, NOTIFICATIONS & ACCOUNT
// ==========================================

adminSupabaseRouter.get('/staff', requireSupabaseAdminAuth('*'), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const [profilesRes, rolesRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, full_name, email, phone, role_id, is_active, created_at')
      .order('id', { ascending: true }),
    supabase.from('staff_roles').select('*').order('id', { ascending: true }),
  ]);

  const roleMap = new Map<number, string>();
  for (const r of rolesRes.data ?? []) roleMap.set(Number(r.id), String(r.name));

  const staff = (profilesRes.data ?? []).map((p) => ({
    ...p,
    role_name: roleMap.get(Number(p.role_id)) ?? 'Staff',
  }));
  res.json({ staff, roles: rolesRes.data ?? [] });
});

adminSupabaseRouter.post('/staff', requireSupabaseAdminAuth('*'), async (req: AdminRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const b = req.body ?? {};
    const username = String(b.username ?? '').trim();
    const fullName = String(b.full_name ?? '').trim();
    const email = String(b.email ?? '').trim();
    const phone = String(b.phone ?? '').trim() || null;
    const password = String(b.password ?? '');
    const roleId = Number(b.role_id);

    if (!username || !fullName || !email || !email.includes('@') || password.length < 8 || !roleId) {
      res.status(400).json({ error: 'Username, full name, valid email, role, and 8+ character password are required.' });
      return;
    }

    const { data: createdAuth, error: authErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name: fullName },
    });

    if (authErr || !createdAuth.user) {
      res.status(400).json({ error: authErr?.message || 'Unable to create Supabase Auth staff account.' });
      return;
    }

    const { data: created, error: profErr } = await supabase
      .from('profiles')
      .insert({
        auth_user_id: createdAuth.user.id,
        username,
        full_name: fullName,
        email,
        phone,
        role_id: roleId,
        is_active: 1,
      })
      .select('id')
      .single();

    if (profErr || !created) {
      await supabase.auth.admin.deleteUser(createdAuth.user.id);
      res.status(400).json({ error: profErr?.message || 'Username already exists or invalid staff data.' });
      return;
    }

    await logSupabaseActivity(req.adminUser!.username, 'CREATE_STAFF', 'profile', created.id, username);
    res.status(201).json({ id: created.id });
  } catch (err) {
    console.error('Supabase create staff error:', err);
    res.status(400).json({ error: 'Username already exists or invalid staff data.' });
  }
});

adminSupabaseRouter.patch('/staff/:id', requireSupabaseAdminAuth('*'), async (req: AdminRequest, res) => {
  const supabase = getSupabaseAdmin();
  const id = Number(req.params.id);
  const b = req.body ?? {};
  if (id === req.adminUser!.id && b.is_active === false) {
    res.status(400).json({ error: 'You cannot deactivate your own account.' });
    return;
  }

  const { data: existing } = await supabase.from('profiles').select('auth_user_id').eq('id', id).maybeSingle();
  await supabase
    .from('profiles')
    .update({
      full_name: String(b.full_name ?? '').trim(),
      email: b.email || null,
      phone: b.phone || null,
      role_id: Number(b.role_id),
      is_active: b.is_active ? 1 : 0,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (existing?.auth_user_id && b.password && String(b.password).length >= 8) {
    await supabase.auth.admin.updateUserById(existing.auth_user_id, { password: String(b.password) });
  }

  await logSupabaseActivity(req.adminUser!.username, 'UPDATE_STAFF', 'profile', id);
  res.json({ message: 'Staff member updated.' });
});

adminSupabaseRouter.get('/activity-logs', requireSupabaseAdminAuth(), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const { data: logs } = await supabase
    .from('activity_logs')
    .select('*')
    .order('id', { ascending: false })
    .limit(150);
  res.json({ logs: logs ?? [] });
});

adminSupabaseRouter.get('/notifications', requireSupabaseAdminAuth(), async (_req, res) => {
  const supabase = getSupabaseAdmin();
  const [notifsRes, countRes] = await Promise.all([
    supabase.from('admin_notifications').select('*').order('id', { ascending: false }).limit(50),
    supabase.from('admin_notifications').select('id', { count: 'exact', head: true }).eq('is_read', 0),
  ]);
  res.json({ notifications: notifsRes.data ?? [], unreadCount: countRes.count ?? 0 });
});

adminSupabaseRouter.post('/notifications/read', requireSupabaseAdminAuth(), async (req, res) => {
  const supabase = getSupabaseAdmin();
  const id = req.body?.id ? Number(req.body.id) : null;
  if (id) {
    await supabase.from('admin_notifications').update({ is_read: 1 }).eq('id', id);
  } else {
    await supabase.from('admin_notifications').update({ is_read: 1 }).eq('is_read', 0);
  }
  res.json({ message: 'Notifications marked as read.' });
});

adminSupabaseRouter.put('/account', requireSupabaseAdminAuth(), async (req: AdminRequest, res) => {
  const supabase = getSupabaseAdmin();
  const b = req.body ?? {};
  const fullName = String(b.full_name ?? req.adminUser!.full_name).trim();
  const email = String(b.email ?? '').trim() || null;
  const phone = String(b.phone ?? '').trim() || null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, auth_user_id, email')
    .eq('id', req.adminUser!.id)
    .maybeSingle();

  if (b.newPassword) {
    if (String(b.newPassword).length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (!profile?.auth_user_id || !profile.email || !b.currentPassword) {
      res.status(400).json({ error: 'Current password is required to set a new password.' });
      return;
    }

    const authClient = createSupabaseAuthClient();
    const { error: verifyErr } = await authClient.auth.signInWithPassword({
      email: profile.email,
      password: String(b.currentPassword),
    });
    if (verifyErr) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    await supabase.auth.admin.updateUserById(profile.auth_user_id, {
      password: String(b.newPassword),
    });
  }

  await supabase
    .from('profiles')
    .update({
      full_name: fullName,
      email,
      phone,
      updated_at: new Date().toISOString(),
    })
    .eq('id', req.adminUser!.id);

  if (profile?.auth_user_id && email && email !== profile.email) {
    await supabase.auth.admin.updateUserById(profile.auth_user_id, { email, email_confirm: true });
  }

  await logSupabaseActivity(req.adminUser!.username, 'UPDATE_OWN_ACCOUNT', 'profile', req.adminUser!.id);
  res.json({ message: 'Account settings updated.' });
});
