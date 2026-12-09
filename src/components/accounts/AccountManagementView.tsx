import React, { useState, useEffect, useCallback } from 'react';
import { useFleet } from '../../context/FleetContext';
import { UserAccount, UserRole, UserPermissions } from '../../types';
import { apiGet, apiPost } from '../../lib/supabase';
import {
  UserPlus,
  Edit2,
  Trash2,
  X,
  Lock,
  Shield,
  Mail,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckSquare,
  Square,
  Clock,
  KeyRound,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
} from 'lucide-react';

interface CoowDailyCredentials {
  id: string;
  username: string;
  password: string;
  createdAt: string;
  expiresAt: string;
  isExpired?: boolean;
}

function formatRemainingTime(expiresAt: string, nowMs: number): { label: string; expired: boolean } {
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs) || nowMs >= expMs) {
    return { label: 'Expired — generate new credentials', expired: true };
  }
  const diffSec = Math.floor((expMs - nowMs) / 1000);
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return { label: `${hrs}h ${String(mins).padStart(2, '0')}m remaining`, expired: false };
}

export const AccountManagementView: React.FC<{ onOpenLogin: () => void }> = ({ onOpenLogin }) => {
  const {
    users,
    createUserAccount,
    updateUserAccount,
    deleteUserAccount,
    isAdmin,
    currentUser,
    showSyncNotification,
  } = useFleet();

  // COOW Daily 24h temporary credentials state (visible directly to signed-in accounts)
  const [coowPass, setCoowPass] = useState<CoowDailyCredentials | null>(null);
  const [coowLoading, setCoowLoading] = useState(false);
  const [coowGenerating, setCoowGenerating] = useState(false);
  const [coowSessionExpired, setCoowSessionExpired] = useState(false);
  const [coowError, setCoowError] = useState<string | null>(null);
  const [showCoowPassword, setShowCoowPassword] = useState(true);
  const [copiedField, setCopiedField] = useState<'username' | 'password' | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);

  const [title, setTitle] = useState('Officer On Watch');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('fleet_officer');
  
  const [permissions, setPermissions] = useState<UserPermissions>({
    canAddCalendarEvents: true,
    canUploadMemos: true,
    canPostAnnouncements: true,
    canEditDuties: true,
    canEditDailyActivities: true,
    canConductMustering: true,
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCoowDailyPass = useCallback(async () => {
    if (!currentUser) return;
    setCoowLoading(true);
    setCoowError(null);
    const res = await apiGet<CoowDailyCredentials>('coow-daily');
    setCoowLoading(false);
    if (res.status === 401) {
      setCoowSessionExpired(true);
      setCoowPass(null);
      return;
    }
    if (res.error || !res.data) {
      setCoowError(res.error || 'Could not load COOW Daily temporary credentials.');
      return;
    }
    setCoowSessionExpired(false);
    setCoowPass(res.data);
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      loadCoowDailyPass();
    }
  }, [currentUser, loadCoowDailyPass]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleGenerateCoowDaily = async () => {
    if (!isAdmin) return;
    setCoowGenerating(true);
    setCoowError(null);
    const res = await apiPost<CoowDailyCredentials>('coow-daily/generate', {});
    setCoowGenerating(false);
    if (res.status === 401) {
      setCoowSessionExpired(true);
      return;
    }
    if (res.error || !res.data) {
      setCoowError(res.error || 'Failed to generate new COOW Daily credentials.');
      return;
    }
    setCoowPass(res.data);
    setShowCoowPassword(true);
    showSyncNotification('✓ New 24-hour COOW Daily temporary username & password generated!');
  };

  const copyToClipboard = async (field: 'username' | 'password', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  if (!currentUser) {
    return (
      <div className="py-20 text-center max-w-md mx-auto space-y-4">
        <div className="w-14 h-14 bg-white/12 backdrop-blur-2xl border border-white/25 rounded-3xl flex items-center justify-center text-blue-300 mx-auto shadow-md">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-white tracking-tight">Account Required</h2>
        <p className="text-xs text-white/70 leading-relaxed">
          Accounts and COOW Daily credentials are restricted to signed-in users. Cadets browse in read-only mode without accounts.
        </p>
        <button
          onClick={onOpenLogin}
          className="mt-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full shadow-[0_4px_16px_rgba(37,99,235,0.4)] border border-blue-400/30 transition-all inline-block cursor-pointer"
        >
          Officer / Admin Login
        </button>
      </div>
    );
  }

  const allSelected =
    permissions.canAddCalendarEvents &&
    permissions.canUploadMemos &&
    permissions.canPostAnnouncements &&
    permissions.canEditDuties &&
    permissions.canEditDailyActivities &&
    permissions.canConductMustering;

  const toggleSelectAll = () => {
    const nextState = !allSelected;
    setPermissions({
      canAddCalendarEvents: nextState,
      canUploadMemos: nextState,
      canPostAnnouncements: nextState,
      canEditDuties: nextState,
      canEditDailyActivities: nextState,
      canConductMustering: nextState,
    });
  };

  const togglePermission = (key: keyof UserPermissions) => {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setTitle('Officer On Watch');
    setEmail('');
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setFullName('');
    setRole('fleet_officer');
    setPermissions({
      canAddCalendarEvents: true,
      canUploadMemos: true,
      canPostAnnouncements: true,
      canEditDuties: true,
      canEditDailyActivities: true,
      canConductMustering: true,
    });
    setErrorMsg(null);
    setIsCreateOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    setEditingUser(user);
    setTitle(user.title || user.rank || 'Officer On Watch');
    setEmail(user.email || `${user.username}@fleet.ops`);
    setUsername(user.username);
    setPassword('');
    setShowPassword(false);
    setFullName(user.fullName);
    setRole(user.role);
    setPermissions(
      user.permissions || {
        canAddCalendarEvents: true,
        canUploadMemos: true,
        canPostAnnouncements: true,
        canEditDuties: true,
        canEditDailyActivities: true,
        canConductMustering: true,
      }
    );
    setErrorMsg(null);
    setIsCreateOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanTitle = title.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanTitle) {
      setErrorMsg('Title / Duty Rank is required.');
      return;
    }

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('A valid email address is required.');
      return;
    }

    if (!editingUser && (!cleanPassword || cleanPassword.length < 6)) {
      setErrorMsg('Please set a password (minimum 6 characters) for the new user.');
      return;
    }

    if (editingUser && cleanPassword && cleanPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }

    const cleanFullName = fullName.trim() || cleanTitle;
    const cleanUsername = username.trim() || cleanEmail.split('@')[0].replace(/[^a-z0-9_-]/g, '_');

    setIsSubmitting(true);
    if (editingUser) {
      await updateUserAccount(editingUser.id, {
        title: cleanTitle,
        rank: cleanTitle,
        email: cleanEmail,
        fullName: cleanFullName,
        role,
        permissions,
        ...(cleanPassword ? { password: cleanPassword } : {}),
      });
      setIsSubmitting(false);
      setIsCreateOpen(false);
    } else {
      const res = await createUserAccount({
        title: cleanTitle,
        rank: cleanTitle,
        email: cleanEmail,
        username: cleanUsername,
        password: cleanPassword,
        fullName: cleanFullName,
        role,
        isActive: true,
        permissions,
      });
      setIsSubmitting(false);

      if (res.success) {
        setIsCreateOpen(false);
      } else {
        setErrorMsg(res.error || 'Failed to create user account.');
      }
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto text-white">
      {/* Title with Glassmorphism */}
      <div className="p-6 sm:p-7 bg-white/12 backdrop-blur-2xl rounded-3xl border border-white/25 shadow-[0_15px_40px_rgba(0,0,0,0.25)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-medium mb-2.5 backdrop-blur-md">
            <Shield className="w-3.5 h-3.5" />
            <span>{isAdmin ? 'Administrator Control Center' : 'Authorized Account Access'}</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {isAdmin ? 'Account Management' : 'Accounts · COOW Daily Access'}
          </h1>
          <p className="text-xs text-white/70 mt-1 max-w-lg">
            {isAdmin
              ? 'Add and manage Fleet Officers, assign specific function permissions, and view or rotate COOW Daily 24-hour credentials.'
              : 'View active COOW Daily temporary 24-hour login credentials. Only Administrators can add or edit permanent user accounts.'}
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={openCreateModal}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full flex items-center gap-2 transition-all duration-200 shadow-[0_4px_16px_rgba(37,99,235,0.4)] border border-blue-400/30 cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" />
            <span>+ Add User</span>
          </button>
        )}
      </div>

      {/* COOW Daily 24h Temporary Access Card (Visible to ALL signed-in accounts) */}
      <div className="p-5 sm:p-6 bg-white/12 backdrop-blur-2xl rounded-3xl border border-amber-400/35 shadow-[0_15px_40px_rgba(0,0,0,0.25)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/15 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
                <Clock className="w-3 h-3" />
                <span>24-Hour Temporary Access</span>
              </span>
              {coowPass && (() => {
                const status = formatRemainingTime(coowPass.expiresAt, nowTick);
                return (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      status.expired
                        ? 'bg-red-500/20 text-red-200 border-red-400/40'
                        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    }`}
                  >
                    {status.label}
                  </span>
                );
              })()}
            </div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-300" />
              <span>COOW Daily</span>
            </h2>
            <p className="text-xs text-white/70 mt-0.5">
              Temporary username &amp; password valid for 24 hours only. Visible to all authorized accounts.{' '}
              <span className="text-amber-200 font-semibold">
                Permissions: Edit Daily Activities &amp; Announcements only.
              </span>
            </p>
          </div>

          {isAdmin && !coowSessionExpired && (
            <button
              type="button"
              onClick={handleGenerateCoowDaily}
              disabled={coowGenerating || coowLoading}
              className="px-4 py-2 bg-amber-500/25 hover:bg-amber-500/35 disabled:opacity-50 text-amber-100 text-xs font-semibold rounded-full flex items-center gap-1.5 border border-amber-400/40 transition-all cursor-pointer self-start sm:self-auto shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${coowGenerating ? 'animate-spin' : ''}`} />
              <span>{coowGenerating ? 'Generating...' : 'Generate New 24h Credentials'}</span>
            </button>
          )}
        </div>

        {coowError && (
          <div className="p-3 bg-red-500/20 border border-red-400/30 rounded-2xl text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-300" />
            <span>{coowError}</span>
          </div>
        )}

        {coowSessionExpired ? (
          <div className="p-4 rounded-2xl bg-black/25 border border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-white/80 font-medium">
              Your session expired or the server restarted. Sign in again to refresh your account session and view COOW Daily.
            </p>
            <button
              type="button"
              onClick={onOpenLogin}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-full border border-blue-400/30 transition-all cursor-pointer shrink-0 self-start sm:self-auto"
            >
              Sign In to Refresh
            </button>
          </div>
        ) : coowLoading ? (
          <div className="py-4 text-xs text-white/60 font-mono">Loading COOW Daily 24-hour credentials...</div>
        ) : coowPass ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-black/25 border border-white/15 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-white/60">
                Temporary Username (24h)
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm text-blue-200 select-all break-all">
                  {coowPass.username}
                </span>
                <button
                  type="button"
                  onClick={() => copyToClipboard('username', coowPass.username)}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] text-white/80 hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedField === 'username' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-300" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/25 border border-white/15 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-white/60">
                Temporary Password (24h)
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm text-amber-200 select-all break-all">
                  {showCoowPassword ? coowPass.password : '••••••••••'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCoowPassword((prev) => !prev)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white/75 hover:text-white cursor-pointer"
                    aria-label={showCoowPassword ? 'Hide temporary password' : 'Show temporary password'}
                  >
                    {showCoowPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('password', coowPass.password)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] text-white/80 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'password' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/60 px-1 font-mono">
              <span>Expires: {new Date(coowPass.expiresAt).toLocaleString()}</span>
              <span>Access: Daily Activities · Announcements</span>
            </div>
          </div>
        ) : null}
      </div>

      {isAdmin && (
        <>
          {/* Rounded Glass Table */}
          <div className="rounded-3xl bg-white/12 backdrop-blur-2xl border border-white/25 shadow-[0_15px_40px_rgba(0,0,0,0.25)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/15 bg-black/25 text-white/70 font-mono text-[11px] uppercase tracking-wider">
                  <th className="py-3.5 px-5 font-bold">Title &amp; Name</th>
                  <th className="py-3.5 px-4 font-bold">Email Address</th>
                  <th className="py-3.5 px-4 font-bold">Role &amp; Permissions</th>
                  <th className="py-3.5 px-5 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {users
                  .filter((u) => u.id !== 'usr-coow-daily' && !u.isTemporary)
                  .map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const p = u.permissions;

                  return (
                    <tr key={u.id} className="hover:bg-white/10 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-white text-xs flex items-center gap-1.5">
                          <span>{u.title || u.rank || 'Officer On Watch'}</span>
                          {isSelf && (
                            <span className="text-[10px] text-blue-200 bg-blue-500/25 border border-blue-400/30 px-2 py-0.5 rounded-full font-medium">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-white/70 font-medium">{u.fullName}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-blue-300">
                        <div className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-white/50 shrink-0" />
                          <span>{u.email || `${u.username}@fleet.ops`}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border backdrop-blur-md inline-block ${
                                u.role === 'admin'
                                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                                  : 'bg-blue-500/20 text-blue-200 border-blue-400/40'
                              }`}
                            >
                              {u.role.replace('_', ' ')}
                            </span>
                            {u.hasPassword && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
                                <Lock className="w-2.5 h-2.5" />
                                <span>Password Set</span>
                              </span>
                            )}
                          </div>

                          {u.role !== 'admin' && (
                            <div className="flex flex-wrap gap-1">
                              {(!p || p.canAddCalendarEvents !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Calendar</span>
                              )}
                              {(!p || p.canUploadMemos !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Memos</span>
                              )}
                              {(!p || p.canPostAnnouncements !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Announce</span>
                              )}
                              {(!p || p.canEditDuties !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Duties</span>
                              )}
                              {(!p || p.canEditDailyActivities !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Activities</span>
                              )}
                              {(!p || p.canConductMustering !== false) && (
                                <span className="text-[9px] bg-white/10 text-white/80 px-1.5 py-0.5 rounded border border-white/15">Muster</span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEditModal(u)}
                            className="p-2 text-white/70 hover:text-white rounded-full bg-white/10 hover:bg-white/20 border border-white/20 transition-colors cursor-pointer"
                            title="Edit User & Permissions"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {!isSelf && (
                            <button
                              onClick={async () => {
                                if (confirm(`Remove user ${u.fullName} (${u.email || u.username})?`)) {
                                  await deleteUserAccount(u.id);
                                }
                              }}
                              className="p-2 text-white/50 hover:text-red-300 rounded-full bg-white/10 hover:bg-red-500/20 border border-white/20 transition-colors cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              </table>
            </div>
          </div>

          {/* CREATE / EDIT ACCOUNT MODAL */}
          {isCreateOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xl animate-in fade-in duration-200">
              <div className="relative w-full max-w-lg bg-slate-900/90 backdrop-blur-3xl rounded-3xl border border-white/25 shadow-[0_25px_60px_rgba(0,0,0,0.6)] p-6 sm:p-7 text-white max-h-[90vh] overflow-y-auto">
                <button
                  onClick={() => setIsCreateOpen(false)}
                  className="absolute top-6 right-6 text-white/60 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                <h2 className="text-lg font-bold text-white mb-1">
                  {editingUser ? `Edit ${editingUser.fullName}` : 'Add Authorized User'}
                </h2>
                <p className="text-xs text-white/60 mb-4">
                  Set title, registered officer email, and grant specific function permissions.
                </p>

                {errorMsg && (
                  <div className="mb-3 p-3 bg-red-500/20 border border-red-400/30 text-red-200 rounded-2xl text-xs backdrop-blur-md">
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
                  <div>
                    <label className="block text-white/80 font-semibold mb-1.5">
                      Title / Duty Rank *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Officer On Watch or Fleet Operations Officer"
                      className="w-full px-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-blue-400 focus:bg-white/15 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-white/80 font-semibold mb-1.5 flex items-center justify-between">
                      <span>Email Address *</span>
                      <span className="text-[10px] text-blue-300 font-normal">Officer login key</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-white/40 absolute left-3.5 top-3" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. officer@fleet.ops"
                        className="w-full pl-10 pr-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white font-mono placeholder-white/40 focus:outline-none focus:border-blue-400 focus:bg-white/15 transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-white/80 font-semibold mb-1.5 flex items-center justify-between">
                      <span>{editingUser ? 'New Password (Optional)' : 'Account Password *'}</span>
                      <span className="text-[10px] text-blue-300 font-normal">Saved to Supabase</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-white/40 absolute left-3.5 top-3" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={!editingUser}
                        minLength={editingUser && !password ? undefined : 6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          editingUser
                            ? 'Leave blank to keep current password'
                            : 'Set password (min. 6 characters)'
                        }
                        autoComplete="new-password"
                        className="w-full pl-10 pr-10 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white font-mono placeholder-white/40 focus:outline-none focus:border-blue-400 focus:bg-white/15 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-2.5 text-white/50 hover:text-white p-0.5 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-white/80 font-semibold mb-1.5">Full Name</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. LT. DANIEL MARQUEZ (defaults to Title if empty)"
                      className="w-full px-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-blue-400 focus:bg-white/15 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-white/80 font-semibold mb-1.5">Role *</label>
                    <select
                      value={role}
                      onChange={(e: any) => setRole(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-800 text-white border border-white/20 rounded-xl focus:outline-none focus:border-blue-400 transition-all"
                    >
                      <option value="fleet_officer" className="bg-slate-900 text-white">
                        Fleet Officer (Custom function permissions below)
                      </option>
                      <option value="admin" className="bg-slate-900 text-white">
                        Admin (Full System Control &amp; User Management)
                      </option>
                    </select>
                  </div>

                  {/* Function Checkboxes Section */}
                  {role !== 'admin' && (
                    <div className="p-4 bg-white/10 rounded-2xl border border-white/15 space-y-3 backdrop-blur-md">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <div className="flex items-center gap-2 text-blue-200 font-bold">
                          <ShieldCheck className="w-4 h-4 text-blue-400" />
                          <span>Select Authorized Functions</span>
                        </div>

                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className="flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-white transition-colors cursor-pointer bg-blue-500/20 px-2.5 py-1 rounded-lg border border-blue-400/30"
                        >
                          {allSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                          <span>{allSelected ? 'Deselect All' : 'Select All / Full Access'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canAddCalendarEvents}
                            onChange={() => togglePermission('canAddCalendarEvents')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Add Calendar Events</span>
                        </label>

                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canUploadMemos}
                            onChange={() => togglePermission('canUploadMemos')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Upload Memos</span>
                        </label>

                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canPostAnnouncements}
                            onChange={() => togglePermission('canPostAnnouncements')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Post Announcements</span>
                        </label>

                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canEditDuties}
                            onChange={() => togglePermission('canEditDuties')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Edit Fleet Duties</span>
                        </label>

                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canEditDailyActivities}
                            onChange={() => togglePermission('canEditDailyActivities')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Edit Daily Activities</span>
                        </label>

                        <label className="flex items-center gap-2.5 p-2 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 cursor-pointer transition-all">
                          <input
                            type="checkbox"
                            checked={!!permissions.canConductMustering}
                            onChange={() => togglePermission('canConductMustering')}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-white/10 border-white/30 cursor-pointer"
                          />
                          <span className="text-white/90 font-medium">Mustering &amp; Officer Announcements</span>
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/15">
                    <button
                      type="button"
                      onClick={() => setIsCreateOpen(false)}
                      className="px-4 py-2.5 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-full font-medium transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-full shadow-[0_4px_16px_rgba(37,99,235,0.4)] border border-blue-400/30 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>
                        {isSubmitting
                          ? 'Saving to Supabase...'
                          : editingUser
                          ? 'Save Changes'
                          : 'Add User'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};


