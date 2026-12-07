import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  createSupabaseAdminNotification,
  ensureSupabaseBuckets,
  getSupabaseAdmin,
  SUPABASE_PUBLIC_MEDIA_BUCKET,
  SUPABASE_RECEIPTS_BUCKET,
} from '../supabase.ts';
import {
  formatNaira,
  normalizeNigerianPhoneForWhatsApp,
  normalizePhoneComparable,
  sendCustomerEmail,
} from '../notify.ts';

export const publicSupabaseRouter = Router();

const ALLOWED_RECEIPT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const receiptUpload = multer({
  storage: multer.memoryStorage(),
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
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, or WEBP images up to 4MB are allowed.'));
    }
  },
});

function isDateWithinRange(startDate?: string | null, endDate?: string | null): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (startDate && startDate.trim() !== '' && startDate.slice(0, 10) > today) return false;
  if (endDate && endDate.trim() !== '' && endDate.slice(0, 10) < today) return false;
  return true;
}

async function getSettingsMap(): Promise<Record<string, string>> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase.from('restaurant_settings').select('key, value');
  const map: Record<string, string> = {};
  for (const r of data ?? []) map[String(r.key)] = String(r.value ?? '');
  return map;
}

async function getContentMap(): Promise<Record<string, { content_value: string; image_url: string; is_visible: number }>> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase.from('website_content').select('key, content_value, image_url, is_visible');
  const map: Record<string, { content_value: string; image_url: string; is_visible: number }> = {};
  for (const r of data ?? []) {
    map[String(r.key)] = {
      content_value: String(r.content_value ?? ''),
      image_url: String(r.image_url ?? ''),
      is_visible: Number(r.is_visible ?? 1),
    };
  }
  return map;
}

async function getMenuItemsWithDetails() {
  const supabase = getSupabaseAdmin();
  const [catsRes, itemsRes, variantsRes, extrasRes] = await Promise.all([
    supabase.from('categories').select('*').eq('is_active', 1).order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_items').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_item_variants').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
    supabase.from('menu_item_extras').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
  ]);

  const catMap = new Map<number, { name: string; slug: string; sort_order: number }>();
  for (const c of catsRes.data ?? []) {
    catMap.set(Number(c.id), { name: String(c.name), slug: String(c.slug), sort_order: Number(c.sort_order ?? 0) });
  }

  const variantsByItem = new Map<number, Array<Record<string, unknown>>>();
  for (const v of variantsRes.data ?? []) {
    const id = Number(v.menu_item_id);
    const list = variantsByItem.get(id) ?? [];
    list.push(v);
    variantsByItem.set(id, list);
  }

  const extrasByItem = new Map<number, Array<Record<string, unknown>>>();
  for (const e of extrasRes.data ?? []) {
    const id = Number(e.menu_item_id);
    const list = extrasByItem.get(id) ?? [];
    list.push(e);
    extrasByItem.set(id, list);
  }

  return (itemsRes.data ?? [])
    .filter((item) => catMap.has(Number(item.category_id)))
    .sort((a, b) => {
      const ca = catMap.get(Number(a.category_id))!;
      const cb = catMap.get(Number(b.category_id))!;
      if (ca.sort_order !== cb.sort_order) return ca.sort_order - cb.sort_order;
      if ((a.sort_order ?? 0) !== (b.sort_order ?? 0)) return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      return Number(a.id) - Number(b.id);
    })
    .map((item) => {
      const cat = catMap.get(Number(item.category_id))!;
      return {
        ...item,
        category_name: cat.name,
        category_slug: cat.slug,
        variants: variantsByItem.get(Number(item.id)) ?? [],
        extras: extrasByItem.get(Number(item.id)) ?? [],
      };
    });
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

