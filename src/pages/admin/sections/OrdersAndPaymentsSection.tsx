import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, Search, X } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { formatNaira } from '../../../context/StorefrontContext';

interface AdminOrderRow {
  id: number;
  order_ref: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  fulfillment_type: string;
  delivery_zone_name: string | null;
  delivery_address: string | null;
  directions: string | null;
  order_notes: string | null;
  payment_method: string;
  payment_status: string;
  order_status: string;
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  total_amount: number;
  internal_notes: string | null;
  receipt_path: string | null;
  receipt_mime: string | null;
  payment_admin_note: string | null;
  created_at: string;
}

const ORDER_STATUSES = [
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

export function OrdersAndPaymentsSection({ mode }: { mode: 'orders' | 'payments' }) {
  const { adminFetch } = useAdminAuth();
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(mode === 'payments' ? 'Payment Under Verification' : 'all');
  const [search, setSearch] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{
    order: AdminOrderRow;
    items: Array<{
      id: number;
      item_name: string;
      variant_name: string | null;
      swallow_choice: string | null;
      extras_json: string;
      quantity: number;
      line_total: number;
    }>;
    payment: { receipt_path: string | null; receipt_mime: string | null; status: string; admin_note: string | null } | null;
    history: Array<{ status: string; note: string | null; changed_by: string; created_at: string }>;
  } | null>(null);

  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [internalNotes, setInternalNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter && statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await adminFetch(`/api/admin/orders?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setOrders(json.orders ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [adminFetch, statusFilter, search]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const openOrderDetail = async (id: number) => {
    setSelectedOrderId(id);
    setActionMsg(null);
    setRejectReason('');
    setReceiptPreviewUrl(null);

    const res = await adminFetch(`/api/admin/orders/${id}`);
    if (res.ok) {
      const json = await res.json();
      setDetail(json);
      setInternalNotes(json.order.internal_notes || '');

      if (json.payment?.receipt_path) {
        const rRes = await adminFetch(`/api/admin/receipts/${encodeURIComponent(json.payment.receipt_path)}`);
        if (rRes.ok) {
          const blob = await rRes.blob();
          setReceiptPreviewUrl(URL.createObjectURL(blob));
        }
      }
    }
  };

  const updateOrderStatus = async (orderId: number, status: string) => {
    const res = await adminFetch(`/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setActionMsg(`Order status updated to ${status}.`);
      void loadOrders();
      if (selectedOrderId === orderId) void openOrderDetail(orderId);
    }
  };

  const verifyPayment = async (orderId: number) => {
    const res = await adminFetch(`/api/admin/payments/${orderId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNote: 'Verified manually in Admin Dashboard' }),
    });
    if (res.ok) {
      setActionMsg('Payment manually verified and order confirmed.');
      void loadOrders();
      if (selectedOrderId === orderId) void openOrderDetail(orderId);
    }
  };

  const rejectPayment = async (orderId: number) => {
    if (!rejectReason.trim()) {
      setActionMsg('Please enter a reason before rejecting payment proof.');
      return;
    }
    const res = await adminFetch(`/api/admin/payments/${orderId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNote: rejectReason.trim() }),
    });
    if (res.ok) {
      setActionMsg('Payment rejected and customer notified.');
      void loadOrders();
      if (selectedOrderId === orderId) void openOrderDetail(orderId);
    }
  };

  const saveInternalNotes = async () => {
    if (!detail) return;
    await adminFetch(`/api/admin/orders/${detail.order.id}/notes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ internalNotes }),
    });
    setActionMsg('Internal notes saved.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'payments' ? 'Payments & Receipt Verification' : 'Orders Management'}
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Review orders, inspect private bank transfer receipts, verify payments manually, and update preparation status.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, name, phone..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111111] border border-white/15 text-sm text-white"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-lg bg-[#111111] border border-white/15 text-sm text-white"
        >
          <option value="all">All Statuses</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-white/10 text-neutral-400">
            <tr>
              <th className="py-3 px-4">Order Ref</th>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">Method</th>
              <th className="py-3 px-4">Payment</th>
              <th className="py-3 px-4">Order Status</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-neutral-400">
                  Loading orders...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-neutral-400">
                  No orders matched your current filter.
                </td>
              </tr>
            ) : (
              orders.map((ord) => (
                <tr key={ord.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-sans font-semibold text-[#FFD700]">{ord.order_ref}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-white">{ord.customer_name}</div>
                    <div className="text-xs text-neutral-400 font-sans">{ord.customer_phone}</div>
                  </td>
                  <td className="py-3 px-4 capitalize text-neutral-300">
                    {ord.payment_method.replace('_', ' ')}
                    {ord.receipt_path && <span className="block text-[11px] text-[#FFD700]">Receipt uploaded</span>}
                  </td>
                  <td className="py-3 px-4 capitalize text-xs">
                    <span
                      className={
                        ord.payment_status === 'verified'
                          ? 'text-emerald-400 font-semibold'
                          : ord.payment_status === 'rejected'
                          ? 'text-red-400 font-semibold'
                          : 'text-amber-300'
                      }
                    >
                      {ord.payment_status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-neutral-200">{ord.order_status}</td>
                  <td className="py-3 px-4 text-right font-sans tabular-nums font-semibold text-white">
                    {formatNaira(ord.total_amount)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openOrderDetail(ord.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-white/10 text-xs font-semibold text-white hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Order & Payment Verification Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111111] border border-white/15 rounded-2xl max-w-3xl w-full p-6 space-y-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Order <span className="font-sans text-[#FFD700]">{detail.order.order_ref}</span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Placed {new Date(detail.order.created_at).toLocaleString('en-NG')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {actionMsg && (
              <div className="p-3 rounded-lg bg-[#FFD700]/15 border border-[#FFD700]/40 text-xs text-[#FFD700]">
                {actionMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2">
                <h3 className="font-semibold text-white">Customer &amp; Delivery</h3>
                <p className="text-neutral-300">Name: {detail.order.customer_name}</p>
                <p className="text-neutral-300 font-sans">Phone: {detail.order.customer_phone}</p>
                {detail.order.customer_email && (
                  <p className="text-neutral-300">Email: {detail.order.customer_email}</p>
                )}
                <p className="text-neutral-300 capitalize">
                  Fulfillment: {detail.order.fulfillment_type}
                  {detail.order.delivery_zone_name ? ` (${detail.order.delivery_zone_name})` : ''}
                </p>
                {detail.order.delivery_address && (
                  <p className="text-neutral-300">Address: {detail.order.delivery_address}</p>
                )}
                {detail.order.directions && (
                  <p className="text-neutral-400 text-xs">Directions: {detail.order.directions}</p>
                )}
                {detail.order.order_notes && (
                  <p className="text-amber-300 text-xs">Customer Note: {detail.order.order_notes}</p>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold text-white">Update Order Status</h3>
                <select
                  value={detail.order.order_status}
                  onChange={(e) => updateOrderStatus(detail.order.id, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <div className="space-y-1.5">
                  <label className="text-xs text-neutral-400">Internal Staff Notes</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={internalNotes}
                      onChange={(e) => setInternalNotes(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={saveInternalNotes}
                      className="px-3 py-1.5 rounded bg-white/10 text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Ordered Items */}
            <div className="p-4 rounded-xl bg-[#080808] border border-white/10 space-y-2 text-sm">
              <h3 className="font-semibold text-white">Ordered Items</h3>
              {detail.items.map((it) => {
                let extrasList: Array<{ name: string; price: number }> = [];
                try {
                  extrasList = JSON.parse(it.extras_json);
                } catch {
                  extrasList = [];
                }
                return (
                  <div key={it.id} className="flex justify-between py-1.5 border-b border-white/5 text-xs">
                    <div>
                      <span className="font-semibold text-white">
                        {it.quantity}× {it.item_name}
                      </span>
                      {it.variant_name && <span className="text-neutral-400"> · {it.variant_name}</span>}
                      {it.swallow_choice && <span className="text-neutral-400"> · Swallow: {it.swallow_choice}</span>}
                      {extrasList.length > 0 && (
                        <span className="text-neutral-400"> · Extras: {extrasList.map((e) => e.name).join(', ')}</span>
                      )}
                    </div>
                    <span className="font-sans tabular-nums text-white">{formatNaira(it.line_total)}</span>
                  </div>
                );
              })}
              <div className="pt-2 flex justify-between font-bold text-[#FFD700]">
                <span>Total Amount</span>
                <span className="font-sans tabular-nums">{formatNaira(detail.order.total_amount)}</span>
              </div>
            </div>

            {/* Payment Verification Panel */}
            <div className="p-4 rounded-xl bg-[#0b0b0b] border border-[#FFD700]/30 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-white">
                  Payment Verification ({detail.order.payment_method.replace('_', ' ')})
                </h3>
                <span className="text-xs font-sans uppercase text-[#FFD700]">
                  {detail.order.payment_status.replace('_', ' ')}
                </span>
              </div>

              {receiptPreviewUrl ? (
                <div className="space-y-2">
                  <div className="text-xs text-neutral-400">Private Uploaded Receipt:</div>
                  {detail.payment?.receipt_mime === 'application/pdf' ? (
                    <a
                      href={receiptPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-4 py-2 rounded bg-white/10 text-xs text-[#FFD700] underline"
                    >
                      Open PDF Receipt
                    </a>
                  ) : (
                    <img
                      src={receiptPreviewUrl}
                      alt="Payment receipt proof"
                      className="max-h-72 rounded-lg border border-white/10 object-contain"
                    />
                  )}
                </div>
              ) : (
                <p className="text-xs text-neutral-400">No bank transfer receipt uploaded for this order.</p>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => verifyPayment(detail.order.id)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Confirm &amp; Mark Paid
                </button>

                <div className="flex-1 flex gap-2">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason for rejecting receipt..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => rejectPayment(detail.order.id)}
                    className="px-4 py-2 rounded-lg bg-red-600/80 text-white text-xs font-semibold hover:bg-red-600 cursor-pointer"
                  >
                    Reject Proof
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
