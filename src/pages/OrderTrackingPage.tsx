import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, PackageSearch, Upload } from 'lucide-react';
import { formatNaira } from '../context/StorefrontContext';

interface TrackedOrder {
  order_ref: string;
  customer_name: string;
  fulfillment_type: 'delivery' | 'pickup';
  delivery_zone_name: string | null;
  delivery_address: string | null;
  payment_method: 'bank_transfer' | 'whatsapp';
  payment_status: string;
  order_status: string;
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  total_amount: number;
  whatsapp_url: string;
  created_at: string;
  has_receipt: boolean;
  payment_rejection_note: string | null;
}

const STEPS_FLOW = [
  'Order Received',
  'Awaiting Payment',
  'Payment Under Verification',
  'Payment Confirmed',
  'Preparing Order',
  'Ready for Pickup',
  'Out for Delivery',
  'Delivered',
];

export function OrderTrackingPage() {
  const [searchParams] = useSearchParams();
  const [orderRef, setOrderRef] = useState(searchParams.get('ref') || '');
  const [phone, setPhone] = useState(searchParams.get('phone') || '');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    order: TrackedOrder;
    items: Array<{
      id: number;
      item_name: string;
      variant_name: string | null;
      swallow_choice: string | null;
      quantity: number;
      line_total: number;
    }>;
    history: Array<{ status: string; note: string | null; created_at: string }>;
  } | null>(null);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  const performLookup = async (refVal: string, phoneVal: string) => {
    if (!refVal.trim() || !phoneVal.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/orders/track?orderRef=${encodeURIComponent(refVal.trim())}&phone=${encodeURIComponent(phoneVal.trim())}`
      );
      const json = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(json.error || 'Order not found.');
        return;
      }
      setResult(json);
    } catch {
      setError('Unable to reach order tracking service.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const r = searchParams.get('ref');
    const p = searchParams.get('phone');
    if (r && p) {
      void performLookup(r, p);
    }
  }, [searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(orderRef, phone);
  };

  const handleReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !receiptFile) return;
    setUploadMsg(null);
    const fd = new FormData();
    fd.append('receipt', receiptFile);
    fd.append('phone', phone);
    const res = await fetch(`/api/orders/${encodeURIComponent(result.order.order_ref)}/receipt`, {
      method: 'POST',
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      setUploadMsg(json.error || 'Upload failed.');
      return;
    }
    setUploadMsg(json.message);
    void performLookup(result.order.order_ref, phone);
  };

  const currentIdx = result ? STEPS_FLOW.indexOf(result.order.order_status) : -1;

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <header className="space-y-2 border-b border-white/10 pb-6">
        <p className="text-xs uppercase tracking-wider font-semibold text-[#FFD700]">Live Order Status</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-white">Track Your Order</h1>
        <p className="text-sm text-neutral-400">
          Enter both your Order Reference and the Phone Number used at checkout to check your order progress.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-xl bg-[#111111] border border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end"
      >
        <div className="sm:col-span-5 space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">Order Reference</label>
          <input
            type="text"
            required
            value={orderRef}
            onChange={(e) => setOrderRef(e.target.value)}
            placeholder="e.g. BN-A1B2C3"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white uppercase font-sans focus:outline-none focus:border-[#FFD700]"
          />
        </div>
        <div className="sm:col-span-4 space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">Phone Number</label>
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="08012345678"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FFD700]"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#FFD700] text-[#080808] font-semibold text-sm hover:bg-[#E6B800] cursor-pointer"
          >
            <PackageSearch className="w-4 h-4" />
            {loading ? 'Checking...' : 'Track Order'}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-sm text-red-200">{error}</div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-xs text-neutral-400">Order Reference</div>
                <div className="text-2xl font-bold font-sans text-[#FFD700]">{result.order.order_ref}</div>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-xs text-neutral-400">Current Status</div>
                <div className="text-lg font-bold text-white">{result.order.order_status}</div>
              </div>
            </div>

            {result.order.order_status === 'Cancelled' ? (
              <div className="p-4 rounded-lg bg-red-500/15 border border-red-500/40 text-sm text-red-200">
                This order has been cancelled. Please contact the restaurant if you have questions.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {STEPS_FLOW.filter((s) =>
                  result.order.fulfillment_type === 'pickup' ? s !== 'Out for Delivery' : s !== 'Ready for Pickup'
                ).map((step) => {
                  const idx = STEPS_FLOW.indexOf(step);
                  const reached = currentIdx >= idx;
                  return (
                    <div
                      key={step}
                      className={`p-3 rounded-lg border text-xs ${
                        reached
                          ? 'bg-[#FFD700]/15 border-[#FFD700]/60 text-white'
                          : 'bg-[#080808] border-white/10 text-neutral-500'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {reached ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#FFD700] shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{step}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {result.order.payment_rejection_note && (
              <div className="p-4 rounded-lg bg-amber-500/15 border border-amber-400/40 text-sm text-amber-200">
                <strong>Payment Notice:</strong> {result.order.payment_rejection_note}
              </div>
            )}

            {result.order.payment_method === 'bank_transfer' &&
              (result.order.payment_status === 'awaiting_payment' ||
                result.order.payment_status === 'rejected') && (
                <form onSubmit={handleReceiptSubmit} className="p-4 rounded-lg bg-[#080808] border border-white/10 space-y-3">
                  <div className="text-sm font-semibold text-white">Upload / Re-upload Payment Receipt</div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                      required
                      className="flex-1 text-xs text-neutral-300 file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:bg-[#FFD700] file:text-[#080808] file:font-semibold"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-semibold cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Submit Receipt
                    </button>
                  </div>
                  {uploadMsg && <p className="text-xs text-[#FFD700]">{uploadMsg}</p>}
                </form>
              )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">Ordered Items</h3>
                <div className="divide-y divide-white/10 text-sm">
                  {result.items.map((it) => (
                    <div key={it.id} className="py-2 flex justify-between gap-2">
                      <span className="text-neutral-300">
                        {it.quantity}× {it.item_name}
                        {it.variant_name ? ` (${it.variant_name})` : ''}
                        {it.swallow_choice ? ` · ${it.swallow_choice}` : ''}
                      </span>
                      <span className="font-sans tabular-nums text-white">{formatNaira(it.line_total)}</span>
                    </div>
                  ))}
                  <div className="pt-2 flex justify-between font-bold text-[#FFD700]">
                    <span>Total Paid / Due</span>
                    <span className="font-sans tabular-nums">{formatNaira(result.order.total_amount)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">Status Timeline</h3>
                <div className="space-y-2.5 text-xs">
                  {result.history.map((h, i) => (
                    <div key={i} className="p-3 rounded-lg bg-[#080808] border border-white/10">
                      <div className="flex justify-between font-semibold text-white">
                        <span>{h.status}</span>
                        <span className="text-neutral-500 font-sans tabular-nums">
                          {new Date(h.created_at).toLocaleString('en-NG')}
                        </span>
                      </div>
                      {h.note && <p className="text-neutral-400 mt-1">{h.note}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