publicSupabaseRouter.get('/bootstrap', async (_req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const [settings, content, slidesRes, catsRes, menuItems, promosRes, zonesRes, reviewsRes, galleryRes] =
      await Promise.all([
        getSettingsMap(),
        getContentMap(),
        supabase.from('homepage_slides').select('*').eq('is_enabled', 1).order('slide_order', { ascending: true }),
        supabase.from('categories').select('*').eq('is_active', 1).order('sort_order', { ascending: true }).order('id', { ascending: true }),
        getMenuItemsWithDetails(),
        supabase.from('promotions').select('*').eq('is_active', 1).order('sort_order', { ascending: true }).order('id', { ascending: false }),
        supabase.from('delivery_zones').select('*').eq('is_active', 1).order('sort_order', { ascending: true }).order('id', { ascending: true }),
        supabase.from('reviews').select('*').eq('status', 'approved').order('is_featured', { ascending: false }).order('id', { ascending: false }),
        supabase.from('gallery_images').select('*').eq('is_active', 1).order('sort_order', { ascending: true }).order('id', { ascending: false }),
      ]);

    const queryErr =
      slidesRes.error ||
      catsRes.error ||
      promosRes.error ||
      zonesRes.error ||
      reviewsRes.error ||
      galleryRes.error;
    if (queryErr) {
      throw queryErr;
    }

    const promotions = (promosRes.data ?? []).filter((p) => isDateWithinRange(p.start_date, p.end_date));
    const reviews = dedupeApprovedReviews(reviewsRes.data ?? []);

    res.json({
      settings,
      content,
      slides: slidesRes.data ?? [],
      categories: catsRes.data ?? [],
      menuItems,
      promotions,
      deliveryZones: zonesRes.data ?? [],
      reviews,
      gallery: galleryRes.data ?? [],
    });
  } catch (err) {
    console.error('Supabase bootstrap error:', err);
    res.status(500).json({ error: 'Unable to load storefront data.' });
  }
});

publicSupabaseRouter.get('/reviews', async (_req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('reviews')
      .select('id, customer_name, rating, title, comment, image_url, status, is_featured, created_at')
      .eq('status', 'approved')
      .order('is_featured', { ascending: false })
      .order('id', { ascending: false });
    if (error) throw error;
    res.json({ reviews: dedupeApprovedReviews(data ?? []) });
  } catch (err) {
    console.error('Supabase get public reviews error:', err);
    res.status(500).json({ error: 'Unable to load customer reviews.' });
  }
});

publicSupabaseRouter.get('/menu/:slugOrId', async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const param = String(req.params.slugOrId ?? '').trim();
    const isNumeric = /^\d+$/.test(param);

    let itemQuery = supabase.from('menu_items').select('*');
    itemQuery = isNumeric ? itemQuery.or(`slug.eq.${param},id.eq.${Number(param)}`) : itemQuery.eq('slug', param);
    const { data: item } = await itemQuery.maybeSingle();

    if (!item) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }

    const { data: category } = await supabase
      .from('categories')
      .select('name, slug, is_active')
      .eq('id', item.category_id)
      .maybeSingle();

    if (!category || category.is_active !== 1) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }

    const [variantsRes, extrasRes] = await Promise.all([
      supabase.from('menu_item_variants').select('*').eq('menu_item_id', item.id).order('sort_order', { ascending: true }).order('id', { ascending: true }),
      supabase.from('menu_item_extras').select('*').eq('menu_item_id', item.id).order('sort_order', { ascending: true }).order('id', { ascending: true }),
    ]);

    res.json({
      ...item,
      category_name: category.name,
      category_slug: category.slug,
      variants: variantsRes.data ?? [],
      extras: extrasRes.data ?? [],
    });
  } catch (err) {
    console.error('Supabase menu detail error:', err);
    res.status(500).json({ error: 'Unable to fetch food item.' });
  }
});

