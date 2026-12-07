import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { formatNaira, useStorefront } from '../../../context/StorefrontContext';
import type { DeliveryZone } from '../../../types';
import { uploadAdminImage } from '../../../lib/uploadAdminImage';

interface EventRow {
  id: number;
  customer_name: string;
  phone: string;
  email: string;
  event_type: string;
  preferred_date: string;
  guest_count: number;
  requirements: string | null;
  status: 'pending' | 'reviewed' | 'confirmed' | 'declined';
  admin_notes: string | null;
  created_at: string;
}

interface MessageRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'replied';
  admin_reply_note: string | null;
  created_at: string;
}

export function SettingsAndOperationsSection({
  mode,
}: {
  mode: 'contact-info' | 'delivery' | 'bank' | 'whatsapp' | 'events' | 'messages' | 'site-settings';
}) {
  const { adminFetch } = useAdminAuth();
  const { reload: reloadStorefront } = useStorefront();

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [zoneForm, setZoneForm] = useState<{
    id?: number;
    name: string;
    fee: string;
    min_order_amount: string;
    estimated_time: string;
    is_active: boolean;
  } | null>(null);

  const [events, setEvents] = useState<EventRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const readError = async (res: Response, fallback: string) => {
    try {
      const json = await res.json();
      return json.error || fallback;
    } catch {
      return fallback;
    }
  };

  const loadData = useCallback(async () => {
    if (mode === 'events') {
      const res = await adminFetch('/api/admin/events');
      if (res.ok) setEvents((await res.json()).events ?? []);
    } else if (mode === 'messages') {
      const res = await adminFetch('/api/admin/messages');
      if (res.ok) setMessages((await res.json()).messages ?? []);
    } else {
      const res = await adminFetch('/api/admin/settings');
      if (res.ok) setSettings((await res.json()).settings ?? {});
      if (mode === 'delivery') {
        const zRes = await adminFetch('/api/admin/delivery-zones');
        if (zRes.ok) setZones((await zRes.json()).zones ?? []);
      }
    }
  }, [adminFetch, mode]);

  useEffect(() => {
    setMsg(null);
    setErrMsg(null);
    void loadData();
  }, [loadData]);

  const saveSettings = async (keysToSave: string[], overrideValues?: Record<string, string>, customMessage?: string) => {
    setErrMsg(null);
    setMsg(null);
    const subset: Record<string, string> = {};
    for (const k of keysToSave) subset[k] = overrideValues?.[k] ?? settings[k] ?? '';
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: subset }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to save settings.'));
      return false;
    }
    setMsg(customMessage || 'Settings saved and updated across the public website.');
    await reloadStorefront();
    return true;
  };

  const saveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneForm) return;
    setErrMsg(null);
    setMsg(null);
    const url = zoneForm.id ? `/api/admin/delivery-zones/${zoneForm.id}` : '/api/admin/delivery-zones';
    const method = zoneForm.id ? 'PUT' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: zoneForm.name,
        fee: zoneForm.fee === '' ? null : Number(zoneForm.fee),
        min_order_amount: Number(zoneForm.min_order_amount || 0),
        estimated_time: zoneForm.estimated_time,
        is_active: zoneForm.is_active,
      }),
    });
    if (!res.ok) {
      setErrMsg(await readError(res, 'Failed to save delivery zone.'));
      return;
    }
    setZoneForm(null);
    setMsg('Delivery zone saved.');
    await loadData();
    await reloadStorefront();
  };

  const uploadLogo = async (file: File) => {
    setErrMsg(null);
    setMsg(null);
    setUploadingLogo(true);
    try {
      const result = await uploadAdminImage(adminFetch, file);
      if (result.url) {
        const nextUrl = result.url;
        setSettings((s) => ({ ...s, logo_url: nextUrl }));
        await saveSettings(['logo_url'], { logo_url: nextUrl }, 'Restaurant logo uploaded and live on public website.');
      } else {
        setErrMsg(result.error || 'Logo upload failed. Please try again.');
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && !zoneForm && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
          {errMsg}
        </div>
      )}

      {mode === 'bank' && (
        <div className="max-w-xl p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h1 className="text-2xl font-bold text-white">Bank Account Settings</h1>
          <p className="text-xs text-neutral-400">
            Customers selecting Bank Transfer at checkout will automatically see these saved account details.
          </p>
          <div className="space-y-3 text-sm">
            <div>
              <label className="text-xs text-neutral-300">Bank Name</label>
              <input
                type="text"
                value={settings.bank_name ?? ''}
                onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                placeholder="e.g. Zenith Bank / Access Bank / Moniepoint"
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Account Name</label>
              <input
                type="text"
                value={settings.bank_account_name ?? ''}
                onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })}
                placeholder="BIG NAME Restaurant, Bar & Event Centre"
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Account Number</label>
              <input
                type="text"
                value={settings.bank_account_number ?? ''}
                onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                placeholder="10-digit NUBAN account number"
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white font-sans"
              />
            </div>
            <button
              type="button"
              onClick={() => saveSettings(['bank_name', 'bank_account_name', 'bank_account_number'])}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Bank Details
            </button>
          </div>
        </div>
      )}

      {(mode === 'whatsapp' || mode === 'contact-info') && (
        <div className="max-w-xl p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h1 className="text-2xl font-bold text-white">
            {mode === 'whatsapp' ? 'WhatsApp & Phone Settings' : 'Contact Information'}
          </h1>
          <p className="text-xs text-neutral-400">
            Changes update the floating WhatsApp icon, checkout order links, header/footer links, and Contact page immediately.
          </p>
          <div className="space-y-3 text-sm">
            <div>
              <label className="text-xs text-neutral-300">WhatsApp Number</label>
              <input
                type="text"
                value={settings.whatsapp_number ?? ''}
                onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })}
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white font-sans"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Calling Phone Number</label>
              <input
                type="text"
                value={settings.calling_number ?? ''}
                onChange={(e) => setSettings({ ...settings, calling_number: e.target.value })}
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white font-sans"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Restaurant Email</label>
              <input
                type="email"
                value={settings.email ?? ''}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                placeholder="info@bignamerestaurant.ng"
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Physical Address</label>
              <input
                type="text"
                value={settings.address ?? ''}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Opening Hours</label>
              <input
                type="text"
                value={settings.opening_hours ?? ''}
                onChange={(e) => setSettings({ ...settings, opening_hours: e.target.value })}
                placeholder="e.g. Mon – Sun: 8:00 AM – 10:30 PM"
                className="w-full mt-1 px-3.5 py-2.5 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                saveSettings(['whatsapp_number', 'calling_number', 'email', 'address', 'opening_hours'])
              }
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Contact Settings
            </button>
          </div>
        </div>
      )}

      {mode === 'delivery' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4 max-w-2xl">
            <h1 className="text-2xl font-bold text-white">Delivery &amp; Pickup Settings</h1>
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.delivery_enabled === 'true'}
                  onChange={(e) =>
                    setSettings({ ...settings, delivery_enabled: e.target.checked ? 'true' : 'false' })
                  }
                  className="accent-[#FFD700]"
                />
                Enable Home / Office Delivery
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.pickup_enabled === 'true'}
                  onChange={(e) =>
                    setSettings({ ...settings, pickup_enabled: e.target.checked ? 'true' : 'false' })
                  }
                  className="accent-[#FFD700]"
                />
                Enable Restaurant Pickup
              </label>
            </div>
            <div className="max-w-xs">
              <label className="text-xs text-neutral-300">Minimum Order Amount (₦)</label>
              <input
                type="number"
                min={0}
                value={settings.min_order_amount ?? '0'}
                onChange={(e) => setSettings({ ...settings, min_order_amount: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-sm text-white font-sans"
              />
            </div>
            <button
              type="button"
              onClick={() => saveSettings(['delivery_enabled', 'pickup_enabled', 'min_order_amount'])}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Fulfillment Settings
            </button>
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Delivery Zones &amp; Fees</h2>
            <button
              type="button"
              onClick={() => {
                setErrMsg(null);
                setMsg(null);
                setZoneForm({
                  name: '',
                  fee: '',
                  min_order_amount: '0',
                  estimated_time: '',
                  is_active: true,
                });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Delivery Zone
            </button>
          </div>

          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-white/10 text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Zone Name</th>
                  <th className="py-3 px-4">Delivery Fee (₦)</th>
                  <th className="py-3 px-4">Estimated Time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {zones.map((z) => (
                  <tr key={z.id}>
                    <td className="py-3 px-4 font-medium text-white">{z.name}</td>
                    <td className="py-3 px-4 font-sans text-[#FFD700]">
                      {z.fee != null ? formatNaira(z.fee) : 'Not set'}
                    </td>
                    <td className="py-3 px-4 text-neutral-400">{z.estimated_time || '—'}</td>
                    <td className="py-3 px-4">{z.is_active === 1 ? 'Active' : 'Disabled'}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setErrMsg(null);
                          setMsg(null);
                          setZoneForm({
                            id: z.id,
                            name: z.name,
                            fee: z.fee != null ? String(z.fee) : '',
                            min_order_amount: String(z.min_order_amount),
                            estimated_time: z.estimated_time,
                            is_active: z.is_active === 1,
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
                          const res = await adminFetch(`/api/admin/delivery-zones/${z.id}`, { method: 'DELETE' });
                          if (!res.ok) {
                            setErrMsg(await readError(res, 'Failed to delete delivery zone.'));
                            return;
                          }
                          setMsg('Delivery zone deleted.');
                          await loadData();
                          await reloadStorefront();
                        }}
                        className="px-2.5 py-1 rounded bg-red-600/20 text-red-300 text-xs cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {zoneForm && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
              <form onSubmit={saveZone} className="bg-[#111111] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-3">
                <h3 className="font-bold text-white">{zoneForm.id ? 'Edit Delivery Zone' : 'Add Delivery Zone'}</h3>
                {errMsg && (
                  <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
                    {errMsg}
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Zone Name (e.g. ESUT Campus)"
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Delivery Fee in ₦ (optional)"
                  value={zoneForm.fee}
                  onChange={(e) => setZoneForm({ ...zoneForm, fee: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white font-sans"
                />
                <input
                  type="text"
                  placeholder="Estimated delivery time (e.g. 25–40 mins)"
                  value={zoneForm.estimated_time}
                  onChange={(e) => setZoneForm({ ...zoneForm, estimated_time: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={zoneForm.is_active}
                    onChange={(e) => setZoneForm({ ...zoneForm, is_active: e.target.checked })}
                    className="accent-[#FFD700]"
                  />
                  Active Zone
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setZoneForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer">
                    Save Zone
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {mode === 'events' && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold text-white">Event Centre Enquiries</h1>
          {events.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#111111] border border-white/10 text-center text-sm text-neutral-400">
              No event enquiries submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div key={ev.id} className="p-5 rounded-xl bg-[#111111] border border-white/10 space-y-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="text-xs text-[#FFD700] font-semibold">{ev.event_type}</span>
                      <h3 className="text-base font-bold text-white">
                        {ev.customer_name} · {ev.guest_count} guests
                      </h3>
                      <div className="text-xs text-neutral-400">
                        Preferred Date: <strong className="text-white">{ev.preferred_date}</strong> · {ev.phone} · {ev.email}
                      </div>
                    </div>
                    <select
                      value={ev.status}
                      onChange={async (e) => {
                        setErrMsg(null);
                        setMsg(null);
                        const res = await adminFetch(`/api/admin/events/${ev.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ status: e.target.value, admin_notes: ev.admin_notes || '' }),
                        });
                        if (!res.ok) {
                          setErrMsg(await readError(res, 'Failed to update event enquiry status.'));
                          return;
                        }
                        setMsg('Event enquiry status updated.');
                        await loadData();
                      }}
                      className="px-3 py-1.5 rounded bg-[#080808] border border-white/15 text-xs text-white h-fit"
                    >
                      <option value="pending">Pending Review</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="declined">Declined</option>
                    </select>
                  </div>
                  {ev.requirements && <p className="text-xs text-neutral-300">{ev.requirements}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'messages' && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold text-white">Contact Form Messages</h1>
          {messages.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#111111] border border-white/10 text-center text-sm text-neutral-400">
              No customer contact messages yet.
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((m) => (
                <div key={m.id} className="p-5 rounded-xl bg-[#111111] border border-white/10 space-y-2">
                  <div className="flex justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-white text-sm">{m.subject}</h3>
                      <div className="text-xs text-neutral-400">
                        From {m.name} ({m.email}
                        {m.phone ? ` · ${m.phone}` : ''}) · {new Date(m.created_at).toLocaleString('en-NG')}
                      </div>
                    </div>
                    <select
                      value={m.status}
                      onChange={async (e) => {
                        setErrMsg(null);
                        setMsg(null);
                        const res = await adminFetch(`/api/admin/messages/${m.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ status: e.target.value, admin_reply_note: m.admin_reply_note || '' }),
                        });
                        if (!res.ok) {
                          setErrMsg(await readError(res, 'Failed to update message status.'));
                          return;
                        }
                        setMsg('Message status updated.');
                        await loadData();
                      }}
                      className="px-3 py-1 rounded bg-[#080808] border border-white/15 text-xs text-white h-fit"
                    >
                      <option value="unread">Unread</option>
                      <option value="read">Read</option>
                      <option value="replied">Replied</option>
                    </select>
                  </div>
                  <p className="text-sm text-neutral-300">{m.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'site-settings' && (
        <div className="max-w-2xl p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h1 className="text-2xl font-bold text-white">Website &amp; Social Settings</h1>
          <div className="space-y-3 text-sm">
            <div>
              <label className="text-xs text-neutral-300">Restaurant Logo URL (Upload to Replace)</label>
              {settings.logo_url && (
                <div className="mt-2 mb-2 inline-flex items-center justify-center p-2 rounded-lg bg-[#080808] border border-white/10">
                  <img src={settings.logo_url} alt="Restaurant Logo Preview" className="h-12 w-auto object-contain" />
                </div>
              )}
              <div className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={settings.logo_url ?? ''}
                  onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-xs text-white"
                />
                <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white/10 text-xs cursor-pointer hover:bg-[#FFD700] hover:text-[#080808]">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Uploading...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploadingLogo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void uploadLogo(f);
                    }}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="text-xs text-neutral-300">Age Restriction Notice (Alcoholic Drinks)</label>
              <input
                type="text"
                value={settings.age_restriction_notice ?? ''}
                onChange={(e) => setSettings({ ...settings, age_restriction_notice: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-neutral-300">Facebook URL</label>
                <input
                  type="url"
                  value={settings.facebook_url ?? ''}
                  onChange={(e) => setSettings({ ...settings, facebook_url: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-white text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-300">Instagram URL</label>
                <input
                  type="url"
                  value={settings.instagram_url ?? ''}
                  onChange={(e) => setSettings({ ...settings, instagram_url: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-white text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-300">X (Twitter) URL</label>
                <input
                  type="url"
                  value={settings.twitter_url ?? ''}
                  onChange={(e) => setSettings({ ...settings, twitter_url: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-white text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-300">TikTok URL</label>
                <input
                  type="url"
                  value={settings.tiktok_url ?? ''}
                  onChange={(e) => setSettings({ ...settings, tiktok_url: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-lg bg-[#080808] border border-white/15 text-white text-xs"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                saveSettings([
                  'logo_url',
                  'age_restriction_notice',
                  'facebook_url',
                  'instagram_url',
                  'twitter_url',
                  'tiktok_url',
                ])
              }
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Website Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
