import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2, Upload, X } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { formatNaira, useStorefront } from '../../../context/StorefrontContext';
import type { Category, MenuItem } from '../../../types';
import { FoodImage } from '../../../components/FoodImage';
import { uploadAdminImage } from '../../../lib/uploadAdminImage';

export function MenuAndCategoriesSection({ mode }: { mode: 'menu' | 'categories' | 'pricing' }) {
  const { adminFetch } = useAdminAuth();
  const { reload: reloadStorefront } = useStorefront();

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Menu Item Modal
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> & {
    variantsList?: Array<{ name: string; price: string; is_available: boolean }>;
    extrasList?: Array<{ name: string; price: string; is_available: boolean }>;
  } | null>(null);

  // Category Form
  const [catForm, setCatForm] = useState<{
    id?: number;
    name: string;
    description: string;
    image_url: string;
    sort_order: string;
    is_active: boolean;
    is_alcoholic: boolean;
  } | null>(null);

  // Bulk Pricing State
  const [priceEdits, setPriceEdits] = useState<Record<number, { price: string; promo_price: string; is_available: boolean }>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, mRes] = await Promise.all([
        adminFetch('/api/admin/categories'),
        adminFetch('/api/admin/menu'),
      ]);
      if (cRes.ok && mRes.ok) {
        const cJson = await cRes.json();
        const mJson = await mRes.json();
        setCategories(cJson.categories ?? []);
        const loadedItems = (mJson.items ?? []) as MenuItem[];
        setItems(loadedItems);

        const initialPrices: Record<number, { price: string; promo_price: string; is_available: boolean }> = {};
        for (const it of loadedItems) {
          initialPrices[it.id] = {
            price: it.price != null ? String(it.price) : '',
            promo_price: it.promo_price != null ? String(it.promo_price) : '',
            is_available: it.is_available === 1,
          };
        }
        setPriceEdits(initialPrices);
      }
    } finally {
      setLoading(false);
    }
  }, [adminFetch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleImageUpload = async (file: File): Promise<string | null> => {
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

  const saveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setErrMsg(null);
    setMsg(null);

    const payload = {
      name: editingItem.name,
      category_id: editingItem.category_id,
      description: editingItem.description || '',
      image_url: editingItem.image_url || '',
      price: editingItem.price != null && String(editingItem.price) !== '' ? Number(editingItem.price) : null,
      promo_price:
        editingItem.promo_price != null && String(editingItem.promo_price) !== ''
          ? Number(editingItem.promo_price)
          : null,
      is_available: editingItem.is_available === 1,
      is_featured: editingItem.is_featured === 1,
      is_alcoholic: editingItem.is_alcoholic === 1,
      requires_swallow: editingItem.requires_swallow === 1,
      sort_order: editingItem.sort_order ?? 0,
      variants: (editingItem.variantsList ?? []).map((v) => ({
        name: v.name,
        price: v.price !== '' ? Number(v.price) : null,
        is_available: v.is_available,
      })),
      extras: (editingItem.extrasList ?? []).map((ex) => ({
        name: ex.name,
        price: ex.price !== '' ? Number(ex.price) : 0,
        is_available: ex.is_available,
      })),
    };

    const url = editingItem.id ? `/api/admin/menu/${editingItem.id}` : '/api/admin/menu';
    const method = editingItem.id ? 'PUT' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Failed to save food item.');
      return;
    }

    setEditingItem(null);
    setMsg('Menu item saved and published.');
    await loadData();
    await reloadStorefront();
  };

  const deleteMenuItem = async (id: number) => {
    setErrMsg(null);
    setMsg(null);
    const res = await adminFetch(`/api/admin/menu/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setErrMsg(json.error || 'Failed to delete menu item.');
      return;
    }
    setMsg('Menu item deleted.');
    await loadData();
    await reloadStorefront();
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm) return;
    setErrMsg(null);
    const url = catForm.id ? `/api/admin/categories/${catForm.id}` : '/api/admin/categories';
    const method = catForm.id ? 'PUT' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...catForm,
        sort_order: Number(catForm.sort_order || 0),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Could not save category.');
      return;
    }
    setCatForm(null);
    setMsg('Category saved.');
    await loadData();
    await reloadStorefront();
  };

  const deleteCategory = async (id: number) => {
    setErrMsg(null);
    const res = await adminFetch(`/api/admin/categories/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Cannot delete category.');
      return;
    }
    setMsg('Category deleted.');
    await loadData();
    await reloadStorefront();
  };

  const saveBulkPrices = async () => {
    setMsg(null);
    setErrMsg(null);
    const updates = Object.entries(priceEdits).map(([id, val]) => ({
      id: Number(id),
      price: val.price === '' ? null : Number(val.price),
      promo_price: val.promo_price === '' ? null : Number(val.promo_price),
      is_available: val.is_available,
    }));
    const res = await adminFetch('/api/admin/pricing/bulk', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setErrMsg(json.error || 'Failed to save menu prices.');
      return;
    }
    setMsg('All menu prices updated live across the website.');
    await loadData();
    await reloadStorefront();
  };

  if (loading) return <div className="text-sm text-neutral-400">Loading menu data...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'pricing'
              ? 'Pricing Management'
              : mode === 'categories'
              ? 'Food Categories'
              : 'Food / Menu Management'}
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            {mode === 'pricing'
              ? 'Enter or update Nigerian Naira (₦) prices and availability across your menu.'
              : mode === 'categories'
              ? 'Organize menu categories, upload category photos, and control visibility.'
              : 'Add, edit, price, feature, or upload photographs for every meal and drink.'}
          </p>
        </div>

        {mode === 'menu' && (
          <button
            type="button"
            onClick={() => {
              setErrMsg(null);
              setMsg(null);
              setEditingItem({
                name: '',
                category_id: categories[0]?.id,
                description: '',
                image_url: '',
                price: null,
                promo_price: null,
                is_available: 1,
                is_featured: 0,
                is_alcoholic: 0,
                requires_swallow: 0,
                sort_order: 0,
                variantsList: [],
                extrasList: [],
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Food Item
          </button>
        )}

        {mode === 'categories' && (
          <button
            type="button"
            onClick={() => {
              setErrMsg(null);
              setMsg(null);
              setCatForm({
                name: '',
                description: '',
                image_url: '',
                sort_order: String(categories.length + 1),
                is_active: true,
                is_alcoholic: false,
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        )}

        {mode === 'pricing' && (
          <button
            type="button"
            onClick={saveBulkPrices}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save All Prices
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && !editingItem && !catForm && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">{errMsg}</div>
      )}

      {/* PRICING TABLE MODE */}
      {mode === 'pricing' && (
        <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-white/10 text-neutral-400">
              <tr>
                <th className="py-3 px-4">Dish / Drink</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Regular Price (₦)</th>
                <th className="py-3 px-4">Promo Price (₦)</th>
                <th className="py-3 px-4">Available</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {items.map((it) => {
                const edit = priceEdits[it.id] || { price: '', promo_price: '', is_available: true };
                return (
                  <tr key={it.id}>
                    <td className="py-2.5 px-4 font-medium text-white">{it.name}</td>
                    <td className="py-2.5 px-4 text-neutral-400 text-xs">{it.category_name}</td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min={0}
                        placeholder="Not set"
                        value={edit.price}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [it.id]: { ...edit, price: e.target.value },
                          }))
                        }
                        className="w-32 px-2.5 py-1.5 rounded bg-[#080808] border border-white/15 font-sans tabular-nums text-white"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min={0}
                        placeholder="Optional"
                        value={edit.promo_price}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [it.id]: { ...edit, promo_price: e.target.value },
                          }))
                        }
                        className="w-32 px-2.5 py-1.5 rounded bg-[#080808] border border-white/15 font-sans tabular-nums text-white"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={edit.is_available}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [it.id]: { ...edit, is_available: e.target.checked },
                          }))
                        }
                        className="accent-[#FFD700] w-4 h-4"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* CATEGORIES MODE */}
      {mode === 'categories' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => (
            <div key={cat.id} className="p-4 rounded-xl bg-[#111111] border border-white/10 space-y-3">
              <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#181818]">
                <FoodImage src={cat.image_url} alt={cat.name} />
              </div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-white">{cat.name}</h3>
                  <p className="text-xs text-neutral-400">
                    {cat.item_count ?? 0} item(s) · Order #{cat.sort_order} ·{' '}
                    {cat.is_active === 1 ? 'Active' : 'Hidden'}
                  </p>
                </div>
              </div>
              <p className="text-xs text-neutral-400 line-clamp-2">{cat.description}</p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setErrMsg(null);
                    setMsg(null);
                    setCatForm({
                      id: cat.id,
                      name: cat.name,
                      description: cat.description,
                      image_url: cat.image_url,
                      sort_order: String(cat.sort_order),
                      is_active: cat.is_active === 1,
                      is_alcoholic: cat.is_alcoholic === 1,
                    });
                  }}
                  className="flex-1 py-2 rounded bg-white/10 text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteCategory(cat.id)}
                  className="px-3 py-2 rounded bg-red-600/20 text-red-300 text-xs hover:bg-red-600/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MENU ITEMS MODE */}
      {mode === 'menu' && (
        <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-white/10 text-neutral-400">
              <tr>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {items.map((it) => (
                <tr key={it.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-10 rounded overflow-hidden bg-[#181818] shrink-0">
                        <FoodImage src={it.image_url} alt={it.name} />
                      </div>
                      <div>
                        <div className="font-semibold text-white">{it.name}</div>
                        <div className="text-[11px] text-neutral-400">
                          {it.is_featured === 1 ? 'Popular · ' : ''}
                          {it.requires_swallow === 1 ? 'Swallow Choice · ' : ''}
                          {it.variants.length > 0 ? `${it.variants.length} portions` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-neutral-300 text-xs">{it.category_name}</td>
                  <td className="py-3 px-4 font-sans tabular-nums text-[#FFD700]">
                    {it.price != null ? formatNaira(it.price) : <span className="text-amber-300">Not set</span>}
                  </td>
                  <td className="py-3 px-4">
                    <span className={it.is_available === 1 ? 'text-emerald-400' : 'text-red-400'}>
                      {it.is_available === 1 ? 'Available' : 'Unavailable'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErrMsg(null);
                        setMsg(null);
                        setEditingItem({
                          ...it,
                          variantsList: (it.variants ?? []).map((v) => ({
                            name: v.name,
                            price: v.price != null ? String(v.price) : '',
                            is_available: v.is_available === 1,
                          })),
                          extrasList: (it.extras ?? []).map((ex) => ({
                            name: ex.name,
                            price: String(ex.price),
                            is_available: ex.is_available === 1,
                          })),
                        });
                      }}
                      className="px-3 py-1.5 rounded bg-white/10 text-xs font-semibold hover:bg-[#FFD700] hover:text-[#080808] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMenuItem(it.id)}
                      className="px-2.5 py-1.5 rounded bg-red-600/20 text-red-300 text-xs hover:bg-red-600/40 cursor-pointer"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* EDIT / ADD MENU ITEM MODAL */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={saveMenuItem}
            className="bg-[#111111] border border-white/15 rounded-2xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-white">
                {editingItem.id ? `Edit ${editingItem.name}` : 'Add New Food / Drink Item'}
              </h2>
              <button type="button" onClick={() => setEditingItem(null)} className="text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errMsg && (
              <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                {errMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Food Name *</label>
                <input
                  type="text"
                  required
                  value={editingItem.name || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Category *</label>
                <select
                  required
                  value={editingItem.category_id || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, category_id: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-neutral-300">Description</label>
              <textarea
                rows={2}
                value={editingItem.description || ''}
                onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Price (₦)</label>
                <input
                  type="number"
                  min={0}
                  value={editingItem.price ?? ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      price: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="Leave blank if pending"
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white font-sans"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Promo Price (₦, Optional)</label>
                <input
                  type="number"
                  min={0}
                  value={editingItem.promo_price ?? ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      promo_price: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white font-sans"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Display Order</label>
                <input
                  type="number"
                  value={editingItem.sort_order ?? 0}
                  onChange={(e) => setEditingItem({ ...editingItem, sort_order: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-white font-sans"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-neutral-300">Food Image URL or Upload New Photo</label>
              {editingItem.image_url && (
                <div className="w-32 aspect-[4/3] rounded-lg overflow-hidden bg-[#181818]">
                  <FoodImage src={editingItem.image_url} alt={editingItem.name || 'Food preview'} />
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={editingItem.image_url || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, image_url: e.target.value })}
                  placeholder="/uploads/..."
                  className="flex-1 px-3 py-2 rounded bg-[#080808] border border-white/15 text-xs text-white"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-white/10 text-xs font-semibold cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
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
                      const url = await handleImageUpload(f);
                      if (url) setEditingItem((prev) => (prev ? { ...prev, image_url: url } : prev));
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.is_available === 1}
                  onChange={(e) => setEditingItem({ ...editingItem, is_available: e.target.checked ? 1 : 0 })}
                  className="accent-[#FFD700]"
                />
                Available for Order
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.is_featured === 1}
                  onChange={(e) => setEditingItem({ ...editingItem, is_featured: e.target.checked ? 1 : 0 })}
                  className="accent-[#FFD700]"
                />
                Feature in Popular Meals
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.requires_swallow === 1}
                  onChange={(e) => setEditingItem({ ...editingItem, requires_swallow: e.target.checked ? 1 : 0 })}
                  className="accent-[#FFD700]"
                />
                Requires Swallow Choice (Garri / Semo / Fufu)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.is_alcoholic === 1}
                  onChange={(e) => setEditingItem({ ...editingItem, is_alcoholic: e.target.checked ? 1 : 0 })}
                  className="accent-[#FFD700]"
                />
                Alcoholic (18+)
              </label>
            </div>

            {/* Variants / Portions */}
            <div className="p-3 rounded-lg bg-[#080808] border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Portions / Sizes (Optional)</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingItem({
                      ...editingItem,
                      variantsList: [
                        ...(editingItem.variantsList ?? []),
                        { name: '', price: '', is_available: true },
                      ],
                    })
                  }
                  className="text-xs text-[#FFD700] hover:underline cursor-pointer"
                >
                  + Add Portion
                </button>
              </div>
              {(editingItem.variantsList ?? []).map((v, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="e.g. Regular Plate / Full Bowl"
                    value={v.name}
                    onChange={(e) => {
                      const next = [...(editingItem.variantsList ?? [])];
                      next[idx] = { ...v, name: e.target.value };
                      setEditingItem({ ...editingItem, variantsList: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded bg-[#141414] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Price ₦"
                    value={v.price}
                    onChange={(e) => {
                      const next = [...(editingItem.variantsList ?? [])];
                      next[idx] = { ...v, price: e.target.value };
                      setEditingItem({ ...editingItem, variantsList: next });
                    }}
                    className="w-28 px-2.5 py-1.5 rounded bg-[#141414] border border-white/15 text-xs text-white font-sans"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (editingItem.variantsList ?? []).filter((_, i) => i !== idx);
                      setEditingItem({ ...editingItem, variantsList: next });
                    }}
                    className="text-red-400 p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Extras */}
            <div className="p-3 rounded-lg bg-[#080808] border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Additional Extras (Optional)</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingItem({
                      ...editingItem,
                      extrasList: [
                        ...(editingItem.extrasList ?? []),
                        { name: '', price: '0', is_available: true },
                      ],
                    })
                  }
                  className="text-xs text-[#FFD700] hover:underline cursor-pointer"
                >
                  + Add Extra
                </button>
              </div>
              {(editingItem.extrasList ?? []).map((ex, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="e.g. Extra Goat Meat / Extra Swallow"
                    value={ex.name}
                    onChange={(e) => {
                      const next = [...(editingItem.extrasList ?? [])];
                      next[idx] = { ...ex, name: e.target.value };
                      setEditingItem({ ...editingItem, extrasList: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded bg-[#141414] border border-white/15 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Price ₦"
                    value={ex.price}
                    onChange={(e) => {
                      const next = [...(editingItem.extrasList ?? [])];
                      next[idx] = { ...ex, price: e.target.value };
                      setEditingItem({ ...editingItem, extrasList: next });
                    }}
                    className="w-28 px-2.5 py-1.5 rounded bg-[#141414] border border-white/15 text-xs text-white font-sans"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (editingItem.extrasList ?? []).filter((_, i) => i !== idx);
                      setEditingItem({ ...editingItem, extrasList: next });
                    }}
                    className="text-red-400 p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-5 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save Menu Item
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CATEGORY MODAL */}
      {catForm && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={saveCategory} className="bg-[#111111] border border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-white">{catForm.id ? 'Edit Category' : 'New Category'}</h2>
              <button type="button" onClick={() => setCatForm(null)} className="text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errMsg && (
              <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                {errMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-neutral-300">Category Name *</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-neutral-300">Display Order</label>
                <input
                  type="number"
                  value={catForm.sort_order}
                  onChange={(e) => setCatForm({ ...catForm, sort_order: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white font-sans"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-neutral-300">Description</label>
              <textarea
                rows={2}
                value={catForm.description}
                onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs text-neutral-300">Category Image URL or Upload</label>
              {catForm.image_url && (
                <div className="w-36 aspect-[16/9] rounded-lg overflow-hidden bg-[#181818]">
                  <FoodImage src={catForm.image_url} alt={catForm.name || 'Category preview'} />
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={catForm.image_url}
                  onChange={(e) => setCatForm({ ...catForm, image_url: e.target.value })}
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
                      const url = await handleImageUpload(f);
                      if (url) setCatForm((prev) => (prev ? { ...prev, image_url: url } : prev));
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={catForm.is_active}
                  onChange={(e) => setCatForm({ ...catForm, is_active: e.target.checked })}
                  className="accent-[#FFD700]"
                />
                Visible on Menu
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={catForm.is_alcoholic}
                  onChange={(e) => setCatForm({ ...catForm, is_alcoholic: e.target.checked })}
                  className="accent-[#FFD700]"
                />
                18+ Alcoholic Category
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setCatForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={uploading} className="px-5 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer disabled:opacity-50">
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
