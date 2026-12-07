import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export const ADMIN_SESSION_COOKIE = 'bn_admin_session';
export const ADMIN_REFRESH_COOKIE = 'bn_admin_refresh';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export interface AdminUser {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role_id: number;
  role_name: string;
  permissions: string[];
}

export interface AdminRequest extends Request {
  adminUser?: AdminUser;
  authToken?: string;
}

function getSessionSigningSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_RECOVERY_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (configured) return configured;

  const adminUser = process.env.ADMIN_USERNAME?.trim() || process.env.ADMIN_EMAIL?.trim() || '';
  const adminPass = process.env.ADMIN_PASSWORD?.trim() || '';
  if (adminUser && adminPass) {
    return crypto.createHmac('sha256', 'bigname-session-v1').update(`${adminUser}:${adminPass}`).digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  return req.secure || forwardedProto === 'https' || origin.startsWith('https://');
}

function isCrossSiteRequest(req: Request): boolean {
  return String(req.headers['sec-fetch-site'] || '').trim().toLowerCase() === 'cross-site';
}

function buildCookieString(
  name: string,
  value: string,
  req: Request,
  maxAgeSeconds: number,
  forceSameSiteNone?: boolean
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', `Max-Age=${maxAgeSeconds}`];
  const https = isHttpsRequest(req);
  if (https && (forceSameSiteNone || isCrossSiteRequest(req))) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    if (https) parts.push('Secure');
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setCookieWithName(req: Request, res: Response, name: string, value: string, maxAgeSeconds = 60 * 60 * 24 * 7): void {
  res.append('Set-Cookie', buildCookieString(name, value, req, maxAgeSeconds));
}

export function clearCookieWithName(req: Request, res: Response, name: string): void {
  res.append('Set-Cookie', buildCookieString(name, '', req, 0, false));
  if (isHttpsRequest(req)) {
    res.append('Set-Cookie', buildCookieString(name, '', req, 0, true));
  }
}

export function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  setCookieWithName(req, res, ADMIN_SESSION_COOKIE, token, 60 * 60 * 24 * 7);
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  clearCookieWithName(req, res, ADMIN_SESSION_COOKIE);
  clearCookieWithName(req, res, ADMIN_REFRESH_COOKIE);
}

export function extractAdminToken(req: Request): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE]?.trim();
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return { token: null, source: null };
}

function collectAllowedHosts(req: Request): Set<string> {
  const allowed = new Set<string>();
  const rawForwarded = String(req.headers['x-forwarded-host'] || '');
  const rawHost = String(req.headers.host || '');
  for (const raw of [...rawForwarded.split(','), ...rawHost.split(',')]) {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed) allowed.add(trimmed);
  }
  if (req.hostname) {
    allowed.add(req.hostname.trim().toLowerCase());
  }
  return allowed;
}

export function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const allowedHosts = collectAllowedHosts(req);
  const originHeader = req.headers.origin ? String(req.headers.origin) : '';
  const refererHeader = req.headers.referer ? String(req.headers.referer) : '';

  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      const originHost = originUrl.host.toLowerCase();
      const originHostname = originUrl.hostname.toLowerCase();
      return allowedHosts.has(originHost) || allowedHosts.has(originHostname);
    } catch {
      return false;
    }
  }

  if (refererHeader) {
    try {
      const refererUrl = new URL(refererHeader);
      const refererHost = refererUrl.host.toLowerCase();
      const refererHostname = refererUrl.hostname.toLowerCase();
      return allowedHosts.has(refererHost) || allowedHosts.has(refererHostname);
    } catch {
      return false;
    }
  }

  const requestedWith = String(req.headers['x-requested-with'] || '').toLowerCase();
  return requestedWith === 'xmlhttprequest' || requestedWith === 'fetch';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

function signSessionPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', getSessionSigningSecret()).update(payloadB64).digest('base64url');
}

