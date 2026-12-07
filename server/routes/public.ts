import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { db, publicUploadsDir, receiptsDir } from '../db.ts';
import {
  createAdminNotification,
  formatNaira,
  normalizeNigerianPhoneForWhatsApp,
  normalizePhoneComparable,
  sendCustomerEmail,
} from '../notify.ts';

export const publicRouter = Router();

const ALLOWED_RECEIPT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const receiptUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, receiptsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext) ? ext : '.jpg';
      cb(null, `receipt-${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_RECEIPT_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP images or PDF files up to 5MB are allowed.'));
    }
  },
});

const reviewImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, publicUploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `review-${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, or WEBP images up to 4MB are allowed.'));
    }
  },
});

function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM restaurant_settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function getContentMap(): Record<string, { content_value: string; image_url: string; is_visible: number }> {
  const rows = db
    .prepare('SELECT key, content_value, image_url, is_visible FROM website_content')
    .all() as Array<{ key: string; content_value: string; image_url: string; is_visible: number }>;
  const map: Record<string, { content_value: string; image_url: string; is_visible: number }> = {};
  for (const r of rows) {
    map[r.key] = {
      content_value: r.content_value,
      image_url: r.image_url,
      is_visible: r.is_visible,
    };
  }
  return map;
}

