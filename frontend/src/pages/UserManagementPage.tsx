import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, Search, Shield, ShieldOff, Users, AlertTriangle } from 'lucide-react';
import { useData } from '../context/DataContext';
import {
  listAdminUsers,
  patchAdminUserRole,
  patchAdminUserStatus,
  type AdminUserItem,
  type AdminUsersResponse,
} from '../lib/api';
import { GlassPanel } from '../components/GlassEffects';

const ALL_DB_ROLES = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'DISPATCHER', label: 'Dispatcher' },
  { value: 'HOSPITAL_STAFF', label: 'Hospital Staff' },
  { value: 'DOCTOR', label: 'Doctor' },
  { value: 'PARAMEDIC', label: 'Paramedic' },
  { value: 'VIEWER', label: 'Viewer (Read-Only)' },
] as const;

const ROLE_BADGE_CLASS: Record<string, string> = {
  ADMIN: 'bg-purple-500/15 text-purple-800 border-purple-400/30',
  DISPATCHER: 'bg-indigo-500/12 text-indigo-800 border-indigo-400/30',
  HOSPITAL_STAFF: 'bg-pink-500/12 text-pink-800 border-pink-400/30',
  DOCTOR: 'bg-rose-500/12 text-rose-800 border-rose-400/30',
  PARAMEDIC: 'bg-amber-500/15 text-amber-900 border-amber-400/30',
  VIEWER: 'bg-slate-500/12 text-slate-700 border-slate-400/30',
};

