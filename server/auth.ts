import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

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

export function createSessionToken(profileId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString(); // 7 days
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
  const envUser = process.env.ADMIN_USERNAME?.trim();
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (!envUser || !envPass) return;

  const existing = db.prepare('SELECT id, password_hash, is_active FROM profiles WHERE username = ?').get(envUser) as
    | { id: number; password_hash: string; is_active: number }
    | undefined;
  const superRole = db.prepare("SELECT id FROM staff_roles WHERE name = 'Super Admin'").get() as
    | { id: number }
    | undefined;
  if (!superRole) return;

  if (existing) {
    const needsUpdate = !verifyPassword(envPass, existing.password_hash) || existing.is_active !== 1;
    if (needsUpdate) {
      const hash = hashPassword(envPass);
      db.prepare("UPDATE profiles SET password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?").run(
        hash,
        existing.id
      );
    }
  } else {
    const hash = hashPassword(envPass);
    db.prepare(
      'INSERT INTO profiles (username, full_name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?, 1)'
    ).run(envUser, 'Primary Administrator', null, hash, superRole.id);
  }
}

export function hasPermission(user: AdminUser, permission: string): boolean {
  if (user.permissions.includes('*')) return true;
  return user.permissions.includes(permission);
}

export function requireAdminAuth(requiredPermission?: string) {
  return (req: AdminRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid session token' });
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

    if (!row || row.is_active !== 1) {
      res.status(401).json({ error: 'Session invalid or account inactive' });
      return;
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
      res.status(401).json({ error: 'Session expired. Please log in again.' });
      return;
    }

    let permissions: string[] = [];
    try {
      permissions = JSON.parse(row.permissions_json);
    } catch {
      permissions = [];
    }

    const adminUser: AdminUser = {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      role_id: row.role_id,
      role_name: row.role_name,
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