publicSupabaseRouter.post('/discount/validate', async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal ?? 0);
    if (!code) {
      res.status(400).json({ error: 'Please enter a discount code.' });
      return;
    }

    const { data: promo } = await supabase
      .from('discount_codes')
      .select('*')
      .ilike('code', code)
      .eq('is_active', 1)
      .maybeSingle();

    if (!promo || !isDateWithinRange(promo.start_date, promo.expires_at)) {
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
    console.error('Supabase discount validate error:', err);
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

publicSupabaseRouter.post('/orders', async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const body = req.body ?? {};
    const customerName = String(body.customerName ?? '').trim();
    const customerPhone = String(body.customerPhone ?? '').trim();
    const customerEmail = String(body.customerEmail ?? '').trim() || null;
    const fulfillmentType =
      body.fulfillmentType === 'delivery' ? 'delivery' : body.fulfillmentType === 'pickup' ? 'pickup' : null;
    const deliveryZoneId = body.deliveryZoneId ? Number(body.deliveryZoneId) : null;
    const deliveryAddress = String(body.deliveryAddress ?? '').trim() || null;
    const directions = String(body.directions ?? '').trim() || null;
    const orderNotes = String(body.orderNotes ?? '').trim() || null;
    const paymentMethod =
      body.paymentMethod === 'bank_transfer' ? 'bank_transfer' : body.paymentMethod === 'whatsapp' ? 'whatsapp' : null;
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

    const settings = await getSettingsMap();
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
      const { data: dbItem } = await supabase
        .from('menu_items')
        .select('*')
        .eq('id', Number(incoming.menuItemId))
        .maybeSingle();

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
        const { data: dbVariant } = await supabase
          .from('menu_item_variants')
          .select('*')
          .eq('id', Number(incoming.variantId))
          .eq('menu_item_id', dbItem.id)
          .maybeSingle();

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
        const { data: dbExtras } = await supabase
          .from('menu_item_extras')
          .select('*')
          .eq('menu_item_id', dbItem.id)
          .eq('is_available', 1)
          .in('id', incoming.extraIds.map(Number));

        for (const dbExtra of dbExtras ?? []) {
          selectedExtras.push({ id: dbExtra.id, name: dbExtra.name, price: dbExtra.price });
          extrasTotal += Number(dbExtra.price);
        }
      }

      const swallowChoice = dbItem.requires_swallow ? String(incoming.swallowChoice ?? '').trim() || null : null;
      if (dbItem.requires_swallow && !swallowChoice) {
        res.status(400).json({ error: `Please select a swallow option for ${dbItem.name}.` });
        return;
      }

      const unitPrice = Number(basePrice) + extrasTotal;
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

    let deliveryFee = 0;
    let deliveryZoneName: string | null = null;
    if (fulfillmentType === 'delivery' && deliveryZoneId) {
      const { data: zone } = await supabase
        .from('delivery_zones')
        .select('*')
        .eq('id', deliveryZoneId)
        .eq('is_active', 1)
        .maybeSingle();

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

    let appliedDiscountCode: string | null = null;
    let discountAmount = 0;
    if (discountCodeInput) {
      const { data: promo } = await supabase
        .from('discount_codes')
        .select('*')
        .ilike('code', discountCodeInput)
        .eq('is_active', 1)
        .maybeSingle();

      if (promo && isDateWithinRange(promo.start_date, promo.expires_at) && subtotal >= promo.min_order_amount) {
        appliedDiscountCode = promo.code;
        discountAmount =
          promo.discount_type === 'percentage'
            ? Math.min(subtotal, Math.round((subtotal * promo.discount_value) / 100))
            : Math.min(subtotal, promo.discount_value);
        await supabase
          .from('discount_codes')
          .update({ usage_count: Number(promo.usage_count ?? 0) + 1 })
          .eq('id', promo.id);
      }
    }

    const totalAmount = Math.max(0, subtotal + deliveryFee - discountAmount);
    const orderRef = `BN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const normalizedPhone = normalizePhoneComparable(customerPhone);
    const { data: existingCustomer } = await supabase
      .from('customers')
      .select('id, email, total_orders')
      .eq('phone', normalizedPhone)
      .maybeSingle();

    let customerId: number;
    if (existingCustomer) {
      customerId = existingCustomer.id;
      await supabase
        .from('customers')
        .update({
          full_name: customerName,
          email: customerEmail ?? existingCustomer.email,
          total_orders: Number(existingCustomer.total_orders ?? 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', customerId);
    } else {
      const { data: newCust, error: custErr } = await supabase
        .from('customers')
        .insert({
          full_name: customerName,
          phone: normalizedPhone,
          email: customerEmail,
          total_orders: 1,
          total_spent: 0,
        })
        .select('id')
        .single();
      if (custErr || !newCust) throw custErr || new Error('Failed creating customer');
      customerId = newCust.id;
    }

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
      paymentMethod === 'whatsapp'
        ? 'Please provide the necessary payment instructions.'
        : 'I have placed this order via Bank Transfer.',
    ]
      .filter((line) => line !== null)
      .join('\n');

    const whatsappUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`;
    const initialStatus = 'Awaiting Payment';

    const { data: orderRow, error: orderErr } = await supabase
      .from('orders')
      .insert({
        order_ref: orderRef,
        customer_id: customerId,
        customer_name: customerName,
        customer_phone: normalizedPhone,
        customer_email: customerEmail,
        fulfillment_type: fulfillmentType,
        delivery_zone_id: deliveryZoneId,
        delivery_zone_name: deliveryZoneName,
        delivery_address: deliveryAddress,
        directions,
        order_notes: orderNotes,
        payment_method: paymentMethod,
        payment_status: 'awaiting_payment',
        order_status: initialStatus,
        subtotal,
        delivery_fee: deliveryFee,
        discount_code: appliedDiscountCode,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        whatsapp_url: whatsappUrl,
      })
      .select('id')
      .single();

    if (orderErr || !orderRow) throw orderErr || new Error('Order insert failed');
    const orderId = orderRow.id;

    await supabase.from('order_items').insert(
      validatedItems.map((item) => ({
        order_id: orderId,
        menu_item_id: item.menuItemId,
        item_name: item.itemName,
        variant_name: item.variantName,
        swallow_choice: item.swallowChoice,
        extras_json: JSON.stringify(item.extras),
        unit_price: item.unitPrice,
        quantity: item.quantity,
        line_total: item.lineTotal,
      }))
    );

    await supabase.from('payments').insert({
      order_id: orderId,
      payment_method: paymentMethod,
      amount: totalAmount,
      bank_name: paymentMethod === 'bank_transfer' ? settings.bank_name || null : null,
      account_name: paymentMethod === 'bank_transfer' ? settings.bank_account_name || null : null,
      account_number: paymentMethod === 'bank_transfer' ? settings.bank_account_number || null : null,
      status: 'pending',
    });

    await supabase.from('order_status_history').insert([
      {
        order_id: orderId,
        status: 'Order Received',
        note: 'Order submitted by customer.',
        changed_by: customerName,
      },
      {
        order_id: orderId,
        status: 'Awaiting Payment',
        note: `Payment method selected: ${paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'WhatsApp Ordering'}.`,
        changed_by: 'System',
      },
    ]);

    await createSupabaseAdminNotification(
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
    console.error('Supabase create order error:', err);
    res.status(500).json({ error: 'Unable to submit order. Please try again.' });
  }
});

