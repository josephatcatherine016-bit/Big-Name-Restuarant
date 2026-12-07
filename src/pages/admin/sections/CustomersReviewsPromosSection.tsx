import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { formatNaira, notifyStorefrontUpdated, useStorefront } from '../../../context/StorefrontContext';
import type { Promotion, Review } from '../../../types';
import { FoodImage } from '../../../components/FoodImage';
import { uploadAdminImage } from '../../../lib/uploadAdminImage';

interface CustomerRow {
  id: number;
  full_name: string;
  phone: string;
  email: string | null;
  total_orders: number;
  total_spent: number;
  created_at: string;
}

interface DiscountRow {
  id: number;
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_order_amount: number;
  start_date: string | null;
  expires_at: string | null;
  is_active: number;
  usage_count: number;
}

export function CustomersReviewsPromosSection({ mode }: { mode: 'customers' | 'reviews' | 'promotions' }) {
  const { adminFetch } = useAdminAuth();
  const { reload: reloadStorefront } = useStorefront();

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [customerHistory, setCustomerHistory] = useState<{
    customer: CustomerRow;
    orders: Array<{ id: number; order_ref: string; total_amount: number; order_status: string; created_at: string }>;
  } | null>(null);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('0');

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRow[]>([]);
  const [promoForm, setPromoForm] = useState<{
    id?: number;
    title: string;
    description: string;
    image_url: string;
    promo_type: string;
    badge_text: string;
    start_date: string;
    end_date: string;
    is_active: boolean;
  } | null>(null);

  const [discountForm, setDiscountForm] = useState<{
    code: string;
    discount_type: 'percentage' | 'fixed';
    discount_value: string;
    min_order_amount: string;
    start_date: string;
    expires_at: string;
    is_active: boolean;
  } | null>(null);

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const readError = async (res: Response, fallback: string) => {
    try {
      const json = await res.json();
      return json.error || fallback;
    } catch {
      return fallback;
    }
  };

  const loadData = useCallback(async () => {
    if (mode === 'customers') {
      const res = await adminFetch('/api/admin/customers');
      if (res.ok) setCustomers((await res.json()).customers ?? []);
    } else if (mode === 'reviews') {
      const qs = new URLSearchParams();
      if (reviewFilter !== 'all') qs.set('status', reviewFilter);
      if (ratingFilter !== '0') qs.set('rating', ratingFilter);
      const res = await adminFetch(`/api/admin/reviews?${qs.toString()}`);
      if (res.ok) setReviews((await res.json()).reviews ?? []);
    } else {
      const res = await adminFetch('/api/admin/promotions');
      if (res.ok) {
        const json = await res.json();
        setPromotions(json.promotions ?? []);
        setDiscounts(json.discounts ?? []);
      }
    }
  }, [adminFetch, mode, reviewFilter, ratingFilter]);

  useEffect(() => {
    setMsg(null);
    setErrMsg(null);
    void loadData();
  }, [loadData]);

  const inspectCustomer = async (id: number) => {
    const res = await adminFetch(`/api/admin/customers/${id}`);
    if (res.ok) setCustomerHistory(await res.json());
  };

  const updateReview = async (id: number, body: Record<string, unknown>) => {
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch(`/api/admin/reviews/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to update review.'));
      return;
    }
    setMsg('Review updated.');
    notifyStorefrontUpdated();
    await loadData();
    await reloadStorefront();
  };

  const deleteReview = async (id: number) => {
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch(`/api/admin/reviews/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to delete review.'));
      return;
    }
    setMsg('Review deleted.');
    notifyStorefrontUpdated();
    await loadData();
    await reloadStorefront();
  };

  const uploadImage = async (file: File) => {
    setErrMsg(null);
    setUploading(true);
    try {
      const result = await uploadAdminImage(adminFetch, file);
      if (!result.url) {
        setErrMsg(result.error || 'Image upload failed. Please try again.');
        return null;
      }
      return result.url;
    } finally {
      setUploading(false);
    }
  };

  const savePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm) return;
    setErrMsg(null);
    setMsg(null);
    const url = promoForm.id ? `/api/admin/promotions/${promoForm.id}` : '/api/admin/promotions';
    const method = promoForm.id ? 'PUT' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(promoForm),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to save promotion.'));
      return;
    }
    setPromoForm(null);
    setMsg('Promotion saved and live on public website.');
    notifyStorefrontUpdated();
    await loadData();
    await reloadStorefront();
  };

  const saveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountForm) return;
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch('/api/admin/discounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...discountForm,
        discount_value: Number(discountForm.discount_value),
        min_order_amount: Number(discountForm.min_order_amount || 0),
      }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to create discount code.'));
      return;
    }
    setDiscountForm(null);
    setMsg('Discount code created.');
    await loadData();
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && !promoForm && !discountForm && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
          {errMsg}
        </div>
      )}

      {mode === 'customers' && (
        <>
          <div>
            <h1 className="text-2xl font-bold text-white">Customers</h1>
            <p className="text-xs text-neutral-400 mt-1">Customer directory built automatically from verified and submitted orders.</p>
          </div>
          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-white/10 text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Verified Spend</th>
                  <th className="py-3 px-4 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-neutral-400">
                      No customers recorded yet.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4 font-medium text-white">{c.full_name}</td>
                      <td className="py-3 px-4 font-sans text-neutral-300">{c.phone}</td>
                      <td className="py-3 px-4 text-neutral-400">{c.email || '—'}</td>
                      <td className="py-3 px-4 text-right font-sans tabular-nums">{c.total_orders}</td>
                      <td className="py-3 px-4 text-right font-sans tabular-nums text-[#FFD700]">
                        {formatNaira(c.total_spent)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => inspectCustomer(c.id)}
                          className="px-3 py-1 rounded bg-white/10 text-xs hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
                        >
                          View Orders
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {customerHistory && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
              <div className="bg-[#111111] border border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-4">
                <div className="flex justify-between items-center border-b border-white/10 pb-3">
                  <h3 className="font-bold text-white">{customerHistory.customer.full_name}</h3>
                  <button type="button" onClick={() => setCustomerHistory(null)} className="text-neutral-400 cursor-pointer">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
                  {customerHistory.orders.map((o) => (
                    <div key={o.id} className="p-3 rounded bg-[#080808] border border-white/10 flex justify-between">
                      <div>
                        <div className="font-sans text-[#FFD700]">{o.order_ref}</div>
                        <div className="text-neutral-400">{o.order_status}</div>
                      </div>
                      <div className="font-sans text-white">{formatNaira(o.total_amount)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {mode === 'reviews' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Customer Reviews Moderation</h1>
              <p className="text-xs text-neutral-400 mt-1">
                Reviews enter a pending state and only appear publicly after administrator approval.
              </p>
            </div>
            <div className="flex gap-2">
              <select
                value={reviewFilter}
                onChange={(e) => setReviewFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#111111] border border-white/15 text-xs text-white"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <select
                value={ratingFilter}
                onChange={(e) => setRatingFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#111111] border border-white/15 text-xs text-white"
              >
                <option value="0">All Ratings</option>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={String(r)}>
                    {r} Stars
                  </option>
                ))}
              </select>
            </div>
          </div>

          {reviews.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#111111] border border-white/10 text-center text-sm text-neutral-400">
              No customer reviews match the selected filters.
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-5 rounded-xl bg-[#111111] border border-white/10 flex flex-col md:flex-row justify-between gap-4"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-bold text-white">{rev.customer_name}</span>
                      <span className="flex items-center gap-0.5 text-[#FFD700]">
                        {rev.rating} <Star className="w-3.5 h-3.5 fill-[#FFD700]" />
                      </span>
                      <span className="capitalize text-neutral-400">Status: {rev.status}</span>
                      {rev.is_featured === 1 && <span className="text-[#FFD700]">Featured on Homepage</span>}
                      <span className="text-neutral-500">{new Date(rev.created_at).toLocaleDateString('en-NG')}</span>
                    </div>
                    {rev.title && <div className="font-semibold text-white text-sm">{rev.title}</div>}
                    <p className="text-sm text-neutral-300">{rev.comment}</p>
                    {rev.image_url && (
                      <div className="w-36 aspect-[16/10] rounded overflow-hidden">
                        <FoodImage src={rev.image_url} alt={rev.customer_name} />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap md:flex-col gap-2 shrink-0 justify-end">
                    <button
                      type="button"
                      onClick={() => updateReview(rev.id, { status: 'approved' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => updateReview(rev.id, { status: 'rejected' })}
                      className="px-3 py-1.5 rounded bg-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => updateReview(rev.id, { is_featured: rev.is_featured !== 1 })}
                      className="px-3 py-1.5 rounded bg-[#FFD700]/20 text-[#FFD700] text-xs font-semibold cursor-pointer"
                    >
                      {rev.is_featured === 1 ? 'Unfeature' : 'Feature'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteReview(rev.id)}
                      className="px-3 py-1.5 rounded bg-red-600/20 text-red-300 text-xs cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {mode === 'promotions' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Promotions &amp; Discount Codes</h1>
              <p className="text-xs text-neutral-400 mt-1">
                Create special meal offers shown on the homepage and checkout promo codes.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setErrMsg(null);
                  setMsg(null);
                  setPromoForm({
                    title: '',
                    description: '',
                    image_url: '',
                    promo_type: 'Weekend Special',
                    badge_text: '',
                    start_date: '',
                    end_date: '',
                    is_active: true,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Promotion
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrMsg(null);
                  setMsg(null);
                  setDiscountForm({
                    code: '',
                    discount_type: 'percentage',
                    discount_value: '10',
                    min_order_amount: '0',
                    start_date: '',
                    expires_at: '',
                    is_active: true,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#FFD700]/60 text-[#FFD700] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Discount Code
              </button>
            </div>
          </div>

          {/* Active Promotions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {promotions.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#111111] border border-white/10 text-xs text-neutral-400 col-span-full text-center">
                No special promotions created yet.
              </div>
            ) : (
              promotions.map((p) => (
                <div key={p.id} className="p-4 rounded-xl bg-[#111111] border border-white/10 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-xs text-[#FFD700]">{p.promo_type}</span>
                    <span className="text-xs text-neutral-400">{p.is_active === 1 ? 'Active' : 'Disabled'}</span>
                  </div>
                  <h3 className="font-bold text-white">{p.title}</h3>
                  <p className="text-xs text-neutral-400">{p.description}</p>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErrMsg(null);
                        setMsg(null);
                        setPromoForm({
                          id: p.id,
                          title: p.title,
                          description: p.description,
                          image_url: p.image_url,
                          promo_type: p.promo_type,
                          badge_text: p.badge_text,
                          start_date: p.start_date || '',
                          end_date: p.end_date || '',
                          is_active: p.is_active === 1,
                        });
                      }}
                      className="px-3 py-1 rounded bg-white/10 text-xs cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrMsg(null);
                        setMsg(null);
                        const res = await adminFetch(`/api/admin/promotions/${p.id}`, { method: 'DELETE' });
                        if (!res.ok) {
                          setErrMsg(await readError(res, 'Failed to delete promotion.'));
                          return;
                        }
                        setMsg('Promotion deleted.');
                        await loadData();
                        await reloadStorefront();
                      }}
                      className="px-3 py-1 rounded bg-red-600/20 text-red-300 text-xs cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Discount Codes Table */}
          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-white/10 text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Discount</th>
                  <th className="py-3 px-4">Min Order</th>
                  <th className="py-3 px-4">Uses</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {discounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-neutral-400 text-xs">
                      No discount codes configured yet.
                    </td>
                  </tr>
                ) : (
                  discounts.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 px-4 font-sans font-bold text-[#FFD700]">{d.code}</td>
                      <td className="py-3 px-4 font-sans">
                        {d.discount_type === 'percentage' ? `${d.discount_value}%` : formatNaira(d.discount_value)}
                      </td>
                      <td className="py-3 px-4 font-sans">{formatNaira(d.min_order_amount)}</td>
                      <td className="py-3 px-4 font-sans">{d.usage_count}</td>
                      <td className="py-3 px-4">{d.is_active === 1 ? 'Active' : 'Disabled'}</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setErrMsg(null);
                            setMsg(null);
                            const res = await adminFetch(`/api/admin/discounts/${d.id}`, {
                              method: 'PUT',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ ...d, is_active: d.is_active !== 1 }),
                            });
                            if (!res.ok) {
                              setErrMsg(await readError(res, 'Failed to update discount code.'));
                              return;
                            }
                            setMsg('Discount code updated.');
                            await loadData();
                          }}
                          className="px-2.5 py-1 rounded bg-white/10 text-xs cursor-pointer"
                        >
                          {d.is_active === 1 ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrMsg(null);
                            setMsg(null);
                            const res = await adminFetch(`/api/admin/discounts/${d.id}`, { method: 'DELETE' });
                            if (!res.ok) {
                              setErrMsg(await readError(res, 'Failed to delete discount code.'));
                              return;
                            }
                            setMsg('Discount code deleted.');
                            await loadData();
                          }}
                          className="px-2.5 py-1 rounded bg-red-600/20 text-red-300 text-xs cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Promo Modal */}
          {promoForm && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
              <form onSubmit={savePromo} className="bg-[#111111] border border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-3 my-8">
                <h3 className="font-bold text-white">{promoForm.id ? 'Edit Promotion' : 'New Promotion'}</h3>
                {errMsg && (
                  <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                    {errMsg}
                  </div>
                )}
                {promoForm.image_url && (
                  <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#181818]">
                    <FoodImage src={promoForm.image_url} alt={promoForm.title || 'Promotion preview'} />
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Title (e.g. Weekend Family Platter)"
                  value={promoForm.title}
                  onChange={(e) => setPromoForm({ ...promoForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <textarea
                  rows={3}
                  required
                  placeholder="Offer description..."
                  value={promoForm.description}
                  onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Type (e.g. Family Combo)"
                    value={promoForm.promo_type}
                    onChange={(e) => setPromoForm({ ...promoForm, promo_type: e.target.value })}
                    className="px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="text"
                    placeholder="Short label (optional)"
                    value={promoForm.badge_text}
                    onChange={(e) => setPromoForm({ ...promoForm, badge_text: e.target.value })}
                    className="px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Image URL"
                    value={promoForm.image_url}
                    onChange={(e) => setPromoForm({ ...promoForm, image_url: e.target.value })}
                    className="flex-1 px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded bg-white/10 text-xs cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploading}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const url = await uploadImage(f);
                        if (url) setPromoForm((prev) => (prev ? { ...prev, image_url: url } : prev));
                      }}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="text-neutral-400">Start Date</label>
                    <input
                      type="date"
                      value={promoForm.start_date}
                      onChange={(e) => setPromoForm({ ...promoForm, start_date: e.target.value })}
                      className="w-full px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-400">End Date</label>
                    <input
                      type="date"
                      value={promoForm.end_date}
                      onChange={(e) => setPromoForm({ ...promoForm, end_date: e.target.value })}
                      className="w-full px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={promoForm.is_active}
                    onChange={(e) => setPromoForm({ ...promoForm, is_active: e.target.checked })}
                    className="accent-[#FFD700]"
                  />
                  Active on Public Website
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setPromoForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" disabled={uploading} className="px-4 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer disabled:opacity-50">
                    Save Promotion
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Discount Code Modal */}
          {discountForm && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
              <form onSubmit={saveDiscount} className="bg-[#111111] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-3">
                <h3 className="font-bold text-white">Create Discount Code</h3>
                {errMsg && (
                  <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                    {errMsg}
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Code (e.g. AGBANI10)"
                  value={discountForm.code}
                  onChange={(e) => setDiscountForm({ ...discountForm, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white font-sans uppercase"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={discountForm.discount_type}
                    onChange={(e) =>
                      setDiscountForm({ ...discountForm, discount_type: e.target.value as 'percentage' | 'fixed' })
                    }
                    className="px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₦)</option>
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="Value"
                    value={discountForm.discount_value}
                    onChange={(e) => setDiscountForm({ ...discountForm, discount_value: e.target.value })}
                    className="px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white font-sans"
                  />
                </div>
                <input
                  type="number"
                  min={0}
                  placeholder="Minimum order amount (₦)"
                  value={discountForm.min_order_amount}
                  onChange={(e) => setDiscountForm({ ...discountForm, min_order_amount: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white font-sans"
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="text-neutral-400">Start Date</label>
                    <input
                      type="date"
                      value={discountForm.start_date}
                      onChange={(e) => setDiscountForm({ ...discountForm, start_date: e.target.value })}
                      className="w-full px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-400">Expiration Date</label>
                    <input
                      type="date"
                      value={discountForm.expires_at}
                      onChange={(e) => setDiscountForm({ ...discountForm, expires_at: e.target.value })}
                      className="w-full px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setDiscountForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer">
                    Save Code
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
