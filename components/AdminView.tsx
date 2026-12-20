'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ShieldAlert,
  Check,
  X,
  Pause,
  Play,
  Star,
  Trash2,
  Save,
  Search,
  Ban,
  ArrowUpCircle,
  Loader2,
  CheckCircle2,
  Copy,
  Upload,
  Globe,
  Palette,
  KeyRound,
  CreditCard,
  Code2,
  Image as ImageIcon,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { apiRequest } from '@/lib/api-client';
import {
  CATEGORY_LABELS,
  formatRelativeDate,
  formatUsdt,
  shortAddress,
  type AdminOverview,
  type AdminUpdateStatus,
  type DepositRecord,
  type SettingItem,
  type TaskRecord,
  type UserRecord,
  type WithdrawalRecord,
} from '@/lib/types';
import { StatusText } from './TaskMeta';
import { AnalystCard } from './AnalystCard';

function formatVersion(version: string): string {
  const clean = version.trim();
  if (!clean) return 'v1.0.0';
  return clean.toLowerCase().startsWith('v') ? clean : `v${clean}`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

type AdminTab = 'withdrawals' | 'tasks' | 'users' | 'deposits' | 'settings';
type SettingsSection = 'branding' | 'google' | 'domain' | 'payments';

export function AdminView() {
  const { isAdmin, loading: authLoading, notify, refreshSession } = useTelegramSession();
  const [tab, setTab] = useState<AdminTab>('withdrawals');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('branding');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Adjustment inline state
  const [adjustTarget, setAdjustTarget] = useState<UserRecord | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustNote, setAdjustNote] = useState('');

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    site_name: 'Task Bot',
    site_tagline: 'Complete tasks and settle instantly in USDT.',
    site_url: '',
    google_login_enabled: false,
    google_client_id: '',
    google_client_secret: '',
    bot_token: '',
    payment_gateway_url: '',
    payment_gateway_api_key: '',
    bep20_deposit_address: '',
    min_deposit_usdt: '5',
    min_withdraw_usdt: '5',
    withdraw_fee_percent: '2',
    referral_bonus_percent: '5',
    platform_fee_percent: '0',
    bot_username: 'TaskBotApp',
    support_handle: 'TaskBotSupport',
  });

  const [brandingPreview, setBrandingPreview] = useState<{
    logoUrl: string;
    faviconUrl: string;
  }>({ logoUrl: '', faviconUrl: '' });
  const [uploadingKind, setUploadingKind] = useState<'logo' | 'favicon' | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);

  const [detectedOrigin, setDetectedOrigin] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [secretStatus, setSecretStatus] = useState<{
    bot: boolean;
    gateway: boolean;
    googleSecret: boolean;
  }>({
    bot: false,
    gateway: false,
    googleSecret: false,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Admin-only release update banner state
  const [updateInfo, setUpdateInfo] = useState<AdminUpdateStatus | null>(null);
  const [updatingSite, setUpdatingSite] = useState(false);
  const [updateStarted, setUpdateStarted] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ov, ts, ws, ds, us, st] = await Promise.all([
        apiRequest<{ overview: AdminOverview }>('/api/admin/overview'),
        apiRequest<{ tasks: TaskRecord[] }>('/api/admin/tasks'),
        apiRequest<{ withdrawals: WithdrawalRecord[] }>('/api/admin/withdrawals'),
        apiRequest<{ deposits: DepositRecord[] }>('/api/admin/deposits'),
        apiRequest<{ users: UserRecord[] }>('/api/admin/users'),
        apiRequest<{ settings: SettingItem[]; detected_origin?: string }>('/api/admin/settings'),
      ]);
      setOverview(ov.overview);
      setTasks(ts.tasks);
      setWithdrawals(ws.withdrawals);
      setDeposits(ds.deposits);
      setUsers(us.users);

      const map = new Map(st.settings.map((s) => [s.key, s]));
      setSecretStatus({
        bot: Boolean(map.get('bot_token')?.configured),
        gateway: Boolean(map.get('payment_gateway_api_key')?.configured),
        googleSecret: Boolean(map.get('google_client_secret')?.configured),
      });
      setBrandingPreview({
        logoUrl: map.get('site_logo_url')?.value || '',
        faviconUrl: map.get('site_favicon_url')?.value || '',
      });
      if (st.detected_origin) {
        setDetectedOrigin(st.detected_origin);
      } else if (typeof window !== 'undefined') {
        setDetectedOrigin(window.location.origin);
      }

      setSettingsForm({
        site_name: map.get('site_name')?.value || 'Task Bot',
        site_tagline:
          map.get('site_tagline')?.value || 'Complete tasks and settle instantly in USDT.',
        site_url: map.get('site_url')?.value || '',
        google_login_enabled: map.get('google_login_enabled')?.value === 'true',
        google_client_id: map.get('google_client_id')?.value || '',
        google_client_secret: '',
        bot_token: '',
        payment_gateway_url: map.get('payment_gateway_url')?.value || '',
        payment_gateway_api_key: '',
        bep20_deposit_address: map.get('bep20_deposit_address')?.value || '',
        min_deposit_usdt: map.get('min_deposit_usdt')?.value || '5',
        min_withdraw_usdt: map.get('min_withdraw_usdt')?.value || '5',
        withdraw_fee_percent: map.get('withdraw_fee_percent')?.value || '2',
        referral_bonus_percent: map.get('referral_bonus_percent')?.value || '5',
        platform_fee_percent: map.get('platform_fee_percent')?.value || '0',
        bot_username: map.get('bot_username')?.value || 'TaskBotApp',
        support_handle: map.get('support_handle')?.value || 'TaskBotSupport',
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load admin data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    apiRequest<AdminUpdateStatus>('/api/admin/check-update')
      .then((res) => {
        if (active) setUpdateInfo(res);
      })
      .catch(() => {
        if (active) setUpdateInfo(null);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  // Dynamically compute effective origin from site_url override, window.location.origin, or backend detected_origin
  const effectiveOrigin = useMemo(() => {
    const override = settingsForm.site_url.trim().replace(/\/+$/, '');
    if (override && /^https?:\/\//i.test(override)) {
      return override;
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin.replace(/\/+$/, '');
    }
    return detectedOrigin.replace(/\/+$/, '');
  }, [detectedOrigin, settingsForm.site_url]);

  const googleRedirectUri = `${effectiveOrigin}/api/auth/google/callback`;
  const takapayWebhookUrl = `${effectiveOrigin}/api/webhooks/takapay`;

  const curlHealth = `curl -s "${effectiveOrigin}/api/health"`;
  const curlBranding = `curl -s "${effectiveOrigin}/api/branding"`;
  const curlWebhook = `curl -X POST "${takapayWebhookUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: YOUR_GATEWAY_API_KEY" \\\n  -d '{"payment_id":"inv_12345","status":"paid","tx_hash":"0x..."}'`;

  async function copyValue(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notify('Copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      notify('Could not copy automatically.', 'error');
    }
  }

  async function handleBrandingUpload(kind: 'logo' | 'favicon', file: File | null) {
    if (!file) return;
    const maxBytes = kind === 'logo' ? 1_500_000 : 512_000;
    if (file.size > maxBytes) {
      notify(
        `Image is too large. Please use a file under ${kind === 'logo' ? '1.5 MB' : '512 KB'}.`,
        'error'
      );
      return;
    }

    const guessedMime =
      file.type ||
      (file.name.toLowerCase().endsWith('.ico')
        ? 'image/x-icon'
        : file.name.toLowerCase().endsWith('.svg')
        ? 'image/svg+xml'
        : 'image/png');

    setUploadingKind(kind);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await apiRequest<{ ok: boolean; url: string }>('/api/admin/branding/upload', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          mime_type: guessedMime,
          data_base64: dataBase64,
        }),
      });
      setBrandingPreview((prev) => ({
        ...prev,
        [kind === 'logo' ? 'logoUrl' : 'faviconUrl']: res.url,
      }));
      await refreshSession();
      notify(kind === 'logo' ? 'Site logo updated.' : 'Favicon updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingKind(null);
      if (kind === 'logo' && logoInputRef.current) logoInputRef.current.value = '';
      if (kind === 'favicon' && faviconInputRef.current) faviconInputRef.current.value = '';
    }
  }

  async function handleBrandingRemove(kind: 'logo' | 'favicon') {
    setUploadingKind(kind);
    try {
      await apiRequest(`/api/admin/branding/${kind}`, { method: 'DELETE' });
      setBrandingPreview((prev) => ({
        ...prev,
        [kind === 'logo' ? 'logoUrl' : 'faviconUrl']: '',
      }));
      await refreshSession();
      notify(kind === 'logo' ? 'Site logo removed.' : 'Favicon removed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove asset.', 'error');
    } finally {
      setUploadingKind(null);
    }
  }

  async function handleTriggerUpdate() {
    if (updatingSite || updateStarted) return;
    setUpdatingSite(true);
    try {
      const res = await apiRequest<{ ok: boolean; message?: string }>(
        '/api/admin/trigger-update',
        { method: 'POST' }
      );
      setUpdateStarted(true);
      notify(
        res.message || 'Update started. Your data stays completely safe.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to start the update right now.',
        'error'
      );
    } finally {
      setUpdatingSite(false);
    }
  }

  async function handleWithdrawalDecision(id: number, decision: 'approved' | 'rejected') {
    try {
      await apiRequest(`/api/admin/withdrawals/${id}`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      notify(`Withdrawal ${decision}.`, 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  }

  async function handleDepositAction(id: number, action: 'confirm' | 'fail') {
    try {
      await apiRequest(`/api/admin/deposits/${id}/${action}`, { method: 'POST' });
      notify(action === 'confirm' ? 'Deposit credited to user.' : 'Deposit marked failed.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  }

  async function handleTaskPatch(
    id: number,
    patch: { status?: 'active' | 'paused'; featured?: boolean }
  ) {
    try {
      await apiRequest(`/api/admin/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify('Task updated.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update task.', 'error');
    }
  }

  async function handleTaskDelete(id: number) {
    try {
      const res = await apiRequest<{ refunded: number }>(`/api/admin/tasks/${id}`, {
        method: 'DELETE',
      });
      notify(`Task cancelled. ${formatUsdt(res.refunded)} USDT refunded.`, 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not cancel task.', 'error');
    }
  }

  async function handleAdjustBalance(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    try {
      await apiRequest(`/api/admin/users/${adjustTarget.tg_user_id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          amount_delta: Number(adjustDelta),
          note: adjustNote.trim() || 'Manual balance update',
        }),
      });
      notify(`Updated ${adjustTarget.first_name}'s balance.`, 'success');
      setAdjustTarget(null);
      setAdjustDelta('');
      setAdjustNote('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Balance adjustment failed.', 'error');
    }
  }

  async function handleToggleBan(target: UserRecord) {
    try {
      await apiRequest(`/api/admin/users/${target.tg_user_id}/ban`, {
        method: 'POST',
        body: JSON.stringify({ banned: target.is_banned !== 1 }),
      });
      notify(target.is_banned === 1 ? 'Account restored.' : 'Account suspended.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update status.', 'error');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settingsForm,
          min_deposit_usdt: Number(settingsForm.min_deposit_usdt),
          min_withdraw_usdt: Number(settingsForm.min_withdraw_usdt),
          withdraw_fee_percent: Number(settingsForm.withdraw_fee_percent),
          referral_bonus_percent: Number(settingsForm.referral_bonus_percent),
          platform_fee_percent: Number(settingsForm.platform_fee_percent),
        }),
      });
      notify('Settings saved.', 'success');
      await Promise.all([loadAll(), refreshSession()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  if (!authLoading && !isAdmin) {
    return (
      <div className="max-w-md mx-auto mt-16 p-6 rounded-2xl bg-[#0e131f] border border-[#24314a] text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-slate-50">Restricted Access</h1>
          <p className="text-sm text-slate-400">
            This console is only available to authorized site administrators.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex min-h-[42px] px-5 rounded-xl bg-indigo-500 text-white text-sm font-medium items-center"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.tg_user_id.includes(q) ||
      u.first_name.toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">Admin console</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Manage branding, Google Login, tasks, payouts, user balances, and gateway settings.
        </p>
      </div>

      {/* Admin-Only Update Available Banner */}
      <AnimatePresence>
        {updateInfo?.update_available && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Software update available"
            className="rounded-2xl border border-indigo-500/35 bg-[#0f1628] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0 mt-0.5">
                {updateStarted ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : updatingSite ? (
                  <Loader2 className="w-5 h-5 text-cyan-300 animate-spin" />
                ) : (
                  <ArrowUpCircle className="w-5 h-5 text-indigo-300" />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2 className="text-sm font-semibold text-slate-50">
                    {updateStarted ? 'Update in progress' : 'New update available'}
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-cyan-300">
                    {formatVersion(updateInfo.current_version)} →{' '}
                    {formatVersion(updateInfo.latest_version)}
                  </span>
                </div>

                {updatingSite ? (
                  <p className="text-xs text-cyan-200 leading-relaxed">
                    Updating your site... Your data stays completely safe
                  </p>
                ) : updateStarted ? (
                  <p className="text-xs text-emerald-300 leading-relaxed">
                    Your site is updating in the background. Your data stays completely safe — refresh in a moment to use the new release.
                  </p>
                ) : (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {updateInfo.release_notes ||
                      'Performance improvements, reliability upgrades, and the latest features are ready to install.'}
                  </p>
                )}
              </div>
            </div>

            {!updateStarted && (
              <div className="flex items-center gap-2 shrink-0 sm:pl-2">
                <button
                  type="button"
                  disabled={updatingSite}
                  onClick={() => void handleTriggerUpdate()}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:bg-indigo-500/50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
                >
                  {updatingSite ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Updating your site...</span>
                    </>
                  ) : (
                    <>
                      <ArrowUpCircle className="w-4 h-4" />
                      <span>Update Now</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5">
          <p className="text-xs text-slate-400">Total members</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-50 mt-1">
            {overview?.total_users ?? '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5">
          <p className="text-xs text-slate-400">Active tasks</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-cyan-300 mt-1">
            {overview?.active_tasks ?? '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5">
          <p className="text-xs text-slate-400">Pending payouts</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-400 mt-1">
            {overview?.pending_withdrawals ?? '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5">
          <p className="text-xs text-slate-400">Confirmed deposits</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-400 mt-1">
            {overview ? `${formatUsdt(overview.total_deposits_usdt)}` : '—'}
          </p>
        </div>
      </div>

      {/* Full Analyst Card */}
      <AnalystCard variant="full" />

      {/* Admin Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0e131f] border border-[#1d273b] overflow-x-auto">
        {(
          [
            { id: 'withdrawals', label: `Withdrawals (${overview?.pending_withdrawals ?? 0})` },
            { id: 'deposits', label: `Deposits (${overview?.pending_deposits ?? 0})` },
            { id: 'tasks', label: 'Tasks' },
            { id: 'users', label: 'Users' },
            { id: 'settings', label: 'Settings' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'bg-indigo-500 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="h-56 rounded-2xl bg-[#0e131f] border border-[#1d273b] animate-pulse" />
      ) : tab === 'withdrawals' ? (
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] divide-y divide-[#1a2335]">
          {withdrawals.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No withdrawal requests.</p>
          ) : (
            withdrawals.map((w) => (
              <div
                key={w.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-slate-100">
                    {w.user_name} ({w.tg_user_id}) ·{' '}
                    <span className="font-mono tabular-nums text-emerald-400">
                      {formatUsdt(w.net_amount_usdt)} USDT
                    </span>
                  </p>
                  <p className="text-xs text-slate-400 font-mono truncate">
                    {w.bep20_address} · Requested {formatUsdt(w.amount_usdt)} ·{' '}
                    {formatRelativeDate(w.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {w.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleWithdrawalDecision(w.id, 'approved')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052016] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-4 h-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleWithdrawalDecision(w.id, 'rejected')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#182133] hover:bg-rose-500/20 hover:text-rose-300 border border-[#28354f] text-slate-300 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <X className="w-4 h-4" />
                        Reject
                      </button>
                    </>
                  ) : (
                    <StatusText status={w.status} />
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'deposits' ? (
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] divide-y divide-[#1a2335]">
          {deposits.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No deposit records yet.</p>
          ) : (
            deposits.map((d) => (
              <div
                key={d.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-slate-100">
                    {d.user_name} ({d.tg_user_id}) ·{' '}
                    <span className="font-mono tabular-nums text-emerald-400">
                      +{formatUsdt(d.amount_usdt)} USDT
                    </span>
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {d.method === 'takapay_bep20' ? 'TakaPay BEP20' : 'Manual TX'}
                    {d.tx_hash ? ` · ${shortAddress(d.tx_hash, 10, 8)}` : ''}
                    {d.provider_payment_id ? ` · ${d.provider_payment_id}` : ''}
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">
                      ·
                    </span>
                    {formatRelativeDate(d.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {d.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleDepositAction(d.id, 'confirm')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052016] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-4 h-4" />
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDepositAction(d.id, 'fail')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#182133] hover:bg-rose-500/20 hover:text-rose-300 border border-[#28354f] text-slate-300 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <X className="w-4 h-4" />
                        Fail
                      </button>
                    </>
                  ) : (
                    <StatusText status={d.status} />
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'tasks' ? (
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] divide-y divide-[#1a2335]">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-slate-100 truncate">
                  {t.title}
                </p>
                <p className="text-xs text-slate-400">
                  {CATEGORY_LABELS[t.category]}
                  <span aria-hidden="true" className="mx-1.5 text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {formatUsdt(t.reward_usdt)} USDT
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-slate-600">
                    ·
                  </span>
                  <span className="tabular-nums">
                    {t.remaining_slots}/{t.total_slots} left
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <StatusText status={t.status} />
                <button
                  type="button"
                  onClick={() => void handleTaskPatch(t.id, { featured: t.featured !== 1 })}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs inline-flex items-center gap-1 transition-colors ${
                    t.featured === 1
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-[#141c2d] border-[#26344f] text-slate-300'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  {t.featured === 1 ? 'Featured' : 'Feature'}
                </button>
                {t.status !== 'cancelled' && t.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleTaskPatch(t.id, {
                        status: t.status === 'active' ? 'paused' : 'active',
                      })
                    }
                    className="min-h-[38px] px-3 rounded-lg bg-[#141c2d] border border-[#26344f] text-slate-200 text-xs inline-flex items-center gap-1"
                  >
                    {t.status === 'active' ? (
                      <>
                        <Pause className="w-3.5 h-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" /> Resume
                      </>
                    )}
                  </button>
                )}
                {t.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => void handleTaskDelete(t.id)}
                    aria-label="Cancel and refund task"
                    className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-rose-500/15 text-rose-400 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : tab === 'users' ? (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, @username, email, or ID"
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0e131f] border border-[#1d273b] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
            />
          </div>

          <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] divide-y divide-[#1a2335]">
            {filteredUsers.map((u) => (
              <div
                key={u.tg_user_id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">
                    {u.first_name} {u.last_name || ''}{' '}
                    {u.is_banned === 1 && (
                      <span className="text-xs text-rose-400 ml-2">Suspended</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {u.email ? u.email : u.username ? `@${u.username}` : 'No handle'}
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">ID {u.tg_user_id}</span>
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {formatUsdt(u.wallet_balance)} USDT
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustTarget(u);
                      setAdjustDelta('');
                      setAdjustNote('');
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#162036] hover:bg-[#1e2c4a] border border-[#26344f] text-xs font-medium text-slate-100"
                  >
                    Adjust Balance
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleBan(u)}
                    className="min-h-[38px] px-3 rounded-lg bg-[#141c2d] hover:bg-rose-500/15 border border-[#26344f] text-xs text-slate-300 hover:text-rose-300 inline-flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {u.is_banned === 1 ? 'Restore' : 'Suspend'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {adjustTarget && (
            <form
              onSubmit={handleAdjustBalance}
              className="rounded-2xl border border-indigo-500/40 bg-[#0e131f] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  Adjust balance for {adjustTarget.first_name} ({adjustTarget.tg_user_id})
                </h3>
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  placeholder="Amount (e.g. 10 or -5)"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                />
                <input
                  required
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Reason note"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium"
              >
                Apply Balance Update
              </button>
            </form>
          )}
        </div>
      ) : (
        /* SETTINGS TAB: Site Branding, Google Login, Domain & API Docs, Bot & Payments */
        <div className="space-y-5 max-w-4xl">
          {/* Settings Sub-Navigation */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0b101b] border border-[#1d273b] overflow-x-auto">
            {(
              [
                { id: 'branding', label: 'Site Branding', icon: Palette },
                { id: 'google', label: 'Google Login', icon: KeyRound },
                { id: 'domain', label: 'Domain & API Docs', icon: Globe },
                { id: 'payments', label: 'Bot & Payments', icon: CreditCard },
              ] as const
            ).map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSettingsSection(sec.id)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                    settingsSection === sec.id
                      ? 'bg-[#172136] text-slate-50 border border-[#283856]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5 sm:p-6 space-y-6"
          >
            {/* SECTION 1: SITE BRANDING */}
            {settingsSection === 'branding' && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">Site Branding</h2>
                  <p className="text-xs text-slate-400">
                    Customize your brand identity. Your uploaded logo automatically updates across the header, sidebar, checkout card, and footer.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Site Name</span>
                    <input
                      required
                      maxLength={60}
                      value={settingsForm.site_name}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, site_name: e.target.value })
                      }
                      placeholder="Task Bot"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Site Tagline</span>
                    <input
                      maxLength={140}
                      value={settingsForm.site_tagline}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, site_tagline: e.target.value })
                      }
                      placeholder="Complete tasks and settle instantly in USDT."
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>
                </div>

                {/* Logo & Favicon Upload Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Site Logo Upload */}
                  <div className="rounded-xl border border-[#1d273b] bg-[#090d16] p-4 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-medium text-slate-100">Site Logo</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          PNG, JPG, SVG, or WebP (max 1.5 MB)
                        </p>
                      </div>
                      <div className="w-12 h-12 rounded-xl border border-[#26344f] bg-[#111827] overflow-hidden flex items-center justify-center shrink-0">
                        {brandingPreview.logoUrl ? (
                          <img
                            src={brandingPreview.logoUrl}
                            alt="Uploaded site logo"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                    </div>

                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        void handleBrandingUpload('logo', e.target.files?.[0] ?? null)
                      }
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploadingKind === 'logo'}
                        onClick={() => logoInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#162036] hover:bg-[#1e2c4a] border border-[#26344f] text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {uploadingKind === 'logo' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{brandingPreview.logoUrl ? 'Replace Logo' : 'Upload Logo'}</span>
                      </button>

                      {brandingPreview.logoUrl && (
                        <button
                          type="button"
                          disabled={uploadingKind === 'logo'}
                          onClick={() => void handleBrandingRemove('logo')}
                          className="min-h-[40px] px-3 rounded-xl bg-[#141c2d] hover:bg-rose-500/15 border border-[#26344f] text-xs font-medium text-slate-300 hover:text-rose-300 inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Favicon Upload */}
                  <div className="rounded-xl border border-[#1d273b] bg-[#090d16] p-4 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-medium text-slate-100">Browser Favicon</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          PNG, ICO, or SVG (max 512 KB)
                        </p>
                      </div>
                      <div className="w-12 h-12 rounded-xl border border-[#26344f] bg-[#111827] overflow-hidden flex items-center justify-center shrink-0">
                        {brandingPreview.faviconUrl ? (
                          <img
                            src={brandingPreview.faviconUrl}
                            alt="Uploaded site favicon"
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 object-contain"
                          />
                        ) : (
                          <Globe className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                    </div>

                    <input
                      ref={faviconInputRef}
                      type="file"
                      accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,.ico"
                      className="hidden"
                      onChange={(e) =>
                        void handleBrandingUpload('favicon', e.target.files?.[0] ?? null)
                      }
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploadingKind === 'favicon'}
                        onClick={() => faviconInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#162036] hover:bg-[#1e2c4a] border border-[#26344f] text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {uploadingKind === 'favicon' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {brandingPreview.faviconUrl ? 'Replace Favicon' : 'Upload Favicon'}
                        </span>
                      </button>

                      {brandingPreview.faviconUrl && (
                        <button
                          type="button"
                          disabled={uploadingKind === 'favicon'}
                          onClick={() => void handleBrandingRemove('favicon')}
                          className="min-h-[40px] px-3 rounded-xl bg-[#141c2d] hover:bg-rose-500/15 border border-[#26344f] text-xs font-medium text-slate-300 hover:text-rose-300 inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION 2: GOOGLE LOGIN */}
            {settingsSection === 'google' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-slate-100">Google Login</h2>
                    <p className="text-xs text-slate-400">
                      Let members sign in with one click using Google alongside Telegram. Credentials are encrypted at rest and never exposed in the browser.
                    </p>
                  </div>

                  {/* Enable / Disable Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settingsForm.google_login_enabled}
                    onClick={() =>
                      setSettingsForm({
                        ...settingsForm,
                        google_login_enabled: !settingsForm.google_login_enabled,
                      })
                    }
                    className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap transition-colors ${
                      settingsForm.google_login_enabled
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#090d16] border-[#233049] text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        settingsForm.google_login_enabled ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                    <span>
                      {settingsForm.google_login_enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </button>
                </div>

                {/* Copyable Authorized Redirect URI */}
                <div className="rounded-xl bg-[#090d16] border border-[#233049] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-cyan-300">
                      Authorized Redirect URI
                    </span>
                    <span className="text-[11px] text-slate-500">Auto-detected</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200 bg-[#0e131f] px-3 py-2.5 rounded-lg border border-[#1d273b]">
                      {googleRedirectUri}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyValue(googleRedirectUri, 'google-redirect')}
                      className="min-h-[40px] px-3.5 rounded-lg bg-[#162036] hover:bg-[#1e2c4a] text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copiedKey === 'google-redirect' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'google-redirect' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Paste this exact URL into your Google Cloud OAuth 2.0 Web Client under Authorized redirect URIs.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Google Client ID</span>
                    <input
                      value={settingsForm.google_client_id}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, google_client_id: e.target.value })
                      }
                      placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-300">
                        Google Client Secret
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          secretStatus.googleSecret ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {secretStatus.googleSecret ? 'Configured (Encrypted)' : 'Not set'}
                      </span>
                    </div>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={settingsForm.google_client_secret}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          google_client_secret: e.target.value,
                        })
                      }
                      placeholder={
                        secretStatus.googleSecret
                          ? 'Leave blank to keep the encrypted secret'
                          : 'Enter Google Client Secret'
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* SECTION 3: AUTO-DETECTED DOMAIN, WEBHOOKS & API DOCS */}
            {settingsSection === 'domain' && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">
                    Live Domain, Webhooks & API Snippets
                  </h2>
                  <p className="text-xs text-slate-400">
                    Your live site address is detected automatically for webhooks, OAuth callbacks, and API snippets. Add an optional Site URL override only if you route traffic through a custom domain.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#090d16] border border-[#1d273b] p-3.5 space-y-1">
                    <p className="text-[11px] text-slate-400">Active detected origin</p>
                    <p className="font-mono text-xs text-cyan-300 truncate">{effectiveOrigin}</p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">
                      Optional Site URL Override
                    </span>
                    <input
                      type="url"
                      value={settingsForm.site_url}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, site_url: e.target.value })
                      }
                      placeholder="Leave blank for automatic detection"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>
                </div>

                {/* Live Callback & Webhook URLs */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Live Callback Endpoints
                  </h3>

                  {[
                    {
                      key: 'wh-takapay',
                      label: 'BEP20 Payment Webhook URL',
                      url: takapayWebhookUrl,
                    },
                    {
                      key: 'cb-google',
                      label: 'Google OAuth Redirect URI',
                      url: googleRedirectUri,
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="rounded-xl bg-[#090d16] border border-[#1d273b] p-3.5 space-y-1.5"
                    >
                      <p className="text-xs font-medium text-slate-300">{item.label}</p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200 bg-[#0e131f] px-3 py-2 rounded-lg border border-[#1a2335]">
                          {item.url}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyValue(item.url, item.key)}
                          className="min-h-[38px] px-3 rounded-lg bg-[#162036] hover:bg-[#1e2c4a] text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                        >
                          {copiedKey === item.key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Copyable API cURL Examples */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-indigo-400" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Quick API cURL Examples
                    </h3>
                  </div>

                  {[
                    { key: 'curl-health', title: 'Check Service Health', cmd: curlHealth },
                    { key: 'curl-branding', title: 'Fetch Public Branding Config', cmd: curlBranding },
                    { key: 'curl-webhook', title: 'Send BEP20 Payment Webhook', cmd: curlWebhook },
                  ].map((snippet) => (
                    <div
                      key={snippet.key}
                      className="rounded-xl bg-[#090d16] border border-[#1d273b] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-200">{snippet.title}</span>
                        <button
                          type="button"
                          onClick={() => void copyValue(snippet.cmd, snippet.key)}
                          className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                        >
                          {copiedKey === snippet.key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === snippet.key ? 'Copied' : 'Copy cURL'}</span>
                        </button>
                      </div>
                      <pre className="font-mono text-[11px] leading-relaxed text-slate-300 bg-[#0e131f] p-3 rounded-lg border border-[#1a2335] overflow-x-auto">
                        {snippet.cmd}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SECTION 4: BOT & PAYMENTS */}
            {settingsSection === 'payments' && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">Bot & payment gateway</h2>
                  <p className="text-xs text-slate-400">
                    Secret keys are encrypted at rest and never displayed in plain text. Leave secret fields blank to keep the current value.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="sm:col-span-2 block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">
                      Telegram Bot Token ({secretStatus.bot ? 'Configured' : 'Not set'})
                    </span>
                    <input
                      type="password"
                      value={settingsForm.bot_token}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, bot_token: e.target.value })
                      }
                      placeholder="Enter new Telegram Bot Token to update"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Payment Gateway URL</span>
                    <input
                      type="url"
                      value={settingsForm.payment_gateway_url}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, payment_gateway_url: e.target.value })
                      }
                      placeholder="https://takapay.yourdomain.com"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">
                      Gateway API Key ({secretStatus.gateway ? 'Configured' : 'Not set'})
                    </span>
                    <input
                      type="password"
                      value={settingsForm.payment_gateway_api_key}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          payment_gateway_api_key: e.target.value,
                        })
                      }
                      placeholder="Enter new API key to update"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="sm:col-span-2 block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">
                      Fallback BEP20 Deposit Address
                    </span>
                    <input
                      value={settingsForm.bep20_deposit_address}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          bep20_deposit_address: e.target.value,
                        })
                      }
                      placeholder="0x…"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Bot username</span>
                    <input
                      value={settingsForm.bot_username}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, bot_username: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Support handle</span>
                    <input
                      value={settingsForm.support_handle}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, support_handle: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Min deposit (USDT)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={settingsForm.min_deposit_usdt}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, min_deposit_usdt: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Min withdraw (USDT)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={settingsForm.min_withdraw_usdt}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, min_withdraw_usdt: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Withdraw fee (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={settingsForm.withdraw_fee_percent}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          withdraw_fee_percent: e.target.value,
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Referral bonus (%)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={settingsForm.referral_bonus_percent}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          referral_bonus_percent: e.target.value,
                        })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#1d273b] flex items-center justify-between gap-4">
              <p className="text-xs text-slate-500">
                Changes take effect immediately across the site.
              </p>
              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[46px] px-6 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'Saving…' : 'Save Settings'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