publicSupabaseRouter.post('/orders/:orderRef/receipt', (req, res) => {
  receiptUpload.single('receipt')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Invalid receipt upload.' });
      return;
    }

    try {
      const supabase = getSupabaseAdmin();
      await ensureSupabaseBuckets();

      const orderRef = String(req.params.orderRef ?? '').trim().toUpperCase();
      const phoneInput = normalizePhoneComparable(String(req.body?.phone ?? '').trim());

      if (!req.file) {
        res.status(400).json({ error: 'Please select a payment receipt image or PDF to upload.' });
        return;
      }

      const { data: order } = await supabase
        .from('orders')
        .select('*')
        .ilike('order_ref', orderRef)
        .maybeSingle();

      if (!order || normalizePhoneComparable(String(order.customer_phone)) !== phoneInput) {
        res.status(404).json({ error: 'Matching order not found. Please verify your order reference and phone number.' });
        return;
      }

      if (order.payment_status === 'verified') {
        res.status(400).json({ error: 'Payment for this order has already been verified.' });
        return;
      }

      const { data: existingPayment } = await supabase
        .from('payments')
        .select('receipt_path')
        .eq('order_id', order.id)
        .maybeSingle();

      if (existingPayment?.receipt_path) {
        await supabase.storage.from(SUPABASE_RECEIPTS_BUCKET).remove([existingPayment.receipt_path]);
      }

      const ext = path.extname(req.file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext) ? ext : '.jpg';
      const fileName = `receipt-${crypto.randomUUID()}${safeExt}`;

      const { error: storageErr } = await supabase.storage
        .from(SUPABASE_RECEIPTS_BUCKET)
        .upload(fileName, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (storageErr) throw storageErr;

      await supabase
        .from('payments')
        .update({
          receipt_path: fileName,
          receipt_mime: req.file.mimetype,
          status: 'pending_verification',
          updated_at: new Date().toISOString(),
        })
        .eq('order_id', order.id);

      await supabase
        .from('orders')
        .update({
          payment_status: 'pending_verification',
          order_status: 'Payment Under Verification',
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);

      await supabase.from('order_status_history').insert({
        order_id: order.id,
        status: 'Payment Under Verification',
        note: 'Customer uploaded bank transfer payment receipt for manual verification.',
        changed_by: order.customer_name,
      });

      await createSupabaseAdminNotification(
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
      console.error('Supabase receipt upload error:', err);
      res.status(500).json({ error: 'Unable to save payment receipt.' });
    }
  });
});