function fmtUtc(iso: string | null): string {
  if (!iso) return 'Never';
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

export const UserManagementPage: React.FC = () => {
  const { authSession, report } = useData();
  const currentUserId = authSession?.user.user_id ?? null;
  const hospitalCodes = (report?.hospitals ?? [])
    .map((h) => h.profile.hospital_id)
    .sort((a, b) => a.localeCompare(b));

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [data, setData] = useState<AdminUsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminUsers({
        search,
        role: roleFilter,
        isActive: statusFilter === 'ALL' ? null : statusFilter === 'ACTIVE',
        limit: 150,
        offset: 0,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadUsers]);

  const handleRoleChange = async (user: AdminUserItem, nextRole: string, hospitalCode?: string | null) => {
    if (user.id === currentUserId) return;
    if (nextRole === user.db_role && hospitalCode === undefined) return;
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const res = await patchAdminUserRole(user.id, nextRole, hospitalCode);
      setNotice(
        `Updated ${user.full_name} to ${res.user.db_role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}` +
          (res.user.hospital_code ? ` · Hospital: ${res.user.hospital_code}` : '.')
      );
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusToggle = async (user: AdminUserItem) => {
    if (user.id === currentUserId) return;
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const nextActive = !user.is_active;
      await patchAdminUserStatus(user.id, nextActive);
      setNotice(`${user.full_name}'s account is now ${nextActive ? 'active' : 'deactivated'}.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyId(null);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#241931] inline-flex items-center gap-2.5">
            <Users className="w-7 h-7 text-[#7c5cd6]" />
            User Management
          </h1>
          <p className="text-sm text-[#564666] mt-1">
            Assign staff roles and control account access. New accounts always start as Read-Only Viewer.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-white/75 hover:bg-white text-xs font-semibold text-[#4a3a5c] border border-white/95 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Users
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Users', value: summary?.total_users ?? '—', accent: 'text-[#241931]' },
          { label: 'Active', value: summary?.active_users ?? '—', accent: 'text-emerald-700' },
          { label: 'Inactive', value: summary?.inactive_users ?? '—', accent: 'text-rose-700' },
          { label: 'Admins', value: summary?.admin_count ?? '—', accent: 'text-purple-700' },
          { label: 'Viewers', value: summary?.viewer_count ?? '—', accent: 'text-slate-700' },
        ].map((kpi) => (
          <GlassPanel key={kpi.label} variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-center">
            <div className={`text-2xl font-extrabold ${kpi.accent}`}>{kpi.value}</div>
            <div className="text-[11px] font-semibold text-[#6d5b80] mt-0.5">{kpi.label}</div>
          </GlassPanel>
        ))}
      </div>

      {/* Filters */}
      <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-4">
        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="relative">
            <Search className="w-4 h-4 text-[#a78bfa] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email…"
              className="w-full rounded-xl bg-white/85 border border-white/95 pl-9 pr-3 py-2 text-[#241931]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl bg-white/85 border border-white/95 px-3 py-2 text-[#241931]"
          >
            <option value="ALL">All Roles</option>
            {ALL_DB_ROLES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            className="rounded-xl bg-white/85 border border-white/95 px-3 py-2 text-[#241931]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
      </GlassPanel>

      {error && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Users Table */}
      <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-5 overflow-hidden">
        {loading && !data ? (
          <div className="py-10 text-center text-sm text-[#5b3cc4] inline-flex items-center justify-center gap-2 w-full">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading registered users…
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#6d5b80]">
            No users match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto medora-scroll pb-1">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-purple-900/10 text-[10px] font-bold uppercase tracking-wider text-[#6d5b80]">
                  <th className="py-2.5 pr-3">User</th>
                  <th className="py-2.5 px-2">Email</th>
                  <th className="py-2.5 px-2">Provider</th>
                  <th className="py-2.5 px-2">Role</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 px-2">Last Login</th>
                  <th className="py-2.5 pl-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-900/6 text-[#241931]">
                {data.items.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const isBusy = busyId === u.id;
                  return (
                    <tr key={u.id} className={isSelf ? 'bg-[#a78bfa]/8' : ''}>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {u.avatar_url ? (
                            <img
                              src={u.avatar_url}
                              alt={u.full_name}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover border border-white"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-[#a78bfa]/20 text-[#5b3cc4] font-bold text-[10px] flex items-center justify-center">
                              {(u.full_name || u.email).slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold">
                              {u.full_name} {isSelf && <span className="text-[10px] text-[#7c5cd6]">(You)</span>}
                            </div>
                            {u.hospital_code && (
                              <div className="text-[10px] text-[#7a688d]">Hospital: {u.hospital_code}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-[#4a3a5c] whitespace-nowrap">{u.email}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full bg-white/80 border border-white/95 text-[10px] font-semibold capitalize">
                          {u.auth_provider}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={u.db_role}
                            disabled={isSelf || isBusy}
                            title={isSelf ? 'You cannot change your own role.' : 'Assign role'}
                            onChange={(e) => void handleRoleChange(u, e.target.value)}
                            className={`rounded-xl border px-2 py-1 text-[11px] font-semibold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                              ROLE_BADGE_CLASS[u.db_role] ?? 'bg-white/80 border-white/95'
                            }`}
                          >
                            {ALL_DB_ROLES.map((r) => (
                              <option key={r.value} value={r.value}>{r.label}</option>
                            ))}
                          </select>
                          {(['HOSPITAL_STAFF', 'DOCTOR', 'PARAMEDIC'].includes(u.db_role)) && hospitalCodes.length > 0 && (
                            <select
                              value={u.hospital_code ?? ''}
                              disabled={isSelf || isBusy}
                              title="Assign hospital"
                              onChange={(e) => void handleRoleChange(u, u.db_role, e.target.value || null)}
                              className="rounded-xl border border-white/95 bg-white/85 px-1.5 py-1 text-[10px] font-semibold text-[#4a3a5c] disabled:opacity-50 cursor-pointer"
                            >
                              <option value="">No hospital</option>
                              {hospitalCodes.map((hc) => (
                                <option key={hc} value={hc}>{hc}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.is_active ? 'bg-emerald-500/15 text-emerald-700' : 'bg-rose-500/15 text-rose-700'
                          }`}
                        >
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-[#564666] whitespace-nowrap">
                        {fmtUtc(u.last_login_at)}
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          title={isSelf ? 'You cannot deactivate your own account.' : u.is_active ? 'Deactivate account' : 'Activate account'}
                          onClick={() => void handleStatusToggle(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition ${
                            u.is_active
                              ? 'bg-rose-500/12 text-rose-700 hover:bg-rose-500/20'
                              : 'bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : u.is_active ? (
                            <ShieldOff className="w-3 h-3" />
                          ) : (
                            <Shield className="w-3 h-3" />
                          )}
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-3 text-[11px] text-[#6d5b80]">
              Showing {data.items.length} of {data.total} registered users.
            </div>
          </div>
        )}
      </GlassPanel>
    </div>
  );
};
