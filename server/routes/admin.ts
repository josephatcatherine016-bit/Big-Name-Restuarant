import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  type AdminRequest,
  clearAdminSessionCookie,
  createSessionToken,
  ensureEnvAdminSeeded,
  extractAdminToken,
  getAdminCount,
  hashPassword,
  logActivity,
  requireAdminAuth,
  revokeSessionToken,
  setAdminSessionCookie,
  verifyCookieCsrf,
  verifyPassword,
} from '../auth.ts';
import { checkpointDb, db, publicUploadsDir, receiptsDir } from '../db.ts';
import { formatNaira, sendCustomerEmail } from '../notify.ts';

export const adminRouter = Router();

const publicImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, publicUploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `media-${crypto.randomUUID()}${safeExt}`);
    },
  }),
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

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

adminRouter.get('/auth/status', (req, res) => {
  ensureEnvAdminSeeded();
  const count = getAdminCount();
  const envConfigured = Boolean(
    (process.env.ADMIN_USERNAME?.trim() || process.env.ADMIN_EMAIL?.trim()) && process.env.ADMIN_PASSWORD?.trim()
  );
  res.json({
    needsSetup: count === 0 && !envConfigured,
    envManaged: envConfigured,
    authProvider: 'local',
    supabaseConfigured: Boolean(req.app.locals.supabaseConfigured),
    supabaseSchemaReady: Boolean(req.app.locals.supabaseSchemaReady),
  });
});

adminRouter.post('/auth/bootstrap', (req, res) => {
  try {
    ensureEnvAdminSeeded();
    const envConfigured = Boolean(
      (process.env.ADMIN_USERNAME?.trim() || process.env.ADMIN_EMAIL?.trim()) && process.env.ADMIN_PASSWORD?.trim()
    );
    if (envConfigured || getAdminCount() > 0) {
      res.status(403).json({ error: 'Administrator account is already initialized.' });
      return;
    }

    const username = String(req.body?.username ?? '').trim();
    const fullName = String(req.body?.fullName ?? '').trim() || 'Restaurant Owner';
    const email = String(req.body?.email ?? '').trim() || null;
    const password = String(req.body?.password ?? '');

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const superRole = db.prepare("SELECT id, name, permissions_json FROM staff_roles WHERE name = 'Super Admin'").get() as
      | { id: number; name: string; permissions_json: string }
      | undefined;
    if (!superRole) {
      res.status(500).json({ error: 'System roles missing.' });
      return;
    }

    const hash = hashPassword(password);
    const result = db
      .prepare(
        'INSERT INTO profiles (username, full_name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?, 1)'
      )
      .run(username, fullName, email, hash, superRole.id);
    const profileId = Number(result.lastInsertRowid);
    const token = createSessionToken(profileId);
    setAdminSessionCookie(req, res, token);
    logActivity(username, 'BOOTSTRAP_ADMIN', 'profile', profileId, 'Initial administrator account created');

    res.status(201).json({
      token,
      user: {
        id: profileId,
        username,
        full_name: fullName,
        email,
        phone: null,
        role_id: superRole.id,
        role_name: superRole.name,
        permissions: JSON.parse(superRole.permissions_json),
      },
    });
  } catch (err) {
    console.error('Bootstrap admin error:', err);
    res.status(500).json({ error: 'Unable to create administrator account.' });
  }
});