publicSupabaseRouter.get('/orders/track', async (req, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const orderRef = String(req.query.orderRef ?? '').trim().toUpperCase();
    const phone = normalizePhoneComparable(String(req.query.phone ?? '').trim());

    if (!orderRef || !phone) {
      res.status(400).json({ error: 'Both Order Reference and Phone Number are required.' });
      return;
    }

    const { data: order } = await supabase
      .from('orders')
      .select('*')
      .ilike('order_ref', orderRef)
      .maybeSingle();

    if (!order || normalizePhoneComparable(String(order.customer_phone)) !== phone) {
      res.status(404).json({ error: 'No order found matching that Order Reference and Phone Number.' });
      return;
    }

    const [itemsRes, historyRes, paymentRes] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', order.id),
      supabase.from('order_status_history').select('status, note, created_at').eq('order_id', order.id).order('id', { ascending: true }),
      supabase.from('payments').select('payment_method, status, bank_name, account_name, account_number, admin_note, receipt_path').eq('order_id', order.id).maybeSingle(),
    ]);

    const payment = paymentRes.data;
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
      items: itemsRes.data ?? [],
      history: historyRes.data ?? [],
    });
  } catch (err) {
    console.error('Supabase track order error:', err);
    res.status(500).json({ error: 'Unable to track order.' });
  }
});