function getMenuItemsWithDetails() {
  const items = db
    .prepare(`
      SELECT m.*, c.name as category_name, c.slug as category_slug
      FROM menu_items m
      JOIN categories c ON c.id = m.category_id
      WHERE c.is_active = 1
      ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const variants = db
    .prepare('SELECT * FROM menu_item_variants ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;
  const extras = db
    .prepare('SELECT * FROM menu_item_extras ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;

  const variantsByItem = new Map<number, Array<Record<string, unknown>>>();
  for (const v of variants) {
    const id = Number(v.menu_item_id);
    const list = variantsByItem.get(id) ?? [];
    list.push(v);
    variantsByItem.set(id, list);
  }

  const extrasByItem = new Map<number, Array<Record<string, unknown>>>();
  for (const e of extras) {
    const id = Number(e.menu_item_id);
    const list = extrasByItem.get(id) ?? [];
    list.push(e);
    extrasByItem.set(id, list);
  }

  return items.map((item) => ({
    ...item,
    variants: variantsByItem.get(Number(item.id)) ?? [],
    extras: extrasByItem.get(Number(item.id)) ?? [],
  }));
}

function dedupeApprovedReviews<T extends Record<string, unknown>>(rows: T[]): T[] {
  const seenIds = new Set<number>();
  const seenContent = new Set<string>();
  const result: T[] = [];
  for (const row of rows) {
    if (String(row.status ?? '').trim().toLowerCase() !== 'approved') continue;
    const id = Number(row.id);
    if (Number.isFinite(id) && seenIds.has(id)) continue;
    const sig = `${String(row.customer_name ?? '').trim().toLowerCase()}|${Number(row.rating ?? 0)}|${String(row.comment ?? '').trim().toLowerCase()}`;
    if (seenContent.has(sig)) continue;
    if (Number.isFinite(id)) seenIds.add(id);
    seenContent.add(sig);
    result.push(row);
  }
  return result;
}

publicRouter.get('/bootstrap', (_req, res) => {
  try {
    const settings = getSettingsMap();
    const content = getContentMap();
    const slides = db
      .prepare('SELECT * FROM homepage_slides WHERE is_enabled = 1 ORDER BY slide_order ASC')
      .all();
    const categories = db
      .prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    const menuItems = getMenuItemsWithDetails();
    const promotions = db
      .prepare(`
        SELECT * FROM promotions
        WHERE is_active = 1
          AND (start_date IS NULL OR start_date = '' OR date(start_date) <= date('now'))
          AND (end_date IS NULL OR end_date = '' OR date(end_date) >= date('now'))
        ORDER BY sort_order ASC, id DESC
      `)
      .all();
    const deliveryZones = db
      .prepare('SELECT * FROM delivery_zones WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    const rawReviews = db
      .prepare("SELECT * FROM reviews WHERE status = 'approved' ORDER BY is_featured DESC, id DESC")
      .all() as Array<Record<string, unknown>>;
    const reviews = dedupeApprovedReviews(rawReviews);
    const gallery = db
      .prepare('SELECT * FROM gallery_images WHERE is_active = 1 ORDER BY sort_order ASC, id DESC')
      .all();

    res.json({
      settings,
      content,
      slides,
      categories,
      menuItems,
      promotions,
      deliveryZones,
      reviews,
      gallery,
    });
  } catch (err) {
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Unable to load storefront data.' });
  }
});

publicRouter.get('/reviews', (_req, res) => {
  try {
    const rawReviews = db
      .prepare(
        "SELECT id, customer_name, rating, title, comment, image_url, status, is_featured, created_at FROM reviews WHERE status = 'approved' ORDER BY is_featured DESC, id DESC"
      )
      .all() as Array<Record<string, unknown>>;
    res.json({ reviews: dedupeApprovedReviews(rawReviews) });
  } catch (err) {
    console.error('Get public reviews error:', err);
    res.status(500).json({ error: 'Unable to load customer reviews.' });
  }
});

publicRouter.get('/menu/:slugOrId', (req, res) => {
  try {
    const param = req.params.slugOrId;
    const item = db
      .prepare(`
        SELECT m.*, c.name as category_name, c.slug as category_slug
        FROM menu_items m
        JOIN categories c ON c.id = m.category_id
        WHERE (m.slug = ? OR CAST(m.id AS TEXT) = ?) AND c.is_active = 1
      `)
      .get(param, param) as Record<string, unknown> | undefined;

    if (!item) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }

    const variants = db
      .prepare('SELECT * FROM menu_item_variants WHERE menu_item_id = ? ORDER BY sort_order ASC, id ASC')
      .all(Number(item.id));
    const extras = db
      .prepare('SELECT * FROM menu_item_extras WHERE menu_item_id = ? ORDER BY sort_order ASC, id ASC')
      .all(Number(item.id));

    res.json({ ...item, variants, extras });
  } catch (err) {
    console.error('Menu detail error:', err);
    res.status(500).json({ error: 'Unable to fetch food item.' });
  }
});

publicRouter.post('/discount/validate', (req, res) => {
  try {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal ?? 0);
    if (!code) {
      res.status(400).json({ error: 'Please enter a discount code.' });
      return;
    }

    const promo = db
      .prepare(`
        SELECT * FROM discount_codes
        WHERE UPPER(code) = ? AND is_active = 1
          AND (start_date IS NULL OR start_date = '' OR date(start_date) <= date('now'))
          AND (expires_at IS NULL OR expires_at = '' OR date(expires_at) >= date('now'))
      `)
      .get(code) as
      | {
          id: number;
          code: string;
          discount_type: 'percentage' | 'fixed';
          discount_value: number;
          min_order_amount: number;
        }
      | undefined;

    if (!promo) {
      res.status(404).json({ error: 'Discount code is invalid or expired.' });
      return;
    }

    if (subtotal < promo.min_order_amount) {
      res.status(400).json({
        error: `Minimum order of ${formatNaira(promo.min_order_amount)} is required for this code.`,
      });
      return;
    }

    const discountAmount =
      promo.discount_type === 'percentage'
        ? Math.min(subtotal, Math.round((subtotal * promo.discount_value) / 100))
        : Math.min(subtotal, promo.discount_value);

    res.json({
      valid: true,
      code: promo.code,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
      discount_amount: discountAmount,
    });
  } catch (err) {
    console.error('Discount validate error:', err);
    res.status(500).json({ error: 'Unable to validate discount code.' });
  }
});

interface IncomingOrderItem {
  menuItemId: number;
  variantId?: number | null;
  extraIds?: number[];
  swallowChoice?: string | null;
  quantity: number;
}

publicRouter.post('/orders', async (req, res) => {
  try {
    const body = req.body ?? {};
    const customerName = String(body.customerName ?? '').trim();
    const customerPhone = String(body.customerPhone ?? '').trim();
    const customerEmail = String(body.customerEmail ?? '').trim() || null;
    const fulfillmentType = body.fulfillmentType === 'delivery' ? 'delivery' : body.fulfillmentType === 'pickup' ? 'pickup' : null;
    const deliveryZoneId = body.deliveryZoneId ? Number(body.deliveryZoneId) : null;
    const deliveryAddress = String(body.deliveryAddress ?? '').trim() || null;
    const directions = String(body.directions ?? '').trim() || null;
    const orderNotes = String(body.orderNotes ?? '').trim() || null;
    const paymentMethod = body.paymentMethod === 'bank_transfer' ? 'bank_transfer' : body.paymentMethod === 'whatsapp' ? 'whatsapp' : null;
    const discountCodeInput = String(body.discountCode ?? '').trim().toUpperCase() || null;
    const items = Array.isArray(body.items) ? (body.items as IncomingOrderItem[]) : [];

    if (!customerName || customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!customerPhone || customerPhone.replace(/\D/g, '').length < 10) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (!fulfillmentType) {
      res.status(400).json({ error: 'Please select Delivery or Restaurant Pickup.' });
      return;
    }
    if (!paymentMethod) {
      res.status(400).json({ error: 'Please select a payment method.' });
      return;
    }
    if (items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    const settings = getSettingsMap();
    if (fulfillmentType === 'delivery' && settings.delivery_enabled !== 'true') {
      res.status(400).json({ error: 'Home/office delivery is currently disabled by the restaurant.' });
      return;
    }
    if (fulfillmentType === 'pickup' && settings.pickup_enabled !== 'true') {
      res.status(400).json({ error: 'Restaurant pickup is currently disabled.' });
      return;
    }
    if (fulfillmentType === 'delivery' && (!deliveryAddress || deliveryAddress.length < 5)) {
      res.status(400).json({ error: 'Please provide your delivery address.' });
      return;
    }

    if (paymentMethod === 'bank_transfer' && (!settings.bank_account_number || !settings.bank_name)) {
      res.status(400).json({
        error: 'Bank transfer details have not been configured yet by the restaurant. Please choose WhatsApp ordering or contact the restaurant.',
      });
      return;
    }

    // Validate every item strictly against DB prices!
    const validatedItems: Array<{
      menuItemId: number;
      itemName: string;
      variantName: string | null;
      swallowChoice: string | null;
      extras: Array<{ id: number; name: string; price: number }>;
      unitPrice: number;
      quantity: number;
      lineTotal: number;
    }> = [];

    let subtotal = 0;

    for (const incoming of items) {
      const qty = Math.max(1, Math.min(50, Math.floor(Number(incoming.quantity || 1))));
      const dbItem = db
        .prepare('SELECT * FROM menu_items WHERE id = ?')
        .get(Number(incoming.menuItemId)) as
        | {
            id: number;
            name: string;
            price: number | null;
            promo_price: number | null;
            is_available: number;
            requires_swallow: number;
          }
        | undefined;

      if (!dbItem) {
        res.status(400).json({ error: 'One of the selected meals no longer exists.' });
        return;
      }
      if (dbItem.is_available !== 1) {
        res.status(400).json({ error: `${dbItem.name} is currently unavailable.` });
        return;
      }

      let basePrice = dbItem.promo_price != null ? dbItem.promo_price : dbItem.price;
      let variantName: string | null = null;

      if (incoming.variantId) {
        const dbVariant = db
          .prepare('SELECT * FROM menu_item_variants WHERE id = ? AND menu_item_id = ?')
          .get(Number(incoming.variantId), dbItem.id) as
          | { id: number; name: string; price: number | null; is_available: number }
          | undefined;
        if (!dbVariant || dbVariant.is_available !== 1) {
          res.status(400).json({ error: `Selected portion for ${dbItem.name} is unavailable.` });
          return;
        }
        variantName = dbVariant.name;
        if (dbVariant.price != null) {
          basePrice = dbVariant.price;
        }
      }

      if (basePrice == null) {
        res.status(400).json({
          error: `${dbItem.name} does not have an admin-configured price yet and cannot be ordered online.`,
        });
        return;
      }

      const selectedExtras: Array<{ id: number; name: string; price: number }> = [];
      let extrasTotal = 0;
      if (Array.isArray(incoming.extraIds) && incoming.extraIds.length > 0) {
        for (const eid of incoming.extraIds) {
          const dbExtra = db
            .prepare('SELECT * FROM menu_item_extras WHERE id = ? AND menu_item_id = ? AND is_available = 1')
            .get(Number(eid), dbItem.id) as { id: number; name: string; price: number } | undefined;
          if (dbExtra) {
            selectedExtras.push({ id: dbExtra.id, name: dbExtra.name, price: dbExtra.price });
            extrasTotal += dbExtra.price;
          }
        }
      }

      const swallowChoice = dbItem.requires_swallow
        ? String(incoming.swallowChoice ?? '').trim() || null
        : null;

      if (dbItem.requires_swallow && !swallowChoice) {
        res.status(400).json({ error: `Please select a swallow option for ${dbItem.name}.` });
        return;
      }

      const unitPrice = basePrice + extrasTotal;
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;

      validatedItems.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        variantName,
        swallowChoice,
        extras: selectedExtras,
        unitPrice,
        quantity: qty,
        lineTotal,
      });
    }

    const minOrderAmount = Number(settings.min_order_amount || 0);
    if (minOrderAmount > 0 && subtotal < minOrderAmount) {
      res.status(400).json({ error: `Minimum order amount is ${formatNaira(minOrderAmount)}.` });
      return;
    }

    // Delivery Zone validation
    let deliveryFee = 0;
    let deliveryZoneName: string | null = null;
    if (fulfillmentType === 'delivery' && deliveryZoneId) {
      const zone = db
        .prepare('SELECT * FROM delivery_zones WHERE id = ? AND is_active = 1')
        .get(deliveryZoneId) as
        | { id: number; name: string; fee: number | null; min_order_amount: number }
        | undefined;
      if (!zone) {
        res.status(400).json({ error: 'Selected delivery zone is invalid.' });
        return;
      }
      if (zone.min_order_amount > 0 && subtotal < zone.min_order_amount) {
        res.status(400).json({
          error: `Minimum order for ${zone.name} delivery is ${formatNaira(zone.min_order_amount)}.`,
        });
        return;
      }
      deliveryZoneName = zone.name;
      deliveryFee = zone.fee ?? 0;
    }

    // Discount code validation
    let appliedDiscountCode: string | null = null;
    let discountAmount = 0;
    if (discountCodeInput) {
      const promo = db
        .prepare(`
          SELECT * FROM discount_codes
          WHERE UPPER(code) = ? AND is_active = 1
            AND (start_date IS NULL OR start_date = '' OR date(start_date) <= date('now'))
            AND (expires_at IS NULL OR expires_at = '' OR date(expires_at) >= date('now'))
        `)
        .get(discountCodeInput) as
        | {
            id: number;
            code: string;
            discount_type: 'percentage' | 'fixed';
            discount_value: number;
            min_order_amount: number;
          }
        | undefined;

      if (promo && subtotal >= promo.min_order_amount) {
        appliedDiscountCode = promo.code;
        discountAmount =
          promo.discount_type === 'percentage'
            ? Math.min(subtotal, Math.round((subtotal * promo.discount_value) / 100))
            : Math.min(subtotal, promo.discount_value);
        db.prepare('UPDATE discount_codes SET usage_count = usage_count + 1 WHERE id = ?').run(promo.id);
      }
    }

    const totalAmount = Math.max(0, subtotal + deliveryFee - discountAmount);
    const orderRef = `BN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Upsert customer by normalized phone
    const normalizedPhone = normalizePhoneComparable(customerPhone);
    const existingCustomer = db
      .prepare('SELECT id FROM customers WHERE phone = ?')
      .get(normalizedPhone) as { id: number } | undefined;

    let customerId: number;
    if (existingCustomer) {
      customerId = existingCustomer.id;
      db.prepare(`
        UPDATE customers
        SET full_name = ?, email = COALESCE(?, email), total_orders = total_orders + 1, updated_at = datetime('now')
        WHERE id = ?
      `).run(customerName, customerEmail, customerId);
    } else {
      const custRes = db
        .prepare('INSERT INTO customers (full_name, phone, email, total_orders, total_spent) VALUES (?, ?, ?, 1, 0)')
        .run(customerName, normalizedPhone, customerEmail);
      customerId = Number(custRes.lastInsertRowid);
    }

    // Build WhatsApp redirect link
    const waDigits = normalizeNigerianPhoneForWhatsApp(settings.whatsapp_number || '08053569549');
    const itemLines = validatedItems
      .map((it) => {
        const opts = [
          it.variantName,
          it.swallowChoice ? `Swallow: ${it.swallowChoice}` : null,
          it.extras.length ? `Extras: ${it.extras.map((e) => e.name).join(', ')}` : null,
        ]
          .filter(Boolean)
          .join(' | ');
        return `- ${it.quantity}x ${it.itemName}${opts ? ` (${opts})` : ''} — ${formatNaira(it.lineTotal)}`;
      })
      .join('\n');

    const waMessage = [
      'Hello BIG NAME Restaurant, I would like to confirm my food order.',
      '',
      `Order Reference: ${orderRef}`,
      `Customer: ${customerName} (${customerPhone})`,
      '',
      'Items:',
      itemLines,
      '',
      `Subtotal: ${formatNaira(subtotal)}`,
      fulfillmentType === 'delivery'
        ? `Delivery (${deliveryZoneName || 'Standard'}): ${deliveryFee > 0 ? formatNaira(deliveryFee) : 'To be confirmed'}`
        : 'Fulfillment: Restaurant Pickup',
      discountAmount > 0 ? `Discount (${appliedDiscountCode}): -${formatNaira(discountAmount)}` : null,
      `Total: ${formatNaira(totalAmount)}`,
      fulfillmentType === 'delivery' && deliveryAddress ? `Address: ${deliveryAddress}` : null,
      directions ? `Directions: ${directions}` : null,
      orderNotes ? `Notes: ${orderNotes}` : null,
      '',
      `Payment Method: ${paymentMethod === 'whatsapp' ? 'WhatsApp Payment Assistance' : 'Bank Transfer'}`,
      paymentMethod === 'whatsapp' ? 'Please provide the necessary payment instructions.' : 'I have placed this order via Bank Transfer.',
    ]
      .filter((line) => line !== null)
      .join('\n');

    const whatsappUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`;

    const initialStatus = 'Awaiting Payment';

    const orderInsert = db
      .prepare(`
        INSERT INTO orders (
          order_ref, customer_id, customer_name, customer_phone, customer_email,
          fulfillment_type, delivery_zone_id, delivery_zone_name, delivery_address,
          directions, order_notes, payment_method, payment_status, order_status,
          subtotal, delivery_fee, discount_code, discount_amount, total_amount, whatsapp_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        orderRef,
        customerId,
        customerName,
        normalizedPhone,
        customerEmail,
        fulfillmentType,
        deliveryZoneId,
        deliveryZoneName,
        deliveryAddress,
        directions,
        orderNotes,
        paymentMethod,
        initialStatus,
        subtotal,
        deliveryFee,
        appliedDiscountCode,
        discountAmount,
        totalAmount,
        whatsappUrl
      );

    const orderId = Number(orderInsert.lastInsertRowid);

    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (
        order_id, menu_item_id, item_name, variant_name, swallow_choice, extras_json, unit_price, quantity, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of validatedItems) {
      insertOrderItem.run(
        orderId,
        item.menuItemId,
        item.itemName,
        item.variantName,
        item.swallowChoice,
        JSON.stringify(item.extras),
        item.unitPrice,
        item.quantity,
        item.lineTotal
      );
    }

    db.prepare(`
      INSERT INTO payments (order_id, payment_method, amount, bank_name, account_name, account_number, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      orderId,
      paymentMethod,
      totalAmount,
      paymentMethod === 'bank_transfer' ? settings.bank_name || null : null,
      paymentMethod === 'bank_transfer' ? settings.bank_account_name || null : null,
      paymentMethod === 'bank_transfer' ? settings.bank_account_number || null : null
    );

    const insertHistory = db.prepare('INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES (?, ?, ?, ?)');
    insertHistory.run(orderId, 'Order Received', 'Order submitted by customer.', customerName);
    insertHistory.run(orderId, 'Awaiting Payment', `Payment method selected: ${paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'WhatsApp Ordering'}.`, 'System');

    createAdminNotification(
      'new_order',
      `New Order ${orderRef}`,
      `${customerName} placed an order worth ${formatNaira(totalAmount)} (${paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'WhatsApp'}).`,
      '/admin/orders'
    );

    if (customerEmail) {
      await sendCustomerEmail(
        customerEmail,
        `Order Received: ${orderRef} — BIG NAME Restaurant`,
        `<p>Hello ${customerName},</p><p>Thank you for your order <strong>${orderRef}</strong> totaling <strong>${formatNaira(totalAmount)}</strong>.</p><p>Status: ${initialStatus}</p><p>You can track your order anytime on our website using your Order Reference and phone number.</p>`
      );
    }

    res.status(201).json({
      order: {
        id: orderId,
        order_ref: orderRef,
        customer_name: customerName,
        customer_phone: normalizedPhone,
        fulfillment_type: fulfillmentType,
        payment_method: paymentMethod,
        payment_status: 'awaiting_payment',
        order_status: initialStatus,
        subtotal,
        delivery_fee: deliveryFee,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        whatsapp_url: whatsappUrl,
        bank_details:
          paymentMethod === 'bank_transfer'
            ? {
                bank_name: settings.bank_name,
                account_name: settings.bank_account_name,
                account_number: settings.bank_account_number,
              }
            : null,
      },
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Unable to submit order. Please try again.' });
  }
});

publicRouter.post('/orders/:orderRef/receipt', (req, res) => {
  receiptUpload.single('receipt')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Invalid receipt upload.' });
      return;
    }

    try {
      const orderRef = String(req.params.orderRef ?? '').trim().toUpperCase();
      const phoneInput = normalizePhoneComparable(String(req.body?.phone ?? '').trim());

      if (!req.file) {
        res.status(400).json({ error: 'Please select a payment receipt image or PDF to upload.' });
        return;
      }

      const order = db
        .prepare('SELECT * FROM orders WHERE UPPER(order_ref) = ?')
        .get(orderRef) as
        | {
            id: number;
            order_ref: string;
            customer_name: string;
            customer_phone: string;
            customer_email: string | null;
            payment_method: string;
            payment_status: string;
          }
        | undefined;

      if (!order || normalizePhoneComparable(order.customer_phone) !== phoneInput) {
        fs.unlink(req.file.path, () => {});
        res.status(404).json({ error: 'Matching order not found. Please verify your order reference and phone number.' });
        return;
      }

      if (order.payment_status === 'verified') {
        fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Payment for this order has already been verified.' });
        return;
      }

      // Remove old receipt file if re-uploading
      const existingPayment = db.prepare('SELECT receipt_path FROM payments WHERE order_id = ?').get(order.id) as
        | { receipt_path: string | null }
        | undefined;
      if (existingPayment?.receipt_path) {
        const oldPath = path.resolve(receiptsDir, existingPayment.receipt_path);
        if (oldPath.startsWith(receiptsDir + path.sep) && fs.existsSync(oldPath)) {
          fs.unlink(oldPath, () => {});
        }
      }

      db.prepare(`
        UPDATE payments
        SET receipt_path = ?, receipt_mime = ?, status = 'pending_verification', updated_at = datetime('now')
        WHERE order_id = ?
      `).run(req.file.filename, req.file.mimetype, order.id);

      db.prepare(`
        UPDATE orders
        SET payment_status = 'pending_verification', order_status = 'Payment Under Verification', updated_at = datetime('now')
        WHERE id = ?
      `).run(order.id);

      db.prepare('INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES (?, ?, ?, ?)').run(
        order.id,
        'Payment Under Verification',
        'Customer uploaded bank transfer payment receipt for manual verification.',
        order.customer_name
      );

      createAdminNotification(
        'receipt_uploaded',
        `Receipt Uploaded: ${order.order_ref}`,
        `${order.customer_name} uploaded a payment receipt awaiting manual verification.`,
        '/admin/payments'
      );

      if (order.customer_email) {
        await sendCustomerEmail(
          order.customer_email,
          `Payment Receipt Submitted: ${order.order_ref}`,
          `<p>Hello ${order.customer_name},</p><p>Your payment receipt for order <strong>${order.order_ref}</strong> has been submitted successfully. Your payment is awaiting verification by our team.</p>`
        );
      }

      res.json({
        message: 'Your payment receipt has been submitted successfully. Your payment is awaiting verification.',
        order_ref: order.order_ref,
        payment_status: 'pending_verification',
        order_status: 'Payment Under Verification',
      });
    } catch (err) {
      console.error('Receipt upload error:', err);
      res.status(500).json({ error: 'Unable to save payment receipt.' });
    }
  });
});

publicRouter.get('/orders/track', (req, res) => {
  try {
    const orderRef = String(req.query.orderRef ?? '').trim().toUpperCase();
    const phone = normalizePhoneComparable(String(req.query.phone ?? '').trim());

    if (!orderRef || !phone) {
      res.status(400).json({ error: 'Both Order Reference and Phone Number are required.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE UPPER(order_ref) = ?')
      .get(orderRef) as Record<string, unknown> | undefined;

    if (!order || normalizePhoneComparable(String(order.customer_phone)) !== phone) {
      res.status(404).json({ error: 'No order found matching that Order Reference and Phone Number.' });
      return;
    }

    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(order.id));
    const history = db
      .prepare('SELECT status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY id ASC')
      .all(Number(order.id));
    const payment = db
      .prepare('SELECT payment_method, status, bank_name, account_name, account_number, admin_note, receipt_path FROM payments WHERE order_id = ?')
      .get(Number(order.id)) as Record<string, unknown> | undefined;

    // Never expose internal receipt path or internal notes to public tracker
    res.json({
      order: {
        order_ref: order.order_ref,
        customer_name: order.customer_name,
        fulfillment_type: order.fulfillment_type,
        delivery_zone_name: order.delivery_zone_name,
        delivery_address: order.delivery_address,
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        order_status: order.order_status,
        subtotal: order.subtotal,
        delivery_fee: order.delivery_fee,
        discount_amount: order.discount_amount,
        total_amount: order.total_amount,
        whatsapp_url: order.whatsapp_url,
        created_at: order.created_at,
        has_receipt: Boolean(payment?.receipt_path),
        payment_rejection_note: payment?.status === 'rejected' ? payment.admin_note : null,
      },
      items,
      history,
    });
  } catch (err) {
    console.error('Track order error:', err);
    res.status(500).json({ error: 'Unable to track order.' });
  }
});

publicRouter.post('/reviews', (req, res) => {
  reviewImageUpload.single('image')(req, res, (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Invalid image upload.' });
      return;
    }
    try {
      // Honeypot anti-spam check
      if (req.body?.website) {
        res.status(400).json({ error: 'Submission rejected.' });
        return;
      }

      const customerName = String(req.body?.customerName ?? '').trim();
      const rating = Math.floor(Number(req.body?.rating ?? 0));
      const title = String(req.body?.title ?? '').trim() || null;
      const comment = String(req.body?.comment ?? '').trim();

      if (!customerName || customerName.length < 2) {
        if (req.file) fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Please enter your name.' });
        return;
      }
      if (rating < 1 || rating > 5) {
        if (req.file) fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Please choose a star rating from 1 to 5.' });
        return;
      }
      if (!comment || comment.length < 8) {
        if (req.file) fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Please write a short review (at least 8 characters).' });
        return;
      }

      const existingDup = db
        .prepare(
          'SELECT id FROM reviews WHERE LOWER(TRIM(customer_name)) = LOWER(?) AND rating = ? AND LOWER(TRIM(comment)) = LOWER(?) LIMIT 1'
        )
        .get(customerName, rating, comment) as { id: number } | undefined;

      if (existingDup) {
        if (req.file) fs.unlink(req.file.path, () => {});
        res.status(409).json({ error: 'You have already submitted this review.' });
        return;
      }

      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

      const info = db.prepare(`
        INSERT INTO reviews (customer_name, rating, title, comment, image_url, status, is_featured)
        VALUES (?, ?, ?, ?, ?, 'pending', 0)
      `).run(customerName, rating, title, comment, imageUrl);

      createAdminNotification(
        'new_review',
        'New Customer Review Pending Approval',
        `${customerName} submitted a ${rating}-star review.`,
        '/admin/reviews'
      );

      res.status(201).json({
        message: 'Thank you for sharing your experience with BIG NAME Restaurant. Your review has been submitted for approval.',
        review: { id: Number(info.lastInsertRowid), status: 'pending' },
      });
    } catch (err) {
      console.error('Review submit error:', err);
      res.status(500).json({ error: 'Unable to submit review.' });
    }
  });
});

publicRouter.post('/contact', (req, res) => {
  try {
    const body = req.body ?? {};
    if (body.website) {
      res.status(400).json({ error: 'Submission rejected.' });
      return;
    }
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim();
    const phone = String(body.phone ?? '').trim() || null;
    const subject = String(body.subject ?? '').trim();
    const message = String(body.message ?? '').trim();

    if (!name || !email || !email.includes('@') || !subject || !message) {
      res.status(400).json({ error: 'Please fill in your name, valid email, subject, and message.' });
      return;
    }

    db.prepare('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?)').run(
      name,
      email,
      phone,
      subject,
      message
    );

    createAdminNotification('contact_message', `New Contact Message: ${subject}`, `From ${name} (${email})`, '/admin/messages');

    res.status(201).json({ message: 'Your message has been sent. Our team will respond shortly.' });
  } catch (err) {
    console.error('Contact submit error:', err);
    res.status(500).json({ error: 'Unable to send contact message.' });
  }
});

publicRouter.post('/events', (req, res) => {
  try {
    const body = req.body ?? {};
    if (body.website) {
      res.status(400).json({ error: 'Submission rejected.' });
      return;
    }
    const customerName = String(body.customerName ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const eventType = String(body.eventType ?? '').trim();
    const preferredDate = String(body.preferredDate ?? '').trim();
    const guestCount = Math.max(1, Math.floor(Number(body.guestCount ?? 0)));
    const requirements = String(body.requirements ?? '').trim() || null;

    if (!customerName || !phone || !email || !email.includes('@') || !eventType || !preferredDate || guestCount < 1) {
      res.status(400).json({ error: 'Please complete all required event enquiry fields.' });
      return;
    }

    db.prepare(`
      INSERT INTO event_enquiries (customer_name, phone, email, event_type, preferred_date, guest_count, requirements, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(customerName, phone, email, eventType, preferredDate, guestCount, requirements);

    createAdminNotification(
      'event_enquiry',
      `New Event Enquiry: ${eventType}`,
      `${customerName} requested ${preferredDate} for ${guestCount} guests.`,
      '/admin/events'
    );

    res.status(201).json({
      message: 'Your event enquiry has been received and is pending review by BIG NAME Event Centre management.',
    });
  } catch (err) {
    console.error('Event enquiry error:', err);
    res.status(500).json({ error: 'Unable to submit event enquiry.' });
  }
});