adminRouter.post('/auth/login', (req, res) => {
  try {
    ensureEnvAdminSeeded();
    const identifier = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!identifier || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const row = db
      .prepare(`
        SELECT p.*, r.name as role_name, r.permissions_json
        FROM profiles p
        JOIN staff_roles r ON r.id = p.role_id
        WHERE LOWER(p.username) = LOWER(?) OR (p.email IS NOT NULL AND LOWER(p.email) = LOWER(?))
      `)
      .get(identifier, identifier) as
      | {
          id: number;
          username: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          password_hash: string;
          role_id: number;
          is_active: number;
          role_name: string;
          permissions_json: string;
        }
      | undefined;

    if (!row || row.is_active !== 1 || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = createSessionToken(row.id);
    setAdminSessionCookie(req, res, token);
    logActivity(row.username, 'LOGIN', 'session', row.id, 'Admin signed in');

    res.json({
      token,
      user: {
        id: row.id,
        username: row.username,
        full_name: row.full_name,
        email: row.email,
        phone: row.phone,
        role_id: row.role_id,
        role_name: row.role_name,
        permissions: JSON.parse(row.permissions_json),
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

adminRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier ?? '').trim();
    if (!identifier) {
      res.status(400).json({ error: 'Please enter your username or email address.' });
      return;
    }

    const user = db
      .prepare('SELECT id, username, email, full_name FROM profiles WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
      .get(identifier, identifier) as
      | { id: number; username: string; email: string | null; full_name: string }
      | undefined;

    if (user && user.email && process.env.RESEND_API_KEY) {
      const resetToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
      db.prepare('INSERT INTO password_resets (token, profile_id, expires_at) VALUES (?, ?, ?)').run(
        resetToken,
        user.id,
        expiresAt
      );
      const appUrl = process.env.APP_URL || '';
      await sendCustomerEmail(
        user.email,
        'Admin Password Reset — BIG NAME Restaurant',
        `<p>Hello ${user.full_name},</p><p>Use this reset token to set a new password: <strong>${resetToken}</strong></p>${appUrl ? `<p>Visit ${appUrl}/admin/login to complete your reset.</p>` : ''}`
      );
    }

    res.json({
      message:
        'If an account with a configured email exists and email delivery is active, a reset token has been sent. You can also reset using the server ADMIN_RECOVERY_KEY if configured.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

adminRouter.post('/auth/reset-password', (req, res) => {
  try {
    const token = String(req.body?.token ?? '').trim();
    const recoveryKey = String(req.body?.recoveryKey ?? '').trim();
    const username = String(req.body?.username ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');

    if (!newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    if (recoveryKey) {
      const envRecovery = process.env.ADMIN_RECOVERY_KEY?.trim();
      if (!envRecovery || recoveryKey !== envRecovery) {
        res.status(403).json({ error: 'Invalid recovery key.' });
        return;
      }
      const user = db.prepare('SELECT id, username FROM profiles WHERE LOWER(username) = LOWER(?)').get(username) as
        | { id: number; username: string }
        | undefined;
      if (!user) {
        res.status(404).json({ error: 'Username not found.' });
        return;
      }
      db.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
        hashPassword(newPassword),
        user.id
      );
      logActivity(user.username, 'PASSWORD_RESET_RECOVERY', 'profile', user.id, 'Password reset via recovery key');
      res.json({ message: 'Password updated successfully. You may now log in.' });
      return;
    }

    if (!token) {
      res.status(400).json({ error: 'Reset token or recovery key is required.' });
      return;
    }

    const resetRow = db
      .prepare('SELECT * FROM password_resets WHERE token = ? AND used = 0')
      .get(token) as { token: string; profile_id: number; expires_at: string } | undefined;

    if (!resetRow || new Date(resetRow.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Reset token is invalid or expired.' });
      return;
    }

    db.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      hashPassword(newPassword),
      resetRow.profile_id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(token);
    res.json({ message: 'Password updated successfully. You may now log in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

adminRouter.post('/auth/refresh', requireAdminAuth(), (req: AdminRequest, res) => {
  res.json({ user: req.adminUser, token: req.authToken });
});

adminRouter.post('/auth/logout', (req, res) => {
  const { token, source } = extractAdminToken(req);
  if (source === 'cookie' && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  if (token) {
    const sessionRow = db
      .prepare('SELECT p.id, p.username FROM admin_sessions s JOIN profiles p ON p.id = s.profile_id WHERE s.token = ?')
      .get(token) as { id: number; username: string } | undefined;
    revokeSessionToken(token);
    if (sessionRow) {
      logActivity(sessionRow.username, 'LOGOUT', 'session', sessionRow.id);
    }
  }
  clearAdminSessionCookie(req, res);
  res.json({ message: 'Logged out' });
});

adminRouter.get('/auth/me', requireAdminAuth(), (req: AdminRequest, res) => {
  res.json({ user: req.adminUser, token: req.authToken });
});

// ==========================================
// IMAGE UPLOAD (PUBLIC ASSETS)
// ==========================================

adminRouter.post('/upload', requireAdminAuth(), (req: AdminRequest, res) => {
  publicImageUpload.single('image')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Image upload failed' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided' });
      return;
    }
    const url = `/uploads/${req.file.filename}`;
    logActivity(req.adminUser!.username, 'UPLOAD_IMAGE', 'media', req.file.filename, url);
    res.json({ url });
  });
});

adminRouter.post('/upload-base64', requireAdminAuth(), (req: AdminRequest, res) => {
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
    const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    const fileName = `media-${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(publicUploadsDir, fileName), buffer);
    const url = `/uploads/${fileName}`;
    logActivity(req.adminUser!.username, 'UPLOAD_IMAGE', 'media', fileName, url);
    res.json({ url });
  } catch (err) {
    console.error('Base64 upload error:', err);
    res.status(500).json({ error: 'Image upload failed.' });
  }
});

// ==========================================
// OVERVIEW & ANALYTICS
// ==========================================

adminRouter.get('/overview', requireAdminAuth(), (_req, res) => {
  try {
    const totalOrders = (db.prepare('SELECT COUNT(*) as cnt FROM orders').get() as { cnt: number }).cnt;
    const todayOrders = (
      db.prepare("SELECT COUNT(*) as cnt FROM orders WHERE date(created_at) = date('now')").get() as { cnt: number }
    ).cnt;
    const pendingOrders = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM orders WHERE order_status NOT IN ('Delivered', 'Cancelled')")
        .get() as { cnt: number }
    ).cnt;
    const completedOrders = (
      db.prepare("SELECT COUNT(*) as cnt FROM orders WHERE order_status = 'Delivered'").get() as { cnt: number }
    ).cnt;
    // Strictly count ONLY verified payments as confirmed revenue!
    const confirmedRevenue = (
      db
        .prepare("SELECT COALESCE(SUM(total_amount), 0) as total FROM orders WHERE payment_status = 'verified'")
        .get() as { total: number }
    ).total;
    const pendingVerifications = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM orders WHERE payment_status = 'pending_verification'")
        .get() as { cnt: number }
    ).cnt;
    const totalCustomers = (db.prepare('SELECT COUNT(*) as cnt FROM customers').get() as { cnt: number }).cnt;
    const totalMenuItems = (db.prepare('SELECT COUNT(*) as cnt FROM menu_items').get() as { cnt: number }).cnt;
    const pricedMenuItems = (
      db.prepare('SELECT COUNT(*) as cnt FROM menu_items WHERE price IS NOT NULL').get() as { cnt: number }
    ).cnt;

    const popularMeals = db
      .prepare(`
        SELECT oi.item_name, SUM(oi.quantity) as total_qty, SUM(oi.line_total) as total_sales
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE o.order_status != 'Cancelled'
        GROUP BY oi.item_name
        ORDER BY total_qty DESC
        LIMIT 6
      `)
      .all();

    const recentOrders = db
      .prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 8')
      .all();

    const recentReviews = db
      .prepare('SELECT * FROM reviews ORDER BY id DESC LIMIT 6')
      .all();

    const dailyRevenue = db
      .prepare(`
        SELECT date(created_at) as day,
               COUNT(*) as order_count,
               COALESCE(SUM(CASE WHEN payment_status = 'verified' THEN total_amount ELSE 0 END), 0) as confirmed_revenue
        FROM orders
        WHERE date(created_at) >= date('now', '-13 days')
        GROUP BY date(created_at)
        ORDER BY day ASC
      `)
      .all();

    const statusBreakdown = db
      .prepare('SELECT order_status, COUNT(*) as count FROM orders GROUP BY order_status')
      .all();

    const paymentBreakdown = db
      .prepare('SELECT payment_method, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as total FROM orders GROUP BY payment_method')
      .all();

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
      recentOrders,
      recentReviews,
      dailyRevenue,
      statusBreakdown,
      paymentBreakdown,
    });
  } catch (err) {
    console.error('Overview error:', err);
    res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

// ==========================================
// ORDERS & PAYMENTS MANAGEMENT
// ==========================================

adminRouter.get('/orders', requireAdminAuth('orders'), (req, res) => {
  try {
    const status = String(req.query.status ?? '').trim();
    const search = String(req.query.search ?? '').trim();

    let sql = `
      SELECT o.*, p.status as payment_record_status, p.receipt_path, p.receipt_mime, p.admin_note as payment_admin_note
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE 1=1
    `;
    const params: Array<string> = [];

    if (status && status !== 'all') {
      sql += ' AND o.order_status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (UPPER(o.order_ref) LIKE UPPER(?) OR LOWER(o.customer_name) LIKE LOWER(?) OR o.customer_phone LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY o.id DESC';
    const orders = db.prepare(sql).all(...params);
    res.json({ orders });
  } catch (err) {
    console.error('Admin orders list error:', err);
    res.status(500).json({ error: 'Unable to fetch orders.' });
  }
});

adminRouter.get('/orders/:id', requireAdminAuth('orders'), (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const payment = db.prepare('SELECT * FROM payments WHERE order_id = ?').get(orderId);
    const history = db.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(orderId);
    res.json({ order, items, payment, history });
  } catch (err) {
    console.error('Admin order detail error:', err);
    res.status(500).json({ error: 'Unable to fetch order details.' });
  }
});

adminRouter.patch('/orders/:id/status', requireAdminAuth('orders'), async (req: AdminRequest, res) => {
  try {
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

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | { id: number; order_ref: string; customer_name: string; customer_email: string | null }
      | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    db.prepare("UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?").run(status, orderId);
    db.prepare('INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES (?, ?, ?, ?)').run(
      orderId,
      status,
      note || `Status updated to ${status}`,
      req.adminUser!.username
    );
    logActivity(req.adminUser!.username, 'UPDATE_ORDER_STATUS', 'order', order.order_ref, status);

    if (order.customer_email) {
      await sendCustomerEmail(
        order.customer_email,
        `Order Update (${order.order_ref}): ${status}`,
        `<p>Hello ${order.customer_name},</p><p>Your order <strong>${order.order_ref}</strong> status is now: <strong>${status}</strong>.</p>${note ? `<p>Note: ${note}</p>` : ''}`
      );
    }

    res.json({ message: 'Order status updated.' });
  } catch (err) {
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Unable to update order status.' });
  }
});

adminRouter.patch('/orders/:id/notes', requireAdminAuth('orders'), (req: AdminRequest, res) => {
  const orderId = Number(req.params.id);
  const internalNotes = String(req.body?.internalNotes ?? '');
  db.prepare("UPDATE orders SET internal_notes = ?, updated_at = datetime('now') WHERE id = ?").run(internalNotes, orderId);
  logActivity(req.adminUser!.username, 'UPDATE_ORDER_NOTES', 'order', orderId);
  res.json({ message: 'Internal notes saved.' });
});

adminRouter.post('/payments/:orderId/verify', requireAdminAuth('payments'), async (req: AdminRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const adminNote = String(req.body?.adminNote ?? '').trim() || 'Payment verified manually by administrator.';

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | {
          id: number;
          order_ref: string;
          customer_id: number | null;
          customer_name: string;
          customer_email: string | null;
          total_amount: number;
          payment_status: string;
        }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.payment_status !== 'verified' && order.customer_id) {
      db.prepare("UPDATE customers SET total_spent = total_spent + ?, updated_at = datetime('now') WHERE id = ?").run(
        order.total_amount,
        order.customer_id
      );
    }

    db.prepare(`
      UPDATE payments
      SET status = 'verified', verified_by = ?, admin_note = ?, updated_at = datetime('now')
      WHERE order_id = ?
    `).run(req.adminUser!.username, adminNote, orderId);

    db.prepare(`
      UPDATE orders
      SET payment_status = 'verified', order_status = 'Payment Confirmed', updated_at = datetime('now')
      WHERE id = ?
    `).run(orderId);

    db.prepare('INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES (?, ?, ?, ?)').run(
      orderId,
      'Payment Confirmed',
      adminNote,
      req.adminUser!.username
    );

    logActivity(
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
    console.error('Verify payment error:', err);
    res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

adminRouter.post('/payments/:orderId/reject', requireAdminAuth('payments'), async (req: AdminRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const adminNote = String(req.body?.adminNote ?? '').trim();

    if (!adminNote) {
      res.status(400).json({ error: 'Please provide a reason for rejecting this payment proof.' });
      return;
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | { id: number; order_ref: string; customer_name: string; customer_email: string | null }
      | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    db.prepare(`
      UPDATE payments
      SET status = 'rejected', verified_by = ?, admin_note = ?, updated_at = datetime('now')
      WHERE order_id = ?
    `).run(req.adminUser!.username, adminNote, orderId);

    db.prepare(`
      UPDATE orders
      SET payment_status = 'rejected', order_status = 'Awaiting Payment', updated_at = datetime('now')
      WHERE id = ?
    `).run(orderId);

    db.prepare('INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES (?, ?, ?, ?)').run(
      orderId,
      'Awaiting Payment',
      `Payment proof rejected: ${adminNote}`,
      req.adminUser!.username
    );

    logActivity(req.adminUser!.username, 'REJECT_PAYMENT', 'payment', order.order_ref, adminNote);

    if (order.customer_email) {
      await sendCustomerEmail(
        order.customer_email,
        `Payment Verification Issue: ${order.order_ref}`,
        `<p>Hello ${order.customer_name},</p><p>We could not verify the payment receipt uploaded for order <strong>${order.order_ref}</strong>.</p><p>Reason: ${adminNote}</p><p>Please upload a valid receipt or contact us on WhatsApp.</p>`
      );
    }

    res.json({ message: 'Payment rejected and customer notified.' });
  } catch (err) {
    console.error('Reject payment error:', err);
    res.status(500).json({ error: 'Unable to reject payment.' });
  }
});

adminRouter.get('/receipts/:filename', requireAdminAuth('payments'), (req, res) => {
  const filename = path.basename(String(req.params.filename ?? ''));
  const resolved = path.resolve(receiptsDir, filename);
  if (!resolved.startsWith(receiptsDir + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Receipt file not found.' });
    return;
  }
  res.sendFile(resolved);
});

// ==========================================
// CATEGORIES CRUD
// ==========================================

adminRouter.get('/categories', requireAdminAuth('menu'), (_req, res) => {
  const categories = db
    .prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM menu_items m WHERE m.category_id = c.id) as item_count
      FROM categories c
      ORDER BY c.sort_order ASC, c.id ASC
    `)
    .all();
  res.json({ categories });
});

adminRouter.post('/categories', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const imageUrl = String(req.body?.image_url ?? '').trim();
    const sortOrder = parseIntOrZero(req.body?.sort_order);
    const isActive = req.body?.is_active === false ? 0 : 1;
    const isAlcoholic = req.body?.is_alcoholic ? 1 : 0;

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const baseSlug = slugify(name) || `cat-${Date.now()}`;
    const existing = db.prepare('SELECT id FROM categories WHERE slug = ?').get(baseSlug);
    const slug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const info = db
      .prepare(
        'INSERT INTO categories (name, slug, description, image_url, sort_order, is_active, is_alcoholic) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, slug, description, imageUrl, sortOrder, isActive, isAlcoholic);

    logActivity(req.adminUser!.username, 'CREATE_CATEGORY', 'category', Number(info.lastInsertRowid), name);
    checkpointDb();
    res.status(201).json({ id: Number(info.lastInsertRowid), slug });
  } catch (err) {
    console.error('Create category error:', err);
    res.status(500).json({ error: 'Unable to create category.' });
  }
});

adminRouter.put('/categories/:id', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  try {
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

    const result = db
      .prepare(`
        UPDATE categories
        SET name = ?, description = ?, image_url = ?, sort_order = ?, is_active = ?, is_alcoholic = ?
        WHERE id = ?
      `)
      .run(name, description, imageUrl, sortOrder, isActive, isAlcoholic, id);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    logActivity(req.adminUser!.username, 'UPDATE_CATEGORY', 'category', id, name);
    checkpointDb();
    res.json({ message: 'Category updated.' });
  } catch (err) {
    console.error('Update category error:', err);
    res.status(500).json({ error: 'Unable to update category.' });
  }
});

adminRouter.delete('/categories/:id', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM menu_items WHERE category_id = ?').get(id) as {
      cnt: number;
    };
    if (countRow.cnt > 0) {
      res.status(400).json({
        error: `Cannot delete category because it still contains ${countRow.cnt} menu item(s). Move or delete those items first.`,
      });
      return;
    }
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    logActivity(req.adminUser!.username, 'DELETE_CATEGORY', 'category', id);
    checkpointDb();
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    console.error('Delete category error:', err);
    res.status(500).json({ error: 'Unable to delete category.' });
  }
});

// ==========================================
// MENU ITEMS, VARIANTS, EXTRAS & PRICING
// ==========================================

adminRouter.get('/menu', requireAdminAuth('menu'), (_req, res) => {
  const items = db
    .prepare(`
      SELECT m.*, c.name as category_name
      FROM menu_items m
      JOIN categories c ON c.id = m.category_id
      ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const variants = db.prepare('SELECT * FROM menu_item_variants ORDER BY sort_order ASC, id ASC').all() as Array<
    Record<string, unknown>
  >;
  const extras = db.prepare('SELECT * FROM menu_item_extras ORDER BY sort_order ASC, id ASC').all() as Array<
    Record<string, unknown>
  >;

  const result = items.map((item) => ({
    ...item,
    variants: variants.filter((v) => Number(v.menu_item_id) === Number(item.id)),
    extras: extras.filter((e) => Number(e.menu_item_id) === Number(item.id)),
  }));

  res.json({ items: result });
});

adminRouter.post('/menu', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  try {
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    const categoryId = Number(body.category_id);
    const description = String(body.description ?? '').trim();
    const imageUrl = String(body.image_url ?? '').trim();
    const price = parseOptionalInt(body.price);
    const promoPrice = parseOptionalInt(body.promo_price);
    const isAvailable = body.is_available === false || body.is_available === 0 ? 0 : 1;
    const isFeatured = body.is_featured ? 1 : 0;
    const isAlcoholic = body.is_alcoholic ? 1 : 0;
    const requiresSwallow = body.requires_swallow ? 1 : 0;
    const sortOrder = parseIntOrZero(body.sort_order);

    if (!name || !Number.isFinite(categoryId) || categoryId <= 0) {
      res.status(400).json({ error: 'Item name and category are required.' });
      return;
    }

    const baseSlug = slugify(name) || `dish-${Date.now()}`;
    const existing = db.prepare('SELECT id FROM menu_items WHERE slug = ?').get(baseSlug);
    const slug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const info = db
      .prepare(`
        INSERT INTO menu_items (
          category_id, name, slug, description, image_url, price, promo_price,
          is_available, is_featured, is_alcoholic, requires_swallow, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        categoryId,
        name,
        slug,
        description,
        imageUrl,
        price,
        promoPrice,
        isAvailable,
        isFeatured,
        isAlcoholic,
        requiresSwallow,
        sortOrder
      );

    const itemId = Number(info.lastInsertRowid);

    if (Array.isArray(body.variants)) {
      const insertVar = db.prepare(
        'INSERT INTO menu_item_variants (menu_item_id, name, price, is_available, sort_order) VALUES (?, ?, ?, ?, ?)'
      );
      body.variants.forEach((v: { name: string; price?: number | null; is_available?: boolean }, idx: number) => {
        if (v.name?.trim()) {
          insertVar.run(
            itemId,
            v.name.trim(),
            parseOptionalInt(v.price),
            v.is_available === false ? 0 : 1,
            idx
          );
        }
      });
    }

    if (Array.isArray(body.extras)) {
      const insertExt = db.prepare(
        'INSERT INTO menu_item_extras (menu_item_id, name, price, is_available, sort_order) VALUES (?, ?, ?, ?, ?)'
      );
      body.extras.forEach((e: { name: string; price?: number; is_available?: boolean }, idx: number) => {
        if (e.name?.trim()) {
          insertExt.run(itemId, e.name.trim(), parseIntOrZero(e.price), e.is_available === false ? 0 : 1, idx);
        }
      });
    }

    logActivity(req.adminUser!.username, 'CREATE_MENU_ITEM', 'menu_item', itemId, name);
    checkpointDb();
    res.status(201).json({ id: itemId });
  } catch (err) {
    console.error('Create menu item error:', err);
    res.status(500).json({ error: 'Unable to create menu item.' });
  }
});

adminRouter.put('/menu/:id', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  try {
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

    const upd = db
      .prepare(`
        UPDATE menu_items
        SET category_id = ?, name = ?, description = ?, image_url = ?, price = ?, promo_price = ?,
            is_available = ?, is_featured = ?, is_alcoholic = ?, requires_swallow = ?, sort_order = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .run(
        categoryId,
        name,
        description,
        imageUrl,
        price,
        promoPrice,
        isAvailable,
        isFeatured,
        isAlcoholic,
        requiresSwallow,
        sortOrder,
        id
      );

    if (upd.changes === 0) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }

    if (Array.isArray(body.variants)) {
      db.prepare('DELETE FROM menu_item_variants WHERE menu_item_id = ?').run(id);
      const insertVar = db.prepare(
        'INSERT INTO menu_item_variants (menu_item_id, name, price, is_available, sort_order) VALUES (?, ?, ?, ?, ?)'
      );
      body.variants.forEach((v: { name: string; price?: number | null; is_available?: boolean }, idx: number) => {
        if (v.name?.trim()) {
          insertVar.run(
            id,
            v.name.trim(),
            parseOptionalInt(v.price),
            v.is_available === false ? 0 : 1,
            idx
          );
        }
      });
    }

    if (Array.isArray(body.extras)) {
      db.prepare('DELETE FROM menu_item_extras WHERE menu_item_id = ?').run(id);
      const insertExt = db.prepare(
        'INSERT INTO menu_item_extras (menu_item_id, name, price, is_available, sort_order) VALUES (?, ?, ?, ?, ?)'
      );
      body.extras.forEach((e: { name: string; price?: number; is_available?: boolean }, idx: number) => {
        if (e.name?.trim()) {
          insertExt.run(id, e.name.trim(), parseIntOrZero(e.price), e.is_available === false ? 0 : 1, idx);
        }
      });
    }

    logActivity(req.adminUser!.username, 'UPDATE_MENU_ITEM', 'menu_item', id, name);
    checkpointDb();
    res.json({ message: 'Menu item updated.' });
  } catch (err) {
    console.error('Update menu item error:', err);
    res.status(500).json({ error: 'Unable to update menu item.' });
  }
});

adminRouter.delete('/menu/:id', requireAdminAuth('menu'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
  logActivity(req.adminUser!.username, 'DELETE_MENU_ITEM', 'menu_item', id);
  checkpointDb();
  res.json({ message: 'Menu item deleted.' });
});

adminRouter.patch('/pricing/bulk', requireAdminAuth('pricing'), (req: AdminRequest, res) => {
  try {
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    const updateStmt = db.prepare(
      "UPDATE menu_items SET price = ?, promo_price = ?, is_available = COALESCE(?, is_available), updated_at = datetime('now') WHERE id = ?"
    );
    db.exec('BEGIN');
    try {
      for (const u of updates) {
        const price = parseOptionalInt(u.price);
        const promo = parseOptionalInt(u.promo_price);
        const avail = u.is_available === undefined ? null : u.is_available ? 1 : 0;
        updateStmt.run(price, promo, avail, Number(u.id));
      }
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }
    logActivity(req.adminUser!.username, 'BULK_PRICE_UPDATE', 'pricing', null, `Updated ${updates.length} item(s)`);
    checkpointDb();
    res.json({ message: `Updated ${updates.length} item price(s).` });
  } catch (err) {
    console.error('Bulk price update error:', err);
    res.status(500).json({ error: 'Unable to save prices.' });
  }
});

// ==========================================
// CUSTOMERS
// ==========================================

adminRouter.get('/customers', requireAdminAuth('customers'), (_req, res) => {
  const customers = db.prepare('SELECT * FROM customers ORDER BY total_spent DESC, id DESC').all();
  res.json({ customers });
});

adminRouter.get('/customers/:id', requireAdminAuth('customers'), (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  const orders = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC').all(id);
  res.json({ customer, orders });
});

// ==========================================
// REVIEWS MODERATION
// ==========================================

adminRouter.get('/reviews', requireAdminAuth('reviews'), (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const rating = Number(req.query.rating ?? 0);
  let sql = 'SELECT * FROM reviews WHERE 1=1';
  const params: Array<string | number> = [];
  if (status && status !== 'all') {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (rating >= 1 && rating <= 5) {
    sql += ' AND rating = ?';
    params.push(rating);
  }
  sql += ' ORDER BY id DESC';
  const reviews = db.prepare(sql).all(...params);
  res.json({ reviews });
});

adminRouter.patch('/reviews/:id', requireAdminAuth('reviews'), (req: AdminRequest, res) => {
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
  if (!status && isFeatured == null) {
    res.status(400).json({ error: 'No valid review changes provided.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM reviews WHERE id = ?').get(id) as { id: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }

  if (status) {
    db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, id);
  }
  if (isFeatured != null) {
    db.prepare('UPDATE reviews SET is_featured = ? WHERE id = ?').run(isFeatured, id);
  }
  checkpointDb();

  const updated = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
  logActivity(req.adminUser!.username, 'MODERATE_REVIEW', 'review', id, status || `featured=${isFeatured}`);
  res.json({ message: 'Review updated.', review: updated });
});

adminRouter.delete('/reviews/:id', requireAdminAuth('reviews'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid review ID.' });
    return;
  }
  const info = db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  checkpointDb();
  logActivity(req.adminUser!.username, 'DELETE_REVIEW', 'review', id);
  res.json({ message: 'Review deleted.' });
});

// ==========================================
// PROMOTIONS & DISCOUNT CODES
// ==========================================

adminRouter.get('/promotions', requireAdminAuth('promotions'), (_req, res) => {
  const promotions = db.prepare('SELECT * FROM promotions ORDER BY sort_order ASC, id DESC').all();
  const discounts = db.prepare('SELECT * FROM discount_codes ORDER BY id DESC').all();
  res.json({ promotions, discounts });
});

adminRouter.post('/promotions', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  const b = req.body ?? {};
  const info = db
    .prepare(
      'INSERT INTO promotions (title, description, image_url, promo_type, badge_text, start_date, end_date, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      String(b.title ?? '').trim(),
      String(b.description ?? '').trim(),
      String(b.image_url ?? '').trim(),
      String(b.promo_type ?? 'Special Offer').trim(),
      String(b.badge_text ?? '').trim(),
      b.start_date || null,
      b.end_date || null,
      b.is_active === false ? 0 : 1,
      Number(b.sort_order ?? 0)
    );
  logActivity(req.adminUser!.username, 'CREATE_PROMOTION', 'promotion', Number(info.lastInsertRowid), b.title);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

adminRouter.put('/promotions/:id', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  db.prepare(`
    UPDATE promotions SET title = ?, description = ?, image_url = ?, promo_type = ?, badge_text = ?, start_date = ?, end_date = ?, is_active = ?, sort_order = ?
    WHERE id = ?
  `).run(
    String(b.title ?? '').trim(),
    String(b.description ?? '').trim(),
    String(b.image_url ?? '').trim(),
    String(b.promo_type ?? 'Special Offer').trim(),
    String(b.badge_text ?? '').trim(),
    b.start_date || null,
    b.end_date || null,
    b.is_active ? 1 : 0,
    Number(b.sort_order ?? 0),
    id
  );
  logActivity(req.adminUser!.username, 'UPDATE_PROMOTION', 'promotion', id, b.title);
  res.json({ message: 'Promotion updated.' });
});

adminRouter.delete('/promotions/:id', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM promotions WHERE id = ?').run(id);
  logActivity(req.adminUser!.username, 'DELETE_PROMOTION', 'promotion', id);
  res.json({ message: 'Promotion deleted.' });
});

adminRouter.post('/discounts', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  try {
    const b = req.body ?? {};
    const code = String(b.code ?? '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Discount code is required.' });
      return;
    }
    const info = db
      .prepare(
        'INSERT INTO discount_codes (code, discount_type, discount_value, min_order_amount, start_date, expires_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        code,
        b.discount_type === 'fixed' ? 'fixed' : 'percentage',
        Math.round(Number(b.discount_value ?? 0)),
        Math.round(Number(b.min_order_amount ?? 0)),
        b.start_date || null,
        b.expires_at || null,
        b.is_active === false ? 0 : 1
      );
    logActivity(req.adminUser!.username, 'CREATE_DISCOUNT', 'discount_code', Number(info.lastInsertRowid), code);
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  } catch (err) {
    console.error('Create discount error:', err);
    res.status(400).json({ error: 'Discount code already exists or is invalid.' });
  }
});

adminRouter.put('/discounts/:id', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  db.prepare(`
    UPDATE discount_codes SET code = ?, discount_type = ?, discount_value = ?, min_order_amount = ?, start_date = ?, expires_at = ?, is_active = ?
    WHERE id = ?
  `).run(
    String(b.code ?? '').trim().toUpperCase(),
    b.discount_type === 'fixed' ? 'fixed' : 'percentage',
    Math.round(Number(b.discount_value ?? 0)),
    Math.round(Number(b.min_order_amount ?? 0)),
    b.start_date || null,
    b.expires_at || null,
    b.is_active ? 1 : 0,
    id
  );
  res.json({ message: 'Discount code updated.' });
});

adminRouter.delete('/discounts/:id', requireAdminAuth('promotions'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM discount_codes WHERE id = ?').run(id);
  res.json({ message: 'Discount code deleted.' });
});

// ==========================================
// SLIDES, WEBSITE CONTENT, GALLERY, SETTINGS
// ==========================================

adminRouter.get('/slides', requireAdminAuth('content'), (_req, res) => {
  const slides = db.prepare('SELECT * FROM homepage_slides ORDER BY slide_order ASC').all();
  res.json({ slides });
});

adminRouter.put('/slides/:id', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  const result = db
    .prepare(`
      UPDATE homepage_slides
      SET headline = ?, description = ?, button_label = ?, button_link = ?, image_url = ?, is_enabled = ?, updated_at = datetime('now')
      WHERE id = ?
    `)
    .run(
      String(b.headline ?? '').trim(),
      String(b.description ?? '').trim(),
      String(b.button_label ?? '').trim(),
      String(b.button_link ?? '/menu').trim(),
      String(b.image_url ?? '').trim(),
      b.is_enabled ? 1 : 0,
      id
    );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Slide not found.' });
    return;
  }
  logActivity(req.adminUser!.username, 'UPDATE_SLIDE', 'homepage_slide', id, b.headline);
  checkpointDb();
  res.json({ message: 'Slide updated.' });
});

adminRouter.patch('/slides/reorder', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const orderedIds: number[] = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(Number) : [];
  if (orderedIds.length !== 3) {
    res.status(400).json({ error: 'All three slide IDs are required.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE homepage_slides SET slide_order = slide_order + 100').run();
    orderedIds.forEach((id, idx) => {
      db.prepare('UPDATE homepage_slides SET slide_order = ? WHERE id = ?').run(idx + 1, id);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Reorder slides error:', err);
    res.status(500).json({ error: 'Unable to reorder slides.' });
    return;
  }
  logActivity(req.adminUser!.username, 'REORDER_SLIDES', 'homepage_slide', null, orderedIds.join(','));
  checkpointDb();
  res.json({ message: 'Slide order saved.' });
});

adminRouter.get('/content', requireAdminAuth('content'), (_req, res) => {
  const content = db.prepare('SELECT * FROM website_content ORDER BY section ASC, key ASC').all();
  res.json({ content });
});

adminRouter.put('/content', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const stmt = db.prepare(`
    UPDATE website_content
    SET content_value = ?, image_url = ?, is_visible = ?, updated_at = datetime('now')
    WHERE key = ?
  `);
  db.exec('BEGIN');
  try {
    for (const item of items) {
      stmt.run(
        String(item.content_value ?? ''),
        String(item.image_url ?? ''),
        item.is_visible === false || item.is_visible === 0 ? 0 : 1,
        String(item.key)
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Update content error:', err);
    res.status(500).json({ error: 'Unable to update website content.' });
    return;
  }
  logActivity(req.adminUser!.username, 'UPDATE_CONTENT', 'website_content', null, `Updated ${items.length} content keys`);
  checkpointDb();
  res.json({ message: 'Website content updated.' });
});

adminRouter.get('/gallery', requireAdminAuth('content'), (_req, res) => {
  const images = db.prepare('SELECT * FROM gallery_images ORDER BY sort_order ASC, id DESC').all();
  res.json({ images });
});

adminRouter.post('/gallery', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const b = req.body ?? {};
  const title = String(b.title ?? '').trim();
  const imageUrl = String(b.image_url ?? '').trim();
  if (!title || !imageUrl) {
    res.status(400).json({ error: 'Gallery title and image are required.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO gallery_images (title, description, category, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      title,
      String(b.description ?? '').trim(),
      String(b.category ?? 'Food Photography').trim() || 'Food Photography',
      imageUrl,
      parseIntOrZero(b.sort_order),
      b.is_active === false ? 0 : 1
    );
  logActivity(req.adminUser!.username, 'ADD_GALLERY_IMAGE', 'gallery', Number(info.lastInsertRowid), title);
  checkpointDb();
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

adminRouter.put('/gallery/:id', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  const title = String(b.title ?? '').trim();
  const imageUrl = String(b.image_url ?? '').trim();
  if (!title || !imageUrl) {
    res.status(400).json({ error: 'Gallery title and image are required.' });
    return;
  }
  const result = db
    .prepare(
      'UPDATE gallery_images SET title = ?, description = ?, category = ?, image_url = ?, sort_order = ?, is_active = ? WHERE id = ?'
    )
    .run(
      title,
      String(b.description ?? '').trim(),
      String(b.category ?? 'Food Photography').trim() || 'Food Photography',
      imageUrl,
      parseIntOrZero(b.sort_order),
      b.is_active ? 1 : 0,
      id
    );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Gallery image not found.' });
    return;
  }
  logActivity(req.adminUser!.username, 'UPDATE_GALLERY_IMAGE', 'gallery', id, title);
  checkpointDb();
  res.json({ message: 'Gallery image updated.' });
});

adminRouter.delete('/gallery/:id', requireAdminAuth('content'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM gallery_images WHERE id = ?').run(id);
  logActivity(req.adminUser!.username, 'DELETE_GALLERY_IMAGE', 'gallery', id);
  checkpointDb();
  res.json({ message: 'Gallery image deleted.' });
});

adminRouter.get('/settings', requireAdminAuth(), (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM restaurant_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

adminRouter.put('/settings', requireAdminAuth(), (req: AdminRequest, res) => {
  const updates = req.body?.settings ?? {};
  const upsert = db.prepare(`
    INSERT INTO restaurant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);
  db.exec('BEGIN');
  try {
    for (const [key, value] of Object.entries(updates)) {
      upsert.run(key, String(value ?? ''));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Unable to save settings.' });
    return;
  }
  logActivity(req.adminUser!.username, 'UPDATE_SETTINGS', 'settings', null, Object.keys(updates).join(', '));
  checkpointDb();
  res.json({ message: 'Settings saved.' });
});

// ==========================================
// DELIVERY ZONES
// ==========================================

adminRouter.get('/delivery-zones', requireAdminAuth(), (_req, res) => {
  const zones = db.prepare('SELECT * FROM delivery_zones ORDER BY sort_order ASC, id ASC').all();
  res.json({ zones });
});

adminRouter.post('/delivery-zones', requireAdminAuth(), (req: AdminRequest, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Delivery zone name is required.' });
    return;
  }
  const fee = parseOptionalInt(b.fee);
  const info = db
    .prepare('INSERT INTO delivery_zones (name, fee, min_order_amount, estimated_time, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      name,
      fee,
      parseIntOrZero(b.min_order_amount),
      String(b.estimated_time ?? '').trim(),
      b.is_active === false ? 0 : 1,
      parseIntOrZero(b.sort_order)
    );
  logActivity(req.adminUser!.username, 'CREATE_DELIVERY_ZONE', 'delivery_zone', Number(info.lastInsertRowid), name);
  checkpointDb();
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

adminRouter.put('/delivery-zones/:id', requireAdminAuth(), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  const name = String(b.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Delivery zone name is required.' });
    return;
  }
  const fee = parseOptionalInt(b.fee);
  const result = db
    .prepare(
      'UPDATE delivery_zones SET name = ?, fee = ?, min_order_amount = ?, estimated_time = ?, is_active = ?, sort_order = ? WHERE id = ?'
    )
    .run(
      name,
      fee,
      parseIntOrZero(b.min_order_amount),
      String(b.estimated_time ?? '').trim(),
      b.is_active ? 1 : 0,
      parseIntOrZero(b.sort_order),
      id
    );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Delivery zone not found.' });
    return;
  }
  logActivity(req.adminUser!.username, 'UPDATE_DELIVERY_ZONE', 'delivery_zone', id, name);
  checkpointDb();
  res.json({ message: 'Delivery zone updated.' });
});

adminRouter.delete('/delivery-zones/:id', requireAdminAuth(), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM delivery_zones WHERE id = ?').run(id);
  checkpointDb();
  res.json({ message: 'Delivery zone deleted.' });
});

// ==========================================
// EVENT ENQUIRIES & CONTACT MESSAGES
// ==========================================

adminRouter.get('/events', requireAdminAuth('events'), (_req, res) => {
  const events = db.prepare('SELECT * FROM event_enquiries ORDER BY id DESC').all();
  res.json({ events });
});

adminRouter.patch('/events/:id', requireAdminAuth('events'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '').trim();
  const adminNotes = String(req.body?.admin_notes ?? '');
  if (!['pending', 'reviewed', 'confirmed', 'declined'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare("UPDATE event_enquiries SET status = ?, admin_notes = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    adminNotes,
    id
  );
  logActivity(req.adminUser!.username, 'UPDATE_EVENT_ENQUIRY', 'event_enquiry', id, status);
  res.json({ message: 'Event enquiry updated.' });
});

adminRouter.delete('/events/:id', requireAdminAuth('events'), (req: AdminRequest, res) => {
  db.prepare('DELETE FROM event_enquiries WHERE id = ?').run(Number(req.params.id));
  res.json({ message: 'Event enquiry removed.' });
});

adminRouter.get('/messages', requireAdminAuth('messages'), (_req, res) => {
  const messages = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  res.json({ messages });
});

adminRouter.patch('/messages/:id', requireAdminAuth('messages'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? 'read').trim();
  const note = String(req.body?.admin_reply_note ?? '');
  db.prepare('UPDATE contact_messages SET status = ?, admin_reply_note = ? WHERE id = ?').run(status, note, id);
  logActivity(req.adminUser!.username, 'UPDATE_CONTACT_MESSAGE', 'contact_message', id, status);
  res.json({ message: 'Message updated.' });
});

adminRouter.delete('/messages/:id', requireAdminAuth('messages'), (req: AdminRequest, res) => {
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(Number(req.params.id));
  res.json({ message: 'Message deleted.' });
});

// ==========================================
// STAFF, ROLES, LOGS, NOTIFICATIONS & ACCOUNT
// ==========================================

adminRouter.get('/staff', requireAdminAuth('*'), (_req, res) => {
  const staff = db
    .prepare(`
      SELECT p.id, p.username, p.full_name, p.email, p.phone, p.role_id, p.is_active, p.created_at,
             r.name as role_name
      FROM profiles p
      JOIN staff_roles r ON r.id = p.role_id
      ORDER BY p.id ASC
    `)
    .all();
  const roles = db.prepare('SELECT * FROM staff_roles ORDER BY id ASC').all();
  res.json({ staff, roles });
});

adminRouter.post('/staff', requireAdminAuth('*'), (req: AdminRequest, res) => {
  try {
    const b = req.body ?? {};
    const username = String(b.username ?? '').trim();
    const fullName = String(b.full_name ?? '').trim();
    const email = String(b.email ?? '').trim() || null;
    const phone = String(b.phone ?? '').trim() || null;
    const password = String(b.password ?? '');
    const roleId = Number(b.role_id);

    if (!username || !fullName || password.length < 8 || !roleId) {
      res.status(400).json({ error: 'Username, full name, role, and 8+ character password are required.' });
      return;
    }

    const info = db
      .prepare(
        'INSERT INTO profiles (username, full_name, email, phone, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
      )
      .run(username, fullName, email, phone, hashPassword(password), roleId);

    logActivity(req.adminUser!.username, 'CREATE_STAFF', 'profile', Number(info.lastInsertRowid), username);
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  } catch (err) {
    console.error('Create staff error:', err);
    res.status(400).json({ error: 'Username already exists or invalid staff data.' });
  }
});

adminRouter.patch('/staff/:id', requireAdminAuth('*'), (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  if (id === req.adminUser!.id && b.is_active === false) {
    res.status(400).json({ error: 'You cannot deactivate your own account.' });
    return;
  }
  db.prepare("UPDATE profiles SET full_name = ?, email = ?, phone = ?, role_id = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    String(b.full_name ?? '').trim(),
    b.email || null,
    b.phone || null,
    Number(b.role_id),
    b.is_active ? 1 : 0,
    id
  );
  if (b.password && String(b.password).length >= 8) {
    db.prepare('UPDATE profiles SET password_hash = ? WHERE id = ?').run(hashPassword(String(b.password)), id);
  }
  logActivity(req.adminUser!.username, 'UPDATE_STAFF', 'profile', id);
  res.json({ message: 'Staff member updated.' });
});

adminRouter.get('/activity-logs', requireAdminAuth(), (_req, res) => {
  const logs = db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 150').all();
  res.json({ logs });
});

adminRouter.get('/notifications', requireAdminAuth(), (_req, res) => {
  const notifications = db.prepare('SELECT * FROM admin_notifications ORDER BY id DESC LIMIT 50').all();
  const unreadCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM admin_notifications WHERE is_read = 0').get() as { cnt: number }
  ).cnt;
  res.json({ notifications, unreadCount });
});

adminRouter.post('/notifications/read', requireAdminAuth(), (req, res) => {
  const id = req.body?.id ? Number(req.body.id) : null;
  if (id) {
    db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(id);
  } else {
    db.prepare('UPDATE admin_notifications SET is_read = 1').run();
  }
  res.json({ message: 'Notifications marked as read.' });
});

adminRouter.put('/account', requireAdminAuth(), (req: AdminRequest, res) => {
  const b = req.body ?? {};
  const fullName = String(b.full_name ?? req.adminUser!.full_name).trim();
  const email = String(b.email ?? '').trim() || null;
  const phone = String(b.phone ?? '').trim() || null;

  db.prepare("UPDATE profiles SET full_name = ?, email = ?, phone = ?, updated_at = datetime('now') WHERE id = ?").run(
    fullName,
    email,
    phone,
    req.adminUser!.id
  );

  if (b.newPassword) {
    const current = db.prepare('SELECT password_hash FROM profiles WHERE id = ?').get(req.adminUser!.id) as {
      password_hash: string;
    };
    if (!b.currentPassword || !verifyPassword(String(b.currentPassword), current.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (String(b.newPassword).length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    db.prepare('UPDATE profiles SET password_hash = ? WHERE id = ?').run(
      hashPassword(String(b.newPassword)),
      req.adminUser!.id
    );
  }

  logActivity(req.adminUser!.username, 'UPDATE_OWN_ACCOUNT', 'profile', req.adminUser!.id);
  res.json({ message: 'Account settings updated.' });
});