publicSupabaseRouter.post('/reviews', (req, res) => {
  reviewImageUpload.single('image')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Invalid image upload.' });
      return;
    }
    try {
      if (req.body?.website) {
        res.status(400).json({ error: 'Submission rejected.' });
        return;
      }

      const customerName = String(req.body?.customerName ?? '').trim();
      const rating = Math.floor(Number(req.body?.rating ?? 0));
      const title = String(req.body?.title ?? '').trim() || null;
      const comment = String(req.body?.comment ?? '').trim();

      if (!customerName || customerName.length < 2) {
        res.status(400).json({ error: 'Please enter your name.' });
        return;
      }
      if (rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Please choose a star rating from 1 to 5.' });
        return;
      }
      if (!comment || comment.length < 8) {
        res.status(400).json({ error: 'Please write a short review (at least 8 characters).' });
        return;
      }

      const supabase = getSupabaseAdmin();

      const { data: recentMatches, error: dupCheckErr } = await supabase
        .from('reviews')
        .select('id, customer_name, rating, comment')
        .ilike('customer_name', customerName)
        .eq('rating', rating)
        .limit(20);
      if (dupCheckErr) throw dupCheckErr;

      const normalizedComment = comment.toLowerCase();
      const isDuplicate = (recentMatches ?? []).some(
        (existing) =>
          String(existing.customer_name ?? '').trim().toLowerCase() === customerName.toLowerCase() &&
          String(existing.comment ?? '').trim().toLowerCase() === normalizedComment
      );
      if (isDuplicate) {
        res.status(409).json({ error: 'You have already submitted this review.' });
        return;
      }

      let imageUrl: string | null = null;

      if (req.file) {
        await ensureSupabaseBuckets();
        const ext = path.extname(req.file.originalname).toLowerCase() || '.jpg';
        const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
        const fileName = `review-${crypto.randomUUID()}${safeExt}`;

        const { error: uploadResErr } = await supabase.storage
          .from(SUPABASE_PUBLIC_MEDIA_BUCKET)
          .upload(fileName, req.file.buffer, {
            contentType: req.file.mimetype,
            upsert: false,
          });
        if (uploadResErr) throw uploadResErr;

        imageUrl = supabase.storage.from(SUPABASE_PUBLIC_MEDIA_BUCKET).getPublicUrl(fileName).data.publicUrl;
      }

      const { data: createdReview, error: insertErr } = await supabase
        .from('reviews')
        .insert({
          customer_name: customerName,
          rating,
          title,
          comment,
          image_url: imageUrl,
          status: 'pending',
          is_featured: 0,
        })
        .select('id, status')
        .single();

      if (insertErr || !createdReview) {
        throw insertErr || new Error('Failed to save review');
      }

      await createSupabaseAdminNotification(
        'new_review',
        'New Customer Review Pending Approval',
        `${customerName} submitted a ${rating}-star review.`,
        '/admin/reviews'
      );

      res.status(201).json({
        message: 'Thank you for sharing your experience with BIG NAME Restaurant. Your review has been submitted for approval.',
        review: createdReview,
      });
    } catch (err) {
      console.error('Supabase review submit error:', err);
      res.status(500).json({ error: 'Unable to submit review.' });
    }
  });
});

publicSupabaseRouter.post('/contact', async (req, res) => {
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

    const supabase = getSupabaseAdmin();
    await supabase.from('contact_messages').insert({
      name,
      email,
      phone,
      subject,
      message,
    });

    await createSupabaseAdminNotification(
      'contact_message',
      `New Contact Message: ${subject}`,
      `From ${name} (${email})`,
      '/admin/messages'
    );

    res.status(201).json({ message: 'Your message has been sent. Our team will respond shortly.' });
  } catch (err) {
    console.error('Supabase contact submit error:', err);
    res.status(500).json({ error: 'Unable to send contact message.' });
  }
});

publicSupabaseRouter.post('/events', async (req, res) => {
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

    const supabase = getSupabaseAdmin();
    await supabase.from('event_enquiries').insert({
      customer_name: customerName,
      phone,
      email,
      event_type: eventType,
      preferred_date: preferredDate,
      guest_count: guestCount,
      requirements,
      status: 'pending',
    });

    await createSupabaseAdminNotification(
      'event_enquiry',
      `New Event Enquiry: ${eventType}`,
      `${customerName} requested ${preferredDate} for ${guestCount} guests.`,
      '/admin/events'
    );

    res.status(201).json({
      message: 'Your event enquiry has been received and is pending review by BIG NAME Event Centre management.',
    });
  } catch (err) {
    console.error('Supabase event enquiry error:', err);
    res.status(500).json({ error: 'Unable to submit event enquiry.' });
  }
});
