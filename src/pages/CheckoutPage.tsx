import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Landmark,
  MessageCircle,
  Upload,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatNaira, useStorefront } from '../context/StorefrontContext';

interface CreatedOrder {
  id: number;
  order_ref: string;
  customer_name: string;
  customer_phone: string;
  fulfillment_type: 'delivery' | 'pickup';
  payment_method: 'bank_transfer' | 'whatsapp';
  payment_status: string;
  order_status: string;
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  total_amount: number;
  whatsapp_url: string;
  bank_details: {
    bank_name: string;
    account_name: string;
    account_number: string;
  } | null;
}

export function CheckoutPage() {
  const { items, subtotal, clearCart } = useCart();
  const { data, getSetting } = useStorefront();
  const [searchParams] = useSearchParams();

  const deliveryEnabled = getSetting('delivery_enabled', 'true') === 'true';
  const pickupEnabled = getSetting('pickup_enabled', 'true') === 'true';
  const bankConfigured = Boolean(getSetting('bank_name') && getSetting('bank_account_number'));
  const deliveryZones = data?.deliveryZones ?? [];

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>(
    deliveryEnabled ? 'delivery' : 'pickup'
  );
  const [deliveryZoneId, setDeliveryZoneId] = useState<string>(
    deliveryZones[0] ? String(deliveryZones[0].id) : ''
  );
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [directions, setDirections] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'whatsapp'>(
    bankConfigured ? 'bank_transfer' : 'whatsapp'
  );

  const [discountCode, setDiscountCode] = useState(searchParams.get('code') || '');
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; discount_amount: number } | null>(null);
  const [discountMsg, setDiscountMsg] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);

  const [copiedAcct, setCopiedAcct] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptStatus, setReceiptStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const selectedZone = useMemo(
    () => deliveryZones.find((z) => String(z.id) === deliveryZoneId) ?? null,
    [deliveryZones, deliveryZoneId]
  );

  const deliveryFee = fulfillmentType === 'delivery' && selectedZone?.fee != null ? selectedZone.fee : 0;
  const discountAmount = appliedDiscount?.discount_amount ?? 0;
  const finalTotal = Math.max(0, subtotal + deliveryFee - discountAmount);

  const handleApplyDiscount = async () => {
    setDiscountMsg(null);
    if (!discountCode.trim()) return;
    try {
      const res = await fetch('/api/discount/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: discountCode.trim(), subtotal }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAppliedDiscount(null);
        setDiscountMsg(json.error || 'Invalid code');
        return;
      }
      setAppliedDiscount({ code: json.code, discount_amount: json.discount_amount });
      setDiscountMsg(`Applied ${json.code}: -${formatNaira(json.discount_amount)}`);
    } catch {
      setDiscountMsg('Unable to check discount code.');
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          fulfillmentType,
          deliveryZoneId: fulfillmentType === 'delivery' && deliveryZoneId ? Number(deliveryZoneId) : null,
          deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress : null,
          directions,
          orderNotes,
          paymentMethod,
          discountCode: appliedDiscount?.code || discountCode.trim() || null,
          items: items.map((it) => ({
            menuItemId: it.menuItemId,
            variantId: it.variantId,
            extraIds: it.extras.map((ex) => ex.id),
            swallowChoice: it.swallowChoice,
            quantity: it.quantity,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error || 'Could not place order.');
        return;
      }
      setCreatedOrder(json.order as CreatedOrder);
      clearCart();
    } catch {
      setSubmitError('Network error submitting order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyAccountNumber = async (acct: string) => {
    try {
      await navigator.clipboard.writeText(acct);
      setCopiedAcct(true);
      window.setTimeout(() => setCopiedAcct(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleReceiptUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdOrder || !receiptFile) return;
    setUploadingReceipt(true);
    setReceiptStatus(null);

    try {
      const formData = new FormData();
      formData.append('receipt', receiptFile);
      formData.append('phone', createdOrder.customer_phone);

      const res = await fetch(`/api/orders/${encodeURIComponent(createdOrder.order_ref)}/receipt`, {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setReceiptStatus({ type: 'error', text: json.error || 'Failed to upload receipt.' });
        return;
      }
      setReceiptStatus({ type: 'success', text: json.message });
      setCreatedOrder((prev) =>
        prev ? { ...prev, payment_status: json.payment_status, order_status: json.order_status } : null
      );
    } catch {
      setReceiptStatus({ type: 'error', text: 'Network error uploading receipt.' });
    } finally {
      setUploadingReceipt(false);
    }
  };

  if (createdOrder) {
    return (
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="p-6 sm:p-8 rounded-2xl bg-[#111111] border border-[#FFD700]/40 space-y-6">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="w-8 h-8 text-[#FFD700] shrink-0 mt-1" />
            <div>
              <p className="text-xs uppercase tracking-wider text-[#FFD700] font-semibold">Order Created</p>
              <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
                Reference: <span className="font-sans text-[#FFD700]">{createdOrder.order_ref}</span>
              </h1>
              <p className="text-sm text-neutral-300 mt-2">
                Thank you, {createdOrder.customer_name}. Save your order reference and phone number to track your order status anytime.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#080808] border border-white/10 text-sm">
            <div>
              <div className="text-xs text-neutral-400">Order Status</div>
              <div className="font-semibold text-white mt-0.5">{createdOrder.order_status}</div>
            </div>
            <div>
              <div className="text-xs text-neutral-400">Fulfillment</div>
              <div className="font-semibold text-white capitalize mt-0.5">{createdOrder.fulfillment_type}</div>
            </div>
            <div>
              <div className="text-xs text-neutral-400">Total Amount</div>
              <div className="font-bold text-[#FFD700] font-sans tabular-nums mt-0.5">
                {formatNaira(createdOrder.total_amount)}
              </div>
            </div>
          </div>

          {createdOrder.payment_method === 'bank_transfer' && createdOrder.bank_details && (
            <div className="p-5 sm:p-6 rounded-xl bg-[#0b0b0b] border border-white/15 space-y-5">
              <div className="flex items-center gap-2.5">
                <Landmark className="w-5 h-5 text-[#FFD700]" />
                <h2 className="text-lg font-bold text-white">Bank Transfer Payment Instructions</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-neutral-400">Bank Name</div>
                  <div className="font-semibold text-white">{createdOrder.bank_details.bank_name}</div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Account Name</div>
                  <div className="font-semibold text-white">{createdOrder.bank_details.account_name}</div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Account Number</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-lg font-bold font-sans text-[#FFD700] tabular-nums">
                      {createdOrder.bank_details.account_number}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyAccountNumber(createdOrder.bank_details!.account_number)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 text-xs text-white hover:bg-[#FFD700] hover:text-[#080808] transition-colors cursor-pointer"
                    >
                      {copiedAcct ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedAcct ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Exact Amount to Transfer</div>
                  <div className="text-lg font-bold font-sans text-white tabular-nums">
                    {formatNaira(createdOrder.total_amount)}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10">
                <h3 className="text-sm font-semibold text-white mb-2">Upload Payment Receipt</h3>
                <p className="text-xs text-neutral-400 mb-4">
                  After transferring, upload your bank receipt screenshot or PDF (max 5MB). Our team will manually verify your payment before confirming preparation.
                </p>

                {receiptStatus?.type === 'success' ? (
                  <div className="p-4 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-sm text-emerald-200">
                    {receiptStatus.text}
                  </div>
                ) : (
                  <form onSubmit={handleReceiptUpload} className="space-y-3">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                      required
                      className="block w-full text-sm text-neutral-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#FFD700] file:text-[#080808] file:font-semibold hover:file:bg-[#E6B800]"
                    />
                    {receiptStatus?.type === 'error' && (
                      <p className="text-xs text-red-400">{receiptStatus.text}</p>
                    )}
                    <button
                      type="submit"
                      disabled={uploadingReceipt || !receiptFile}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      {uploadingReceipt ? 'Uploading Receipt...' : 'Submit Payment Receipt'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {createdOrder.payment_method === 'whatsapp' && (
            <div className="p-5 sm:p-6 rounded-xl bg-[#0b0b0b] border border-[#25D366]/40 space-y-4">
              <div className="flex items-center gap-2.5">
                <MessageCircle className="w-5 h-5 text-[#25D366]" />
                <h2 className="text-lg font-bold text-white">Complete Your Order on WhatsApp</h2>
              </div>
              <p className="text-sm text-neutral-300 leading-relaxed">
                Click the button below to open our official WhatsApp chat with your pre-filled order details and reference number <strong className="text-white">{createdOrder.order_ref}</strong>. Our team will confirm payment and preparation with you directly.
              </p>
              <a
                href={createdOrder.whatsapp_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#25D366] text-[#080808] font-bold text-sm hover:opacity-95 transition-opacity"
              >
                <MessageCircle className="w-5 h-5 fill-current" />
                Open WhatsApp to Send Order
              </a>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10 text-sm">
            <Link
              to={`/track-order?ref=${encodeURIComponent(createdOrder.order_ref)}&phone=${encodeURIComponent(createdOrder.customer_phone)}`}
              className="text-[#FFD700] font-semibold hover:underline"
            >
              Track This Order →
            </Link>
            <Link to="/menu" className="text-neutral-400 hover:text-white">
              Return to Menu
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-3xl font-bold text-white">Checkout</h1>
        <p className="text-neutral-400">Your cart is empty. Add items from the menu before checking out.</p>
        <Link
          to="/menu"
          className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm"
        >
          Browse Menu
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="border-b border-white/10 pb-6 mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">Checkout</h1>
        <p className="text-sm text-neutral-400 mt-1">
          Complete your delivery or pickup details and choose Bank Transfer or WhatsApp Ordering.
        </p>
      </div>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Customer & Delivery Form */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
            <h2 className="text-lg font-bold text-white">1. Customer Information</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Full Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Chinedu Okafor"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Phone Number *</label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="08012345678"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Email Address (Optional — for order updates)</label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
          </div>

          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
            <h2 className="text-lg font-bold text-white">2. Delivery or Pickup</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!deliveryEnabled}
                onClick={() => setFulfillmentType('delivery')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  fulfillmentType === 'delivery'
                    ? 'bg-[#FFD700]/15 border-[#FFD700] text-white'
                    : 'bg-[#080808] border-white/15 text-neutral-300'
                } ${!deliveryEnabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <div className="font-semibold text-sm">Home / Office Delivery</div>
                <div className="text-xs text-neutral-400 mt-1">
                  {deliveryEnabled ? 'Delivered to your location in Agbani & environs' : 'Currently unavailable'}
                </div>
              </button>

              <button
                type="button"
                disabled={!pickupEnabled}
                onClick={() => setFulfillmentType('pickup')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  fulfillmentType === 'pickup'
                    ? 'bg-[#FFD700]/15 border-[#FFD700] text-white'
                    : 'bg-[#080808] border-white/15 text-neutral-300'
                } ${!pickupEnabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <div className="font-semibold text-sm">Restaurant Pickup</div>
                <div className="text-xs text-neutral-400 mt-1">
                  Pick up at ESUT Back Gate, Amuri Road, Agbani
                </div>
              </button>
            </div>

            {fulfillmentType === 'delivery' && (
              <div className="space-y-4 pt-2">
                {deliveryZones.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-300">Delivery Zone</label>
                    <select
                      value={deliveryZoneId}
                      onChange={(e) => setDeliveryZoneId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                    >
                      {deliveryZones.map((zone) => (
                        <option key={zone.id} value={zone.id}>
                          {zone.name} — {zone.fee != null ? formatNaira(zone.fee) : 'Fee confirmed by restaurant'}
                          {zone.estimated_time ? ` (${zone.estimated_time})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-300">Delivery Address *</label>
                  <input
                    type="text"
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Street, hostel, lodge, or office address"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-300">Additional Directions (Optional)</label>
                  <input
                    type="text"
                    value={directions}
                    onChange={(e) => setDirections(e.target.value)}
                    placeholder="Nearest junction or landmark"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-medium text-neutral-300">Order Notes (Optional)</label>
              <textarea
                rows={2}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Spice preference, packaging note, etc."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </div>
          </div>

          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
            <h2 className="text-lg font-bold text-white">3. Preferred Payment Method</h2>

            <div className="space-y-3">
              <label
                className={`block p-4 rounded-xl border cursor-pointer transition-colors ${
                  paymentMethod === 'bank_transfer'
                    ? 'bg-[#FFD700]/15 border-[#FFD700]'
                    : 'bg-[#080808] border-white/15'
                } ${!bankConfigured ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'bank_transfer'}
                    disabled={!bankConfigured}
                    onChange={() => setPaymentMethod('bank_transfer')}
                    className="mt-1 accent-[#FFD700]"
                  />
                  <div className="flex-1">
                    <div className="font-semibold text-sm text-white">Option A: Bank Transfer &amp; Receipt Upload</div>
                    <p className="text-xs text-neutral-400 mt-1">
                      {bankConfigured
                        ? 'Transfer directly to BIG NAME Restaurant’s bank account and upload your transfer receipt for manual verification.'
                        : 'Bank transfer is currently unavailable. Please choose WhatsApp ordering below.'}
                    </p>
                    {bankConfigured && (
                      <div className="mt-2.5 p-3 rounded-lg bg-[#111111] border border-white/10 text-xs space-y-1">
                        <div>
                          <span className="text-neutral-400">Bank Name: </span>
                          <span className="font-semibold text-white">{getSetting('bank_name')}</span>
                        </div>
                        <div>
                          <span className="text-neutral-400">Account Name: </span>
                          <span className="font-semibold text-white">{getSetting('bank_account_name')}</span>
                        </div>
                        <div>
                          <span className="text-neutral-400">Account Number: </span>
                          <span className="font-bold font-sans text-[#FFD700] tabular-nums">
                            {getSetting('bank_account_number')}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </label>

              <label
                className={`block p-4 rounded-xl border cursor-pointer transition-colors ${
                  paymentMethod === 'whatsapp'
                    ? 'bg-[#FFD700]/15 border-[#FFD700]'
                    : 'bg-[#080808] border-white/15'
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'whatsapp'}
                    onChange={() => setPaymentMethod('whatsapp')}
                    className="mt-1 accent-[#FFD700]"
                  />
                  <div>
                    <div className="font-semibold text-sm text-white">Option B: WhatsApp Ordering &amp; Payment Assistance</div>
                    <p className="text-xs text-neutral-400 mt-1">
                      Generates your order reference and opens our WhatsApp chat with your complete order summary ready to send.
                    </p>
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Order Summary */}
        <aside className="lg:col-span-5 p-6 rounded-xl bg-[#111111] border border-white/10 space-y-5 lg:sticky lg:top-28">
          <h2 className="text-xl font-bold text-white">Order Summary</h2>

          <div className="divide-y divide-white/10 max-h-72 overflow-y-auto pr-1">
            {items.map((it) => {
              const unit = it.basePrice + it.extras.reduce((s, ex) => s + ex.price, 0);
              return (
                <div key={it.cartKey} className="py-3 flex justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-white">
                      {it.quantity}× {it.name}
                    </div>
                    <div className="text-xs text-neutral-400">
                      {[it.variantName, it.swallowChoice, it.extras.map((e) => e.name).join(', ')]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="font-sans tabular-nums text-neutral-200 shrink-0">
                    {formatNaira(unit * it.quantity)}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 pt-2 border-t border-white/10">
            <input
              type="text"
              value={discountCode}
              onChange={(e) => setDiscountCode(e.target.value)}
              placeholder="Promo code"
              className="flex-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-xs text-white uppercase"
            />
            <button
              type="button"
              onClick={handleApplyDiscount}
              className="px-4 py-2 rounded-lg border border-[#FFD700]/50 text-[#FFD700] text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
            >
              Apply
            </button>
          </div>
          {discountMsg && <p className="text-xs text-[#FFD700]">{discountMsg}</p>}

          <div className="space-y-2 pt-3 border-t border-white/10 text-sm">
            <div className="flex justify-between text-neutral-300">
              <span>Subtotal</span>
              <span className="font-sans tabular-nums">{formatNaira(subtotal)}</span>
            </div>
            <div className="flex justify-between text-neutral-300">
              <span>Delivery Fee</span>
              <span className="font-sans tabular-nums">
                {fulfillmentType === 'pickup'
                  ? '₦0 (Pickup)'
                  : selectedZone?.fee != null
                  ? formatNaira(deliveryFee)
                  : 'Confirmed by restaurant'}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-400">
                <span>Discount</span>
                <span className="font-sans tabular-nums">-{formatNaira(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-white pt-3 border-t border-white/10">
              <span>Total</span>
              <span className="text-[#FFD700] font-sans tabular-nums">{formatNaira(finalTotal)}</span>
            </div>
          </div>

          {submitError && (
            <div className="p-3.5 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-6 rounded-lg bg-[#FFD700] text-[#080808] font-bold text-sm sm:text-base hover:bg-[#E6B800] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Placing Order...' : 'Confirm & Place Order'}
          </button>
        </aside>
      </form>
    </div>
  );
}