function verifySignedSessionToken(token: string): { pid: number; exp: number } | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = signSessionPayload(payloadB64);
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      pid?: unknown;
      exp?: unknown;
    };
    const pid = Number(parsed.pid);
    const exp = Number(parsed.exp);
    if (!Number.isInteger(pid) || pid <= 0 || !Number.isFinite(exp) || exp < Date.now()) {
      return null;
    }
    return { pid, exp };
  } catch {
    return null;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  const signed = verifySignedSessionToken(token);
  const expiresAt = new Date(signed ? signed.exp : Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  db.prepare(
    'INSERT OR REPLACE INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)'
  ).run(tokenHash, expiresAt);
  db.prepare("DELETE FROM revoked_sessions WHERE expires_at < datetime('now')").run();
}

export function isSessionTokenRevoked(token: string): boolean {
  if (!token) return true;
  const row = db
    .prepare('SELECT 1 FROM revoked_sessions WHERE token_hash = ? LIMIT 1')
    .get(hashSessionToken(token)) as { 1: number } | undefined;
  return Boolean(row);
}

export function createSessionToken(profileId: number): string {
  const expMs = Date.now() + SESSION_TTL_MS;
  const payloadB64 = Buffer.from(
    JSON.stringify({
      pid: profileId,
      exp: expMs,
      jti: crypto.randomBytes(12).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const token = `${payloadB64}.${signSessionPayload(payloadB64)}`;
  const expiresAt = new Date(expMs).toISOString();
  db.prepare('INSERT INTO admin_sessions (token, profile_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    profileId,
    expiresAt
  );
  return token;
}

export function getAdminCount(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM profiles').get() as { cnt: number };
  return row.cnt;
}

export function ensureEnvAdminSeeded(): void {
  const envEmail = process.env.ADMIN_EMAIL?.trim() || null;
  const envUser =
    process.env.ADMIN_USERNAME?.trim() ||
    (envEmail ? envEmail.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'admin' : '');
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (!envUser || !envPass) return;

  const existing = db
    .prepare('SELECT id, password_hash, is_active, role_id, email FROM profiles WHERE LOWER(username) = LOWER(?)')
    .get(envUser) as
    | { id: number; password_hash: string; is_active: number; role_id: number; email: string | null }
    | undefined;
  const superRole = db.prepare("SELECT id FROM staff_roles WHERE name = 'Super Admin'").get() as
    | { id: number }
    | undefined;
  if (!superRole) return;

  if (existing) {
    const needsUpdate =
      !verifyPassword(envPass, existing.password_hash) ||
      existing.is_active !== 1 ||
      existing.role_id !== superRole.id ||
      (envEmail && existing.email !== envEmail);
    if (needsUpdate) {
      const hash = verifyPassword(envPass, existing.password_hash) ? existing.password_hash : hashPassword(envPass);
      db.prepare(
        "UPDATE profiles SET password_hash = ?, email = COALESCE(?, email), role_id = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?"
      ).run(hash, envEmail, superRole.id, existing.id);
    }
  } else {
    const hash = hashPassword(envPass);
    db.prepare(
      'INSERT INTO profiles (username, full_name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?, 1)'
    ).run(envUser, 'Primary Administrator', envEmail, hash, superRole.id);
  }
}

export function hasPermission(user: AdminUser, permission: string): boolean {
  if (user.permissions.includes('*')) return true;
  return user.permissions.includes(permission);
}

export function requireAdminAuth(requiredPermission?: string) {
  return (req: AdminRequest, res: Response, next: NextFunction) => {
    const { token, source } = extractAdminToken(req);
    if (!token || !source) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (source === 'cookie' && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }

    if (isSessionTokenRevoked(token)) {
      res.status(401).json({ error: 'Session revoked. Please log in again.' });
      return;
    }

    const row = db
      .prepare(`
        SELECT s.token, s.expires_at, p.id, p.username, p.full_name, p.email, p.phone, p.role_id, p.is_active,
               r.name as role_name, r.permissions_json
        FROM admin_sessions s
        JOIN profiles p ON p.id = s.profile_id
        JOIN staff_roles r ON r.id = p.role_id
        WHERE s.token = ?
      `)
      .get(token) as
      | {
          token: string;
          expires_at: string;
          id: number;
          username: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          role_id: number;
          is_active: number;
          role_name: string;
          permissions_json: string;
        }
      | undefined;

    let profileRow:
      | {
          id: number;
          username: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          role_id: number;
          is_active: number;
          role_name: string;
          permissions_json: string;
        }
      | undefined;

    if (row) {
      if (new Date(row.expires_at).getTime() < Date.now()) {
        db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
        res.status(401).json({ error: 'Session expired. Please log in again.' });
        return;
      }
      profileRow = row;
    } else {
      const signed = verifySignedSessionToken(token);
      if (signed) {
        profileRow = db
          .prepare(`
            SELECT p.id, p.username, p.full_name, p.email, p.phone, p.role_id, p.is_active,
                   r.name as role_name, r.permissions_json
            FROM profiles p
            JOIN staff_roles r ON r.id = p.role_id
            WHERE p.id = ?
          `)
          .get(signed.pid) as typeof profileRow;
      }
    }

    if (!profileRow || profileRow.is_active !== 1) {
      res.status(401).json({ error: 'Session invalid or account inactive' });
      return;
    }

    let permissions: string[] = [];
    try {
      permissions = JSON.parse(profileRow.permissions_json);
    } catch {
      permissions = [];
    }

    const adminUser: AdminUser = {
      id: profileRow.id,
      username: profileRow.username,
      full_name: profileRow.full_name,
      email: profileRow.email,
      phone: profileRow.phone,
      role_id: profileRow.role_id,
      role_name: profileRow.role_name,
      permissions,
    };

    if (requiredPermission && !hasPermission(adminUser, requiredPermission)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }

    req.adminUser = adminUser;
    req.authToken = token;
    next();
  };
}

export function logActivity(
  actorUsername: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string
) {
  try {
    db.prepare(
      'INSERT INTO activity_logs (actor_username, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)'
    ).run(actorUsername, action, entityType, entityId != null ? String(entityId) : null, details ?? null);
  } catch (err) {
    console.error('Failed to log activity:', err);
  }
}

