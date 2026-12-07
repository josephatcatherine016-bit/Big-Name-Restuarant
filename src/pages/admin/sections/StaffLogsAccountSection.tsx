import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';

interface StaffRow {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role_id: number;
  role_name: string;
  is_active: number;
}

interface RoleRow {
  id: number;
  name: string;
}

interface LogRow {
  id: number;
  actor_username: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  created_at: string;
}

export function StaffLogsAccountSection({ mode }: { mode: 'staff' | 'logs' | 'account' }) {
  const { user, adminFetch } = useAdminAuth();

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [staffForm, setStaffForm] = useState<{
    username: string;
    full_name: string;
    email: string;
    phone: string;
    password: string;
    role_id: string;
  } | null>(null);

  const [logs, setLogs] = useState<LogRow[]>([]);

  // Own account settings
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setErrMsg(null);
    if (mode === 'staff') {
      const res = await adminFetch('/api/admin/staff');
      if (res.ok) {
        const json = await res.json();
        setStaff(json.staff ?? []);
        setRoles(json.roles ?? []);
      } else if (res.status === 403) {
        setErrMsg('Only Super Admin accounts can manage staff and roles.');
      }
    } else if (mode === 'logs') {
      const res = await adminFetch('/api/admin/activity-logs');
      if (res.ok) setLogs((await res.json()).logs ?? []);
    }
  }, [adminFetch, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm) return;
    setErrMsg(null);
    const res = await adminFetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...staffForm, role_id: Number(staffForm.role_id) }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Could not add staff.');
      return;
    }
    setStaffForm(null);
    setMsg('Staff member added.');
    await loadData();
  };

  const saveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    const res = await adminFetch('/api/admin/account', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: fullName,
        email,
        phone,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Unable to update account.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setMsg(json.message);
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">{errMsg}</div>
      )}

      {mode === 'staff' && (
        <>
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-white">Staff &amp; Role Management</h1>
              <p className="text-xs text-neutral-400 mt-1">Manage authorized staff accounts and assign permissions.</p>
            </div>
            {roles.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStaffForm({
                    username: '',
                    full_name: '',
                    email: '',
                    phone: '',
                    password: '',
                    role_id: String(roles[1]?.id ?? roles[0].id),
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Staff Account
              </button>
            )}
          </div>

          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-white/10 text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {staff.map((st) => (
                  <tr key={st.id}>
                    <td className="py-3 px-4 font-sans text-[#FFD700]">{st.username}</td>
                    <td className="py-3 px-4 text-white">{st.full_name}</td>
                    <td className="py-3 px-4 text-neutral-300">{st.role_name}</td>
                    <td className="py-3 px-4">{st.is_active === 1 ? 'Active' : 'Disabled'}</td>
                    <td className="py-3 px-4 text-right">
                      {st.id !== user?.id && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/staff/${st.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                full_name: st.full_name,
                                email: st.email,
                                phone: st.phone,
                                role_id: st.role_id,
                                is_active: st.is_active !== 1,
                              }),
                            });
                            await loadData();
                          }}
                          className="px-3 py-1 rounded bg-white/10 text-xs cursor-pointer"
                        >
                          {st.is_active === 1 ? 'Disable' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {staffForm && (
            <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
              <form onSubmit={createStaff} className="bg-[#111111] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-3">
                <h3 className="font-bold text-white">Add Staff Member</h3>
                <input
                  type="text"
                  required
                  placeholder="Username"
                  value={staffForm.username}
                  onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={staffForm.full_name}
                  onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <input
                  type="email"
                  placeholder="Email (required when Supabase Auth is active)"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <select
                  value={staffForm.role_id}
                  onChange={(e) => setStaffForm({ ...staffForm, role_id: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Temporary Password (min 8 chars)"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#080808] border border-white/15 text-sm text-white"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setStaffForm(null)} className="px-4 py-2 rounded border border-white/15 text-xs cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer">
                    Create Staff
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {mode === 'logs' && (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold text-white">Activity Audit Logs</h1>
          <div className="bg-[#111111] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-sans text-neutral-400">{new Date(l.created_at).toLocaleString('en-NG')}</td>
                    <td className="py-2.5 px-4 text-white font-semibold">{l.actor_username}</td>
                    <td className="py-2.5 px-4 font-sans text-[#FFD700]">{l.action}</td>
                    <td className="py-2.5 px-4 text-neutral-300">
                      {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-neutral-400">{l.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'account' && (
        <form onSubmit={saveAccount} className="max-w-lg p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h1 className="text-2xl font-bold text-white">Account Settings</h1>
          <div className="space-y-3 text-sm">
            <div>
              <label className="text-xs text-neutral-300">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full mt-1 px-3.5 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full mt-1 px-3.5 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-300">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full mt-1 px-3.5 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="text-xs font-semibold text-[#FFD700]">Change Password (Optional)</div>
              <input
                type="password"
                placeholder="Current Password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
              <input
                type="password"
                minLength={8}
                placeholder="New Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#080808] border border-white/15 text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Account Changes
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
