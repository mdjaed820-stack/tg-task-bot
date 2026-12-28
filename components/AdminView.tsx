'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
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
  Bot,
  Plus,
  Pencil,
  ShieldCheck,
  Eye,
  EyeOff,
  Camera,
  Lock,
  LogOut,
  ZoomIn,
  ExternalLink,
  Webhook,
  ClipboardCheck,
  ListChecks,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  Settings,
  ArrowLeft,
  SlidersHorizontal,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { apiRequest, openExternalUrl } from '@/lib/api-client';
import {
  CATEGORY_LABELS,
  TASK_TYPE_LABELS,
  formatRelativeDate,
  formatUsdt,
  shortAddress,
  type AdminOverview,
  type AdminUpdateStatus,
  type DepositRecord,
  type SettingItem,
  type SubmissionStatus,
  type TaskCategory,
  type TaskRecord,
  type TaskSubmissionRecord,
  type TaskVerificationType,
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

type AdminTab =
  | 'submissions'
  | 'tasks'
  | 'bot'
  | 'withdrawals'
  | 'deposits'
  | 'users'
  | 'settings';
type SettingsSection = 'branding' | 'takapulse' | 'google' | 'domain' | 'payments';

interface AdminAuthStatus {
  authenticated: boolean;
  admin_id: string | null;
  passcode_configured: boolean;
  can_telegram_unlock: boolean;
  admin_claimed?: boolean;
  bot_configured?: boolean;
}

interface TaskFormState {
  id: number | null;
  title: string;
  task_type: TaskVerificationType;
  category: TaskCategory;
  chat_id: string;
  target_url: string;
  description: string;
  proof_instructions: string;
  reward_usdt: string;
  total_slots: string;
  featured: boolean;
}

const EMPTY_TASK_FORM: TaskFormState = {
  id: null,
  title: '',
  task_type: 'auto_join',
  category: 'telegram_join',
  chat_id: '',
  target_url: '',
  description: '',
  proof_instructions: '',
  reward_usdt: '0.25',
  total_slots: '100',
  featured: false,
};

const INPUT_CLASS =
  'w-full min-h-[42px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400 transition-colors';

export function AdminView() {
  const { notify, refreshSession, claimAdmin, claimingAdmin } = useTelegramSession();

  // Strict HttpOnly Admin Session Cookie state
  const [adminAuth, setAdminAuth] = useState<AdminAuthStatus | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminPassword, setAdminPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('submissions');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('branding');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmissionRecord[]>([]);
  const [submissionFilter, setSubmissionFilter] = useState<'all' | SubmissionStatus>('pending');
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Submission review & lightbox state
  const [reviewingSubId, setReviewingSubId] = useState<number | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Admin Create/Edit Task modal state
  const [taskEditorOpen, setTaskEditorOpen] = useState(false);
  const [taskForm, setTaskForm] = useState<TaskFormState>(EMPTY_TASK_FORM);
  const [savingTask, setSavingTask] = useState(false);

  // Bot Settings & Webhook state
  const [botTokenInput, setBotTokenInput] = useState('');
  const [botWebhookConnected, setBotWebhookConnected] = useState(false);
  const [botWebhookUrl, setBotWebhookUrl] = useState('');
  const [connectingWebhook, setConnectingWebhook] = useState(false);

  // Adjustment modal state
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

  // TakaPulse Payment Gateway Settings state
  const [takaPulseForm, setTakaPulseForm] = useState({
    takapulse_enabled: false,
    takapulse_base_url: '',
    takapulse_brand_key: '',
  });
  const [hasTakaPulseBrandKey, setHasTakaPulseBrandKey] = useState(false);
  const [showTakaPulseBrandKey, setShowTakaPulseBrandKey] = useState(false);
  const [savingTakaPulse, setSavingTakaPulse] = useState(false);
  const [takaPulseNotice, setTakaPulseNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Admin-only release update banner state
  const [updateInfo, setUpdateInfo] = useState<AdminUpdateStatus | null>(null);
  const [updatingSite, setUpdatingSite] = useState(false);
  const [updateStarted, setUpdateStarted] = useState(false);

  const isAuthenticated = Boolean(adminAuth?.authenticated);

  const checkAdminSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const status = await apiRequest<AdminAuthStatus>('/api/admin/auth/status');
      setAdminAuth(status);
    } catch {
      setAdminAuth({
        authenticated: false,
        admin_id: null,
        passcode_configured: true,
        can_telegram_unlock: false,
        admin_claimed: true,
        bot_configured: true,
      });
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void checkAdminSession();
  }, [checkAdminSession]);

  const loadAll = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const [ov, ts, subs, ws, ds, us, st, tp] = await Promise.all([
        apiRequest<{ overview: AdminOverview }>('/api/admin/overview'),
        apiRequest<{ tasks: TaskRecord[] }>('/api/admin/tasks'),
        apiRequest<{ submissions: TaskSubmissionRecord[] }>('/api/admin/submissions'),
        apiRequest<{ withdrawals: WithdrawalRecord[] }>('/api/admin/withdrawals'),
        apiRequest<{ deposits: DepositRecord[] }>('/api/admin/deposits'),
        apiRequest<{ users: UserRecord[] }>('/api/admin/users'),
        apiRequest<{ settings: SettingItem[]; detected_origin?: string }>('/api/admin/settings'),
        apiRequest<{
          takapulse_enabled: boolean;
          takapulse_base_url: string;
          has_brand_key: boolean;
        }>('/api/admin/payment-settings'),
      ]);
      setOverview(ov.overview);
      setTasks(ts.tasks);
      setSubmissions(subs.submissions);
      setWithdrawals(ws.withdrawals);
      setDeposits(ds.deposits);
      setUsers(us.users);
      setTakaPulseForm({
        takapulse_enabled: Boolean(tp.takapulse_enabled),
        takapulse_base_url: (tp.takapulse_base_url || '').trim().replace(/\/+$/, ''),
        takapulse_brand_key: '',
      });
      setHasTakaPulseBrandKey(Boolean(tp.has_brand_key));

      const map = new Map(st.settings.map((s) => [s.key, s]));
      setSecretStatus({
        bot: Boolean(map.get('bot_token')?.configured),
        gateway: Boolean(map.get('payment_gateway_api_key')?.configured),
        googleSecret: Boolean(map.get('google_client_secret')?.configured),
      });
      setBotWebhookConnected(map.get('bot_webhook_connected')?.value === 'true');
      setBotWebhookUrl(map.get('bot_webhook_url')?.value || '');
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
      const msg = err instanceof Error ? err.message : 'Unable to load admin data.';
      if (/sign-in required/i.test(msg)) {
        setAdminAuth((prev) => (prev ? { ...prev, authenticated: false } : null));
      } else {
        notify(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isAuthenticated) return;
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
  }, [isAuthenticated]);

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

  const telegramWebhookEndpoint = `${effectiveOrigin}/api/bot/webhook`;
  const googleRedirectUri = `${effectiveOrigin}/api/auth/google/callback`;
  const takaPulseWebhookUrl = `${effectiveOrigin}/api/webhooks/takapulse`;

  const curlHealth = `curl -s "${effectiveOrigin}/api/health"`;
  const curlBranding = `curl -s "${effectiveOrigin}/api/branding"`;
  const curlWebhook = `curl -X POST "${takaPulseWebhookUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-Brand-Key: YOUR_TAKAPULSE_BRAND_KEY" \\\n  -d '{"payment_id":"inv_12345","status":"paid","tx_hash":"0x..."}'`;

  async function handleAdminPasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!adminPassword.trim()) return;
    setSigningIn(true);
    try {
      await apiRequest('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password: adminPassword.trim(), method: 'password' }),
      });
      setAdminPassword('');
      notify('Admin session unlocked.', 'success');
      await checkAdminSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Admin sign-in failed.', 'error');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleAdminTelegramUnlock() {
    setSigningIn(true);
    try {
      await apiRequest('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ method: 'telegram' }),
      });
      notify('Admin session unlocked via Telegram.', 'success');
      await checkAdminSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Telegram admin unlock failed.', 'error');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleFirstRunClaimAdmin() {
    const ok = await claimAdmin();
    if (ok) {
      setTab('bot');
      await checkAdminSession();
    } else {
      await checkAdminSession();
    }
  }

  async function handleAdminLogout() {
    try {
      await apiRequest('/api/admin/auth/logout', { method: 'POST' });
      notify('Admin session locked.', 'info');
      await checkAdminSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not sign out.', 'error');
    }
  }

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

  async function handleConnectWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!botTokenInput.trim() && !secretStatus.bot) {
      notify('Enter your Telegram Bot Token first.', 'error');
      return;
    }
    setConnectingWebhook(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        connected: boolean;
        webhook_url: string;
        bot_username?: string | null;
      }>('/api/admin/bot/connect-webhook', {
        method: 'POST',
        body: JSON.stringify({
          bot_token: botTokenInput.trim() || undefined,
        }),
      });
      setBotWebhookConnected(Boolean(res.connected));
      setBotWebhookUrl(res.webhook_url);
      setBotTokenInput('');
      setSecretStatus((prev) => ({ ...prev, bot: true }));
      if (res.bot_username) {
        setSettingsForm((prev) => ({ ...prev, bot_username: res.bot_username! }));
      }
      notify(
        res.bot_username
          ? `Webhook Connected for @${res.bot_username}.`
          : 'Webhook Connected successfully.',
        'success'
      );
      await Promise.all([loadAll(), refreshSession()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to connect Telegram webhook.', 'error');
    } finally {
      setConnectingWebhook(false);
    }
  }

  function openCreateTask() {
    setTaskForm(EMPTY_TASK_FORM);
    setTaskEditorOpen(true);
  }

  function openEditTask(task: TaskRecord) {
    setTaskForm({
      id: task.id,
      title: task.title,
      task_type: task.task_type || 'manual_ss',
      category: task.category,
      chat_id: task.chat_id || '',
      target_url: task.target_url,
      description: task.description || '',
      proof_instructions: task.proof_instructions || '',
      reward_usdt: String(task.reward_usdt),
      total_slots: String(task.total_slots),
      featured: task.featured === 1,
    });
    setTaskEditorOpen(true);
  }

  async function handleSaveAdminTask(e: React.FormEvent) {
    e.preventDefault();
    const reward = Number(taskForm.reward_usdt);
    const slots = Math.floor(Number(taskForm.total_slots));
    if (!Number.isFinite(reward) || reward <= 0) {
      notify('Enter a valid reward amount.', 'error');
      return;
    }
    if (!Number.isInteger(slots) || slots < 1) {
      notify('Total slots must be at least 1.', 'error');
      return;
    }
    if (taskForm.task_type === 'auto_join' && !taskForm.chat_id.trim()) {
      notify('Enter the target Telegram Channel/Group ID or @username.', 'error');
      return;
    }

    setSavingTask(true);
    try {
      const payload = {
        title: taskForm.title.trim(),
        task_type: taskForm.task_type,
        category: taskForm.category,
        chat_id: taskForm.task_type === 'auto_join' ? taskForm.chat_id.trim() : null,
        target_url: taskForm.target_url.trim(),
        description: taskForm.description.trim(),
        proof_instructions:
          taskForm.proof_instructions.trim() ||
          (taskForm.task_type === 'auto_join'
            ? 'Join the Telegram channel/group and tap Verify.'
            : taskForm.task_type === 'view_redirect'
            ? 'Tap Open Post to view and earn instantly.'
            : 'Upload a screenshot showing completion.'),
        reward_usdt: reward,
        total_slots: slots,
        featured: taskForm.featured,
      };

      if (taskForm.id !== null) {
        await apiRequest(`/api/admin/tasks/${taskForm.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify('Task updated.', 'success');
      } else {
        await apiRequest('/api/admin/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('Task created and published live.', 'success');
      }
      setTaskEditorOpen(false);
      setTaskForm(EMPTY_TASK_FORM);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save task.', 'error');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleReviewSubmission(
    submissionId: number,
    decision: 'approved' | 'rejected',
    note?: string
  ) {
    setReviewingSubId(submissionId);
    try {
      await apiRequest(`/api/admin/submissions/${submissionId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          note: note?.trim() || undefined,
        }),
      });
      notify(
        decision === 'approved'
          ? 'Approved! Reward credited to member balance.'
          : 'Submission rejected and slot reopened.',
        'success'
      );
      setRejectTargetId(null);
      setRejectReason('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review action failed.', 'error');
    } finally {
      setReviewingSubId(null);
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
      notify(res.message || 'Update started. Your data stays completely safe.', 'success');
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
      notify(
        action === 'confirm' ? 'Deposit credited to user.' : 'Deposit marked failed.',
        'success'
      );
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
      notify(
        res.refunded > 0
          ? `Task removed. ${formatUsdt(res.refunded)} USDT refunded.`
          : 'Task removed.',
        'success'
      );
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete task.', 'error');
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

  async function handleSaveTakaPulse(e: React.FormEvent) {
    e.preventDefault();
    const normalizedBaseUrl = takaPulseForm.takapulse_base_url.trim().replace(/\/+$/, '');
    setTakaPulseNotice(null);
    setSavingTakaPulse(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        takapulse_enabled: boolean;
        takapulse_base_url: string;
        has_brand_key: boolean;
      }>('/api/admin/payment-settings', {
        method: 'POST',
        body: JSON.stringify({
          takapulse_enabled: takaPulseForm.takapulse_enabled,
          takapulse_base_url: normalizedBaseUrl,
          takapulse_brand_key: takaPulseForm.takapulse_brand_key.trim() || undefined,
        }),
      });
      setTakaPulseForm({
        takapulse_enabled: Boolean(res.takapulse_enabled),
        takapulse_base_url: (res.takapulse_base_url || normalizedBaseUrl).trim().replace(/\/+$/, ''),
        takapulse_brand_key: '',
      });
      setHasTakaPulseBrandKey(Boolean(res.has_brand_key));
      setShowTakaPulseBrandKey(false);
      setTakaPulseNotice({
        type: 'success',
        message: 'TakaPulse payment gateway settings saved.',
      });
      notify('TakaPulse settings saved.', 'success');
      await refreshSession();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save TakaPulse settings.';
      setTakaPulseNotice({ type: 'error', message: msg });
      notify(msg, 'error');
    } finally {
      setSavingTakaPulse(false);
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

  // Loading Admin Auth Check
  if (checkingAuth) {
    return (
      <div className="max-w-md mx-auto mt-14 space-y-3 animate-pulse">
        <div className="h-64 rounded-2xl bg-white/[0.03] border border-white/10" />
      </div>
    );
  }

  // Strict Admin Cookie Auth Gate
  if (!isAuthenticated) {
    const showClaimSetup = adminAuth?.admin_claimed === false;
    return (
      <div className="relative max-w-md mx-auto mt-10 sm:mt-16">
        <div className="relative rounded-2xl bg-[#0f111a] border border-white/10 p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto border ${
                showClaimSetup
                  ? 'bg-emerald-500/15 border-emerald-400/30'
                  : 'bg-indigo-500/15 border-indigo-400/30'
              }`}
            >
              {showClaimSetup ? (
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              ) : (
                <Lock className="w-5 h-5 text-indigo-400" />
              )}
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
              {showClaimSetup ? 'Claim Admin Access' : 'Admin Console Sign-In'}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {showClaimSetup
                ? 'First-time setup: claim ownership to unlock Admin Console, open Bot Settings, paste your Telegram Bot Token, and connect your webhook.'
                : 'Protected administrator workspace. Sign in to manage your Telegram bot, tasks, screenshot approvals, and payouts.'}
            </p>
          </div>

          {showClaimSetup && (
            <div className="space-y-3">
              <button
                type="button"
                disabled={claimingAdmin}
                onClick={() => void handleFirstRunClaimAdmin()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {claimingAdmin ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>{claimingAdmin ? 'Claiming Admin…' : 'Claim Admin'}</span>
              </button>

              <p className="text-[11px] text-zinc-500 text-center">
                One-time button · Permanently locks and hides after ownership is claimed.
              </p>

              <div className="relative flex items-center justify-center pt-1">
                <span className="h-px w-full bg-white/10" />
                <span className="px-3 text-[11px] uppercase tracking-wider text-zinc-500 bg-[#0f111a] shrink-0">
                  or passcode
                </span>
                <span className="h-px w-full bg-white/10" />
              </div>
            </div>
          )}

          {!showClaimSetup && adminAuth?.can_telegram_unlock && (
            <div className="space-y-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleAdminTelegramUnlock()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>Unlock with Authorized Telegram Admin</span>
              </button>

              <div className="relative flex items-center justify-center">
                <span className="h-px w-full bg-white/10" />
                <span className="px-3 text-[11px] uppercase tracking-wider text-zinc-500 bg-[#0f111a] shrink-0">
                  or passcode
                </span>
                <span className="h-px w-full bg-white/10" />
              </div>
            </div>
          )}

          <form onSubmit={handleAdminPasswordLogin} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Admin Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter administrator password"
                className={INPUT_CLASS}
              />
            </label>

            <button
              type="submit"
              disabled={signingIn || !adminPassword.trim()}
              className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-white/[0.06] disabled:text-zinc-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors shadow-sm shadow-indigo-500/25 disabled:shadow-none"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>{signingIn ? 'Verifying…' : 'Sign In'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-white/10 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Mini App</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const filteredSubmissions = submissions.filter((s) =>
    submissionFilter === 'all' ? true : s.status === submissionFilter
  );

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

  function renderTaskTypePill(type: TaskVerificationType) {
    if (type === 'auto_join') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
          <ShieldCheck className="w-3 h-3" />
          Auto Verify
        </span>
      );
    }
    if (type === 'view_redirect') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-violet-500/10 text-violet-300 border border-violet-500/25 whitespace-nowrap">
          <Eye className="w-3 h-3" />
          Views Redirect
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-400/25 whitespace-nowrap">
        <Camera className="w-3 h-3" />
        Manual Screenshot
      </span>
    );
  }

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | string;
    badgeTone?: 'amber' | 'emerald' | 'zinc';
  }> = [
    {
      id: 'submissions',
      label: 'Submissions',
      icon: ClipboardCheck,
      badge: overview?.pending_submissions ?? 0,
      badgeTone: (overview?.pending_submissions ?? 0) > 0 ? 'amber' : 'zinc',
    },
    {
      id: 'tasks',
      label: 'Tasks',
      icon: ListChecks,
      badge: tasks.length,
      badgeTone: 'zinc',
    },
    {
      id: 'bot',
      label: 'Bot Settings',
      icon: Bot,
      badge: botWebhookConnected ? 'Live' : undefined,
      badgeTone: 'emerald',
    },
    {
      id: 'withdrawals',
      label: 'Withdrawals',
      icon: ArrowUpRight,
      badge: overview?.pending_withdrawals ?? 0,
      badgeTone: (overview?.pending_withdrawals ?? 0) > 0 ? 'amber' : 'zinc',
    },
    {
      id: 'deposits',
      label: 'Deposits',
      icon: ArrowDownLeft,
      badge: overview?.pending_deposits ?? 0,
      badgeTone: (overview?.pending_deposits ?? 0) > 0 ? 'amber' : 'zinc',
    },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  function renderBadge(badge: number | string | undefined, tone: 'amber' | 'emerald' | 'zinc' = 'zinc') {
    if (badge === undefined) return null;
    const toneClass =
      tone === 'emerald'
        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
        : tone === 'amber'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/25'
        : 'bg-white/[0.06] text-zinc-400 border-white/10';
    return (
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-mono tabular-nums font-medium border shrink-0 ${toneClass}`}
      >
        {badge}
      </span>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Dedicated SaaS Admin Sidebar (Desktop) */}
      <aside
        aria-label="Admin Navigation"
        className="hidden lg:flex lg:flex-col w-60 shrink-0 lg:sticky lg:top-20 rounded-2xl bg-[#0f111a] border border-white/10 p-4 space-y-5"
      >
        <div className="px-2 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Admin Console
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 pl-4">Workspace controls</p>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-all border ${
                  active
                    ? 'bg-indigo-500/15 text-indigo-100 border-indigo-400/30 shadow-sm shadow-indigo-950/30'
                    : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-400' : 'text-zinc-500'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {renderBadge(item.badge, item.badgeTone)}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-1">
          <Link
            href="/"
            className="w-full min-h-[38px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] flex items-center gap-2.5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-zinc-500" />
            <span>Back to Mini App</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleAdminLogout()}
            className="w-full min-h-[38px] px-3 rounded-xl text-xs font-medium text-rose-400/90 hover:text-rose-300 hover:bg-rose-500/10 flex items-center gap-2.5 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 min-w-0 w-full space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
              {navItems.find((n) => n.id === tab)?.label ?? 'Admin console'}
            </h1>
            <p className="text-sm text-zinc-400 mt-0.5">
              Manage Telegram Bot webhook, tasks, screenshot reviews, payouts, and branding.
            </p>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href="/"
              className="min-h-[38px] px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>App</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleAdminLogout()}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.03] hover:bg-rose-500/10 border border-white/10 text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Mobile Scrollable Tab Pills */}
        <div className="lg:hidden flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.03] border border-white/10 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="font-mono text-[10px] opacity-80">({item.badge})</span>
                )}
              </button>
            );
          })}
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
              className="rounded-2xl border border-indigo-400/30 bg-gradient-to-r from-indigo-500/[0.12] via-violet-500/[0.06] to-white/[0.02] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0 mt-0.5">
                  {updateStarted ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  ) : updatingSite ? (
                    <Loader2 className="w-5 h-5 text-indigo-300 animate-spin" />
                  ) : (
                    <ArrowUpCircle className="w-5 h-5 text-indigo-300" />
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-50">
                      {updateStarted ? 'Update in progress' : 'New update available'}
                    </h2>
                    <span className="rounded-full px-2 py-0.5 font-mono tabular-nums text-[10px] font-medium bg-indigo-500/15 text-indigo-200 border border-indigo-400/25">
                      {formatVersion(updateInfo.current_version)} →{' '}
                      {formatVersion(updateInfo.latest_version)}
                    </span>
                  </div>

                  {updatingSite ? (
                    <p className="text-xs text-indigo-200 leading-relaxed">
                      Updating your site... Your data stays completely safe
                    </p>
                  ) : updateStarted ? (
                    <p className="text-xs text-emerald-300 leading-relaxed">
                      Your site is updating in the background. Your data stays completely safe — refresh in a moment to use the new release.
                    </p>
                  ) : (
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {updateInfo.release_notes ||
                        'Performance improvements, reliability upgrades, and the latest features are ready to install.'}
                    </p>
                  )}
                </div>
              </div>

              {!updateStarted && (
                <button
                  type="button"
                  disabled={updatingSite}
                  onClick={() => void handleTriggerUpdate()}
                  className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-sm shadow-indigo-500/25"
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
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* 4 Glassmorphic Stat Summary Cards */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 flex items-start justify-between gap-3 hover:border-white/20 transition-colors">
            <div>
              <p className="text-xs font-medium text-zinc-400">Total members</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-zinc-50 mt-1.5">
                {overview?.total_users ?? '—'}
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-indigo-400" />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 flex items-start justify-between gap-3 hover:border-white/20 transition-colors">
            <div>
              <p className="text-xs font-medium text-zinc-400">Active tasks</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-400 mt-1.5">
                {overview?.active_tasks ?? '—'}
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <ListChecks className="w-4 h-4 text-emerald-400" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTab('submissions')}
            className="text-left rounded-2xl border border-white/10 hover:border-indigo-400/35 bg-white/[0.03] p-4 sm:p-5 flex items-start justify-between gap-3 transition-colors"
          >
            <div>
              <p className="text-xs font-medium text-zinc-400">Pending proofs</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-violet-300 mt-1.5">
                {overview?.pending_submissions ?? '—'}
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-400/20 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4 text-violet-300" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab('withdrawals')}
            className="text-left rounded-2xl border border-white/10 hover:border-amber-400/35 bg-white/[0.03] p-4 sm:p-5 flex items-start justify-between gap-3 transition-colors"
          >
            <div>
              <p className="text-xs font-medium text-zinc-400">Pending payouts</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-amber-300 mt-1.5">
                {overview?.pending_withdrawals ?? '—'}
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4 text-amber-300" />
            </div>
          </button>
        </div>

        {/* Full Performance Analyst Card */}
        <AnalystCard variant="full" />

        {/* TAB CONTENT */}
        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-14 rounded-2xl bg-white/[0.03] border border-white/10" />
            <div className="h-56 rounded-2xl bg-white/[0.03] border border-white/10" />
          </div>
        ) : tab === 'submissions' ? (
          /* SUBMISSIONS REVIEW QUEUE WITH BASE64 SCREENSHOT PREVIEW & LIGHTBOX */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'pending', label: 'Pending' },
                    { id: 'approved', label: 'Approved' },
                    { id: 'rejected', label: 'Rejected' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubmissionFilter(f.id)}
                    className={`min-h-[34px] px-3.5 rounded-full text-xs font-medium border transition-colors ${
                      submissionFilter === f.id
                        ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200'
                        : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-zinc-400 tabular-nums">
                {filteredSubmissions.length} submission{filteredSubmissions.length === 1 ? '' : 's'}
              </span>
            </div>

            {filteredSubmissions.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center space-y-2">
                <ClipboardCheck className="w-7 h-7 text-zinc-500 mx-auto" />
                <p className="text-sm font-medium text-zinc-200">No submissions in this queue</p>
                <p className="text-xs text-zinc-400">
                  Manual screenshot proofs submitted by members will appear here for fast approval.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubmissions.map((sub) => (
                  <motion.div
                    key={sub.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 space-y-4 hover:border-white/20 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        {/* Clickable Base64 Screenshot Preview Thumbnail */}
                        {sub.proof_image_base64 ? (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(sub.proof_image_base64!)}
                            aria-label="Open full-size proof screenshot"
                            className="relative w-24 h-24 rounded-xl overflow-hidden border border-white/15 bg-[#0b0d14] shrink-0 group"
                          >
                            <img
                              src={sub.proof_image_base64}
                              alt={`Proof screenshot from ${sub.worker_name || sub.worker_tg_id}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <ZoomIn className="w-5 h-5 text-white" />
                            </span>
                          </button>
                        ) : (
                          <div className="w-16 h-16 rounded-xl border border-white/10 bg-[#0b0d14] flex items-center justify-center shrink-0">
                            <ImageIcon className="w-5 h-5 text-zinc-600" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-zinc-100 truncate">
                              {sub.task_title || `Task #${sub.task_id}`}
                            </h3>
                            {sub.task_type && renderTaskTypePill(sub.task_type)}
                          </div>

                          <p className="text-xs text-zinc-400">
                            <span className="text-zinc-200 font-medium">
                              {sub.worker_name || 'Member'}
                            </span>
                            {sub.worker_username ? ` (@${sub.worker_username})` : ''}
                            <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                              ·
                            </span>
                            <span className="font-mono">ID {sub.worker_tg_id}</span>
                            <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-emerald-400 font-medium">
                              +{formatUsdt(sub.reward_usdt)} USDT
                            </span>
                            <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                              ·
                            </span>
                            <span>{formatRelativeDate(sub.created_at)}</span>
                          </p>

                          <div className="text-xs text-zinc-200 bg-[#0b0d14] rounded-xl px-3.5 py-2.5 border border-white/[0.08] flex flex-wrap items-center gap-2">
                            <span>{sub.proof_text}</span>
                            {sub.proof_url && (
                              <button
                                type="button"
                                onClick={() => openExternalUrl(sub.proof_url!)}
                                className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                              >
                                Open link
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {sub.review_note && (
                            <p className="text-xs text-rose-300">
                              Review note: {sub.review_note}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Approve / Reject Controls */}
                      <div className="flex items-center gap-2 shrink-0">
                        {sub.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={reviewingSubId === sub.id}
                              onClick={() => void handleReviewSubmission(sub.id, 'approved')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                            >
                              {reviewingSubId === sub.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={reviewingSubId === sub.id}
                              onClick={() => {
                                if (rejectTargetId === sub.id) {
                                  setRejectTargetId(null);
                                  setRejectReason('');
                                } else {
                                  setRejectTargetId(sub.id);
                                  setRejectReason('');
                                }
                              }}
                              className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/15 hover:text-rose-300 border border-white/10 text-zinc-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </>
                        ) : (
                          <StatusText status={sub.status} />
                        )}
                      </div>
                    </div>

                    {/* Optional Rejection Reason Drawer */}
                    <AnimatePresence>
                      {rejectTargetId === sub.id && sub.status === 'pending' && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                            <input
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Optional rejection reason (e.g. screenshot unclear or wrong channel)"
                              className={`flex-1 text-xs ${INPUT_CLASS}`}
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={reviewingSubId === sub.id}
                                onClick={() =>
                                  void handleReviewSubmission(sub.id, 'rejected', rejectReason)
                                }
                                className="min-h-[40px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold transition-colors"
                              >
                                Confirm Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTargetId(null);
                                  setRejectReason('');
                                }}
                                className="min-h-[40px] px-3 rounded-xl text-xs text-zinc-400 hover:text-zinc-200"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'tasks' ? (
          /* ADMIN TASKS TABLE FOR ALL 3 TASK TYPES */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">All Tasks</h2>
                <p className="text-xs text-zinc-400">
                  Create, edit, pause, feature, or remove Auto Verify, Views Redirect, and Screenshot tasks.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateTask}
                className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm shadow-indigo-500/25"
              >
                <Plus className="w-4 h-4" />
                <span>Create Task</span>
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
              {tasks.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-zinc-200">No tasks created yet</p>
                  <p className="text-xs text-zinc-400">
                    Click Create Task above to add an Auto Verify, Views Redirect, or Manual Screenshot task.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] font-medium uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                        <th className="py-3 px-4">Task</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Reward</th>
                        <th className="py-3 px-4">Slots</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-sm">
                      {tasks.map((t) => (
                        <tr key={t.id} className="hover:bg-white/[0.025] transition-colors">
                          <td className="py-3.5 px-4 max-w-[260px]">
                            <p className="font-medium text-zinc-100 truncate">{t.title}</p>
                            <p className="text-xs text-zinc-500 truncate mt-0.5">
                              {CATEGORY_LABELS[t.category]}
                              {t.chat_id ? ` · ${t.chat_id}` : ''}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            {renderTaskTypePill(t.task_type || 'manual_ss')}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-emerald-400 whitespace-nowrap">
                            {formatUsdt(t.reward_usdt)} USDT
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-zinc-300 whitespace-nowrap">
                            {t.remaining_slots}/{t.total_slots}
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusText status={t.status} />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="Edit task"
                                aria-label="Edit task"
                                onClick={() => openEditTask(t)}
                                className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-zinc-300 hover:text-white inline-flex items-center justify-center transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title={t.featured === 1 ? 'Unfeature' : 'Feature on Home'}
                                aria-label={t.featured === 1 ? 'Unfeature task' : 'Feature task'}
                                onClick={() =>
                                  void handleTaskPatch(t.id, { featured: t.featured !== 1 })
                                }
                                className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                                  t.featured === 1
                                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                                    : 'bg-white/[0.04] border-white/10 text-zinc-400 hover:text-amber-300'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                              {t.status !== 'cancelled' && t.status !== 'completed' && (
                                <button
                                  type="button"
                                  title={t.status === 'active' ? 'Pause task' : 'Resume task'}
                                  aria-label={t.status === 'active' ? 'Pause task' : 'Resume task'}
                                  onClick={() =>
                                    void handleTaskPatch(t.id, {
                                      status: t.status === 'active' ? 'paused' : 'active',
                                    })
                                  }
                                  className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-zinc-300 inline-flex items-center justify-center transition-colors"
                                >
                                  {t.status === 'active' ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 text-emerald-400" />
                                  )}
                                </button>
                              )}
                              {t.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  title="Delete task"
                                  aria-label="Delete task"
                                  onClick={() => void handleTaskDelete(t.id)}
                                  className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 text-rose-400 inline-flex items-center justify-center transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'bot' ? (
          /* DEDICATED /admin -> Bot Settings TAB */
          <div className="max-w-3xl space-y-5">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5 text-indigo-400" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-zinc-100">Telegram Bot Settings</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Host your Telegram Bot `/start` command and Mini App launcher directly from this site with zero extra servers.
                    </p>
                  </div>
                </div>

                <div
                  className={`self-start sm:self-auto rounded-full px-3.5 py-1.5 border text-xs font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap ${
                    botWebhookConnected
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-zinc-500/10 border-white/10 text-zinc-400'
                  }`}
                >
                  {botWebhookConnected ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Webhook className="w-3.5 h-3.5 text-zinc-500" />
                  )}
                  <span>{botWebhookConnected ? 'Webhook Connected' : 'Not Connected'}</span>
                </div>
              </div>

              <div className="rounded-xl bg-[#0b0d14] border border-white/10 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-indigo-300">
                    Telegram Bot Webhook URL
                  </span>
                  <span className="text-[11px] text-zinc-500">Auto-detected</span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-xs text-zinc-200 bg-[#0f111a] px-3 py-2.5 rounded-lg border border-white/10">
                    {botWebhookUrl || telegramWebhookEndpoint}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue(botWebhookUrl || telegramWebhookEndpoint, 'bot-webhook')
                    }
                    className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'bot-webhook' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'bot-webhook' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  When members send <span className="font-mono text-zinc-200">/start</span> to your bot, it automatically registers them (including <span className="font-mono text-zinc-200">ref_&lt;id&gt;</span> referrals) and sends an interactive Open Mini App button.
                </p>
              </div>

              <form onSubmit={handleConnectWebhook} className="space-y-4">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-300">Telegram Bot Token</span>
                    <span
                      className={`text-[11px] font-medium ${
                        secretStatus.bot ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {secretStatus.bot ? 'Saved (Encrypted)' : 'Not configured'}
                    </span>
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={botTokenInput}
                    onChange={(e) => setBotTokenInput(e.target.value)}
                    placeholder={
                      secretStatus.bot
                        ? 'Leave blank to reconnect with saved encrypted token, or paste a new token'
                        : 'Paste Bot Token from @BotFather (e.g. 123456:ABC-DEF...)'
                    }
                    className={`${INPUT_CLASS} font-mono text-xs`}
                  />
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-zinc-400">
                    {settingsForm.bot_username ? (
                      <>
                        Active bot:{' '}
                        <span className="font-mono text-indigo-300">
                          @{settingsForm.bot_username.replace(/^@/, '')}
                        </span>
                      </>
                    ) : (
                      'Bot username is detected automatically on connect.'
                    )}
                  </p>

                  <button
                    type="submit"
                    disabled={connectingWebhook}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-sm shadow-emerald-500/20"
                  >
                    {connectingWebhook ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Connecting Webhook…</span>
                      </>
                    ) : (
                      <>
                        <Webhook className="w-4 h-4" />
                        <span>Connect / Set Webhook</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : tab === 'withdrawals' ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
            {withdrawals.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-400">No withdrawal requests.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] font-medium uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Net Amount</th>
                      <th className="py-3 px-4">BEP20 Address</th>
                      <th className="py-3 px-4">Requested</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-sm">
                    {withdrawals.map((w) => (
                      <tr key={w.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-zinc-100">{w.user_name}</p>
                          <p className="text-[11px] font-mono text-zinc-500">{w.tg_user_id}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-emerald-400 whitespace-nowrap">
                          {formatUsdt(w.net_amount_usdt)} USDT
                          <span className="block text-[10px] text-zinc-500">
                            of {formatUsdt(w.amount_usdt)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-300">
                          {shortAddress(w.bep20_address, 8, 6)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-400 whitespace-nowrap">
                          {formatRelativeDate(w.created_at)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={w.status} />
                        </td>
                        <td className="py-3.5 px-4">
                          {w.status === 'pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="Approve payout"
                                aria-label="Approve withdrawal"
                                onClick={() => void handleWithdrawalDecision(w.id, 'approved')}
                                className="h-8 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                title="Reject payout"
                                aria-label="Reject withdrawal"
                                onClick={() => void handleWithdrawalDecision(w.id, 'rejected')}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/15 hover:text-rose-300 border border-white/10 text-zinc-300 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-zinc-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'deposits' ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
            {deposits.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-400">No deposit records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] font-medium uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Method / Ref</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-sm">
                    {deposits.map((d) => (
                      <tr key={d.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-zinc-100">{d.user_name}</p>
                          <p className="text-[11px] font-mono text-zinc-500">{d.tg_user_id}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-emerald-400 whitespace-nowrap">
                          +{formatUsdt(d.amount_usdt)} USDT
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-300">
                          <span className="block">
                            {d.method === 'takapay_bep20' ? 'TakaPay BEP20' : 'Manual TX'}
                          </span>
                          {(d.tx_hash || d.provider_payment_id) && (
                            <span className="font-mono text-[11px] text-zinc-500">
                              {d.tx_hash ? shortAddress(d.tx_hash, 8, 6) : d.provider_payment_id}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-400 whitespace-nowrap">
                          {formatRelativeDate(d.created_at)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={d.status} />
                        </td>
                        <td className="py-3.5 px-4">
                          {d.status === 'pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDepositAction(d.id, 'confirm')}
                                className="h-8 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDepositAction(d.id, 'fail')}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/15 hover:text-rose-300 border border-white/10 text-zinc-300 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                                Fail
                              </button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-zinc-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'users' ? (
          <div className="space-y-4">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, @username, email, or ID"
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
              {filteredUsers.length === 0 ? (
                <p className="p-8 text-center text-sm text-zinc-400">No members found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] font-medium uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                        <th className="py-3 px-4">Member</th>
                        <th className="py-3 px-4">ID</th>
                        <th className="py-3 px-4">Balance</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-sm">
                      {filteredUsers.map((u) => (
                        <tr key={u.tg_user_id} className="hover:bg-white/[0.025] transition-colors">
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-zinc-100">
                              {u.first_name} {u.last_name || ''}
                            </p>
                            <p className="text-xs text-zinc-500 truncate">
                              {u.email ? u.email : u.username ? `@${u.username}` : 'No handle'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-400">
                            {u.tg_user_id}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-emerald-400 whitespace-nowrap">
                            {formatUsdt(u.wallet_balance)} USDT
                          </td>
                          <td className="py-3.5 px-4">
                            {u.is_banned === 1 ? (
                              <StatusText status="suspended" />
                            ) : (
                              <StatusText status="active" />
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="Adjust balance"
                                aria-label="Adjust balance"
                                onClick={() => {
                                  setAdjustTarget(u);
                                  setAdjustDelta('');
                                  setAdjustNote('');
                                }}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-indigo-500/15 hover:text-indigo-200 border border-white/10 text-xs font-medium text-zinc-200 inline-flex items-center gap-1 transition-colors"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                Adjust
                              </button>
                              <button
                                type="button"
                                title={u.is_banned === 1 ? 'Restore account' : 'Suspend account'}
                                aria-label={u.is_banned === 1 ? 'Restore account' : 'Suspend account'}
                                onClick={() => void handleToggleBan(u)}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 text-xs text-zinc-300 hover:text-rose-300 inline-flex items-center gap-1 transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                {u.is_banned === 1 ? 'Restore' : 'Suspend'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* SETTINGS TAB: Site Branding, TakaPulse, Google Login, Domain & API Docs, Payments & Fees */
          <div className="space-y-5 max-w-4xl">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.03] border border-white/10 overflow-x-auto">
              {(
                [
                  { id: 'branding', label: 'Site Branding', icon: Palette },
                  { id: 'takapulse', label: 'TakaPulse', icon: CreditCard },
                  { id: 'google', label: 'Google Login', icon: KeyRound },
                  { id: 'domain', label: 'Domain & API Docs', icon: Globe },
                  { id: 'payments', label: 'Payments & Fees', icon: SlidersHorizontal },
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
                        ? 'bg-indigo-500/15 text-indigo-100 border border-indigo-400/30'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>

            {settingsSection === 'takapulse' ? (
              <form
                onSubmit={handleSaveTakaPulse}
                className="rounded-2xl border border-white/10 bg-[#0f111a] p-5 sm:p-6 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-zinc-100">
                        TakaPulse Payment Gateway
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                          takaPulseForm.takapulse_enabled &&
                          takaPulseForm.takapulse_base_url.trim() &&
                          hasTakaPulseBrandKey
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-zinc-500/10 border-white/10 text-zinc-400'
                        }`}
                      >
                        {takaPulseForm.takapulse_enabled &&
                        takaPulseForm.takapulse_base_url.trim() &&
                        hasTakaPulseBrandKey
                          ? 'Active'
                          : takaPulseForm.takapulse_enabled
                          ? 'Needs Credentials'
                          : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      Connect your TakaPulse app for live BEP20 checkout creation and automatic deposit webhook confirmation.
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={takaPulseForm.takapulse_enabled}
                    onClick={() => {
                      setTakaPulseNotice(null);
                      setTakaPulseForm((prev) => ({
                        ...prev,
                        takapulse_enabled: !prev.takapulse_enabled,
                      }));
                    }}
                    className={`self-start sm:self-auto rounded-full px-4 py-1.5 border text-xs font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors ${
                      takaPulseForm.takapulse_enabled
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-zinc-500/10 border-white/10 text-zinc-400'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        takaPulseForm.takapulse_enabled ? 'bg-emerald-400' : 'bg-zinc-500'
                      }`}
                    />
                    <span>
                      {takaPulseForm.takapulse_enabled
                        ? 'Enable TakaPulse: On'
                        : 'Enable TakaPulse: Off'}
                    </span>
                  </button>
                </div>

                {takaPulseNotice && (
                  <div
                    role="status"
                    className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
                      takaPulseNotice.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    {takaPulseNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <X className="w-4 h-4 shrink-0" />
                    )}
                    <span>{takaPulseNotice.message}</span>
                  </div>
                )}

                <div className="space-y-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">App Base URL</span>
                    <input
                      type="url"
                      value={takaPulseForm.takapulse_base_url}
                      onChange={(e) => {
                        setTakaPulseNotice(null);
                        setTakaPulseForm((prev) => ({
                          ...prev,
                          takapulse_base_url: e.target.value,
                        }));
                      }}
                      onBlur={(e) =>
                        setTakaPulseForm((prev) => ({
                          ...prev,
                          takapulse_base_url: e.target.value.trim().replace(/\/+$/, ''),
                        }))
                      }
                      placeholder="https://pay.yourdomain.com"
                      className={`${INPUT_CLASS} font-mono text-xs`}
                    />
                    <span className="block text-[11px] text-zinc-500">
                      Normalized automatically with no trailing slash.
                    </span>
                  </label>

                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-300">Brand Key</span>
                      <span
                        className={`text-[11px] font-medium ${
                          hasTakaPulseBrandKey ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {hasTakaPulseBrandKey ? 'Saved (leave blank to keep)' : 'Not configured'}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        type={showTakaPulseBrandKey ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={takaPulseForm.takapulse_brand_key}
                        onChange={(e) => {
                          setTakaPulseNotice(null);
                          setTakaPulseForm((prev) => ({
                            ...prev,
                            takapulse_brand_key: e.target.value,
                          }));
                        }}
                        placeholder={
                          hasTakaPulseBrandKey
                            ? '•••••••••••••••••••• (Saved — enter a new key to replace)'
                            : 'Enter TakaPulse Brand Key'
                        }
                        className={`${INPUT_CLASS} font-mono text-xs pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowTakaPulseBrandKey((v) => !v)}
                        aria-label={showTakaPulseBrandKey ? 'Hide Brand Key' : 'Show Brand Key'}
                        className="absolute right-2 h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
                      >
                        {showTakaPulseBrandKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </label>

                  <div className="rounded-xl bg-[#0b0d14] border border-white/10 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-indigo-300">Webhook URL</span>
                      <span className="text-[11px] text-zinc-500">Auto-detected</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={takaPulseWebhookUrl}
                        aria-label="TakaPulse Webhook URL"
                        onFocus={(e) => e.currentTarget.select()}
                        className="flex-1 min-w-0 font-mono text-xs text-zinc-200 bg-[#0f111a] px-3 py-2.5 rounded-lg border border-white/10 focus:outline-none focus:border-indigo-400"
                      />
                      <button
                        type="button"
                        onClick={() => void copyValue(takaPulseWebhookUrl, 'takapulse-webhook')}
                        className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedKey === 'takapulse-webhook' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'takapulse-webhook' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Paste this URL inside your TakaPulse merchant dashboard webhook settings.
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                  <p className="text-xs text-zinc-500">
                    Used dynamically for live BEP20 deposits and incoming webhooks.
                  </p>
                  <button
                    type="submit"
                    disabled={savingTakaPulse}
                    className="min-h-[42px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-indigo-500/25"
                  >
                    {savingTakaPulse ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{savingTakaPulse ? 'Saving…' : 'Save Settings'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 space-y-6"
              >
              {/* SECTION 1: SITE BRANDING */}
              {settingsSection === 'branding' && (
                <div className="space-y-6">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-zinc-100">Site Branding</h2>
                    <p className="text-xs text-zinc-400">
                      Customize your brand identity. Your uploaded logo automatically updates across the header, sidebar, checkout card, and footer.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Site Name</span>
                      <input
                        required
                        maxLength={60}
                        value={settingsForm.site_name}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, site_name: e.target.value })
                        }
                        placeholder="Task Bot"
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Site Tagline</span>
                      <input
                        maxLength={140}
                        value={settingsForm.site_tagline}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, site_tagline: e.target.value })
                        }
                        placeholder="Complete tasks and settle instantly in USDT."
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Site Logo Upload */}
                    <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-4 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-medium text-zinc-100">Site Logo</h3>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            PNG, JPG, SVG, or WebP (max 1.5 MB)
                          </p>
                        </div>
                        <div className="w-12 h-12 rounded-xl border border-white/10 bg-[#0f111a] overflow-hidden flex items-center justify-center shrink-0">
                          {brandingPreview.logoUrl ? (
                            <img
                              src={brandingPreview.logoUrl}
                              alt="Uploaded site logo"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-1"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-zinc-500" />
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
                          className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50"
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
                            className="min-h-[38px] px-3 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Favicon Upload */}
                    <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-4 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-medium text-zinc-100">Browser Favicon</h3>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            PNG, ICO, or SVG (max 512 KB)
                          </p>
                        </div>
                        <div className="w-12 h-12 rounded-xl border border-white/10 bg-[#0f111a] overflow-hidden flex items-center justify-center shrink-0">
                          {brandingPreview.faviconUrl ? (
                            <img
                              src={brandingPreview.faviconUrl}
                              alt="Uploaded site favicon"
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 object-contain"
                            />
                          ) : (
                            <Globe className="w-5 h-5 text-zinc-500" />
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
                          className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50"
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
                            className="min-h-[38px] px-3 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center gap-1.5"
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
                      <h2 className="text-base font-semibold text-zinc-100">Google Login</h2>
                      <p className="text-xs text-zinc-400">
                        Let members sign in with one click using Google alongside Telegram. Credentials are encrypted at rest and never exposed in the browser.
                      </p>
                    </div>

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
                      className={`self-start sm:self-auto rounded-full px-4 py-1.5 border text-xs font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors ${
                        settingsForm.google_login_enabled
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-zinc-500/10 border-white/10 text-zinc-400'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          settingsForm.google_login_enabled ? 'bg-emerald-400' : 'bg-zinc-500'
                        }`}
                      />
                      <span>{settingsForm.google_login_enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#0b0d14] border border-white/10 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-indigo-300">
                        Authorized Redirect URI
                      </span>
                      <span className="text-[11px] text-zinc-500">Auto-detected</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 truncate font-mono text-xs text-zinc-200 bg-[#0f111a] px-3 py-2.5 rounded-lg border border-white/10">
                        {googleRedirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyValue(googleRedirectUri, 'google-redirect')}
                        className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedKey === 'google-redirect' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'google-redirect' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Google Client ID</span>
                      <input
                        value={settingsForm.google_client_id}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, google_client_id: e.target.value })
                        }
                        placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-300">
                          Google Client Secret
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            secretStatus.googleSecret ? 'text-emerald-400' : 'text-zinc-500'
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
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* SECTION 3: AUTO-DETECTED DOMAIN, WEBHOOKS & API DOCS */}
              {settingsSection === 'domain' && (
                <div className="space-y-6">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-zinc-100">
                      Live Domain, Webhooks & API Snippets
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Your live site address is detected automatically for Telegram webhooks, OAuth callbacks, and API snippets.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-[#0b0d14] border border-white/10 p-3.5 space-y-1">
                      <p className="text-[11px] text-zinc-400">Active detected origin</p>
                      <p className="font-mono text-xs text-indigo-300 truncate">{effectiveOrigin}</p>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">
                        Optional Site URL Override
                      </span>
                      <input
                        type="url"
                        value={settingsForm.site_url}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, site_url: e.target.value })
                        }
                        placeholder="Leave blank for automatic detection"
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Live Callback Endpoints
                    </h3>

                    {[
                      {
                        key: 'wh-telegram',
                        label: 'Telegram Bot Webhook URL',
                        url: telegramWebhookEndpoint,
                      },
                      {
                        key: 'wh-takapulse',
                        label: 'TakaPulse Payment Webhook URL',
                        url: takaPulseWebhookUrl,
                      },
                      {
                        key: 'cb-google',
                        label: 'Google OAuth Redirect URI',
                        url: googleRedirectUri,
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="rounded-xl bg-[#0b0d14] border border-white/10 p-3.5 space-y-1.5"
                      >
                        <p className="text-xs font-medium text-zinc-300">{item.label}</p>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 min-w-0 truncate font-mono text-xs text-zinc-200 bg-[#0f111a] px-3 py-2 rounded-lg border border-white/10">
                            {item.url}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyValue(item.url, item.key)}
                            className="min-h-[36px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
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

                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-indigo-400" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Quick API cURL Examples
                      </h3>
                    </div>

                    {[
                      { key: 'curl-health', title: 'Check Service Health', cmd: curlHealth },
                      {
                        key: 'curl-branding',
                        title: 'Fetch Public Branding Config',
                        cmd: curlBranding,
                      },
                      {
                        key: 'curl-webhook',
                        title: 'Send BEP20 Payment Webhook',
                        cmd: curlWebhook,
                      },
                    ].map((snippet) => (
                      <div
                        key={snippet.key}
                        className="rounded-xl bg-[#0b0d14] border border-white/10 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-200">{snippet.title}</span>
                          <button
                            type="button"
                            onClick={() => void copyValue(snippet.cmd, snippet.key)}
                            className="text-xs font-medium text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
                          >
                            {copiedKey === snippet.key ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === snippet.key ? 'Copied' : 'Copy cURL'}</span>
                          </button>
                        </div>
                        <pre className="font-mono text-[11px] leading-relaxed text-zinc-300 bg-[#0f111a] p-3 rounded-lg border border-white/10 overflow-x-auto">
                          {snippet.cmd}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SECTION 4: PAYMENTS & FEES */}
              {settingsSection === 'payments' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-zinc-100">
                        Wallet limits &amp; fallback gateway
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Configure deposit/withdrawal thresholds, BEP20 fallback address, and support handle.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSettingsSection('takapulse')}
                      className="self-start sm:self-auto min-h-[36px] px-3.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>TakaPulse Settings</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Payment Gateway URL</span>
                      <input
                        type="url"
                        value={settingsForm.payment_gateway_url}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, payment_gateway_url: e.target.value })
                        }
                        placeholder="https://takapay.yourdomain.com"
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">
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
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>

                    <label className="sm:col-span-2 block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">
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
                        className={`${INPUT_CLASS} font-mono text-xs`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Bot username</span>
                      <input
                        value={settingsForm.bot_username}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, bot_username: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Support handle</span>
                      <input
                        value={settingsForm.support_handle}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, support_handle: e.target.value })
                        }
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Min deposit (USDT)</span>
                      <input
                        type="number"
                        step="0.5"
                        value={settingsForm.min_deposit_usdt}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, min_deposit_usdt: e.target.value })
                        }
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Min withdraw (USDT)</span>
                      <input
                        type="number"
                        step="0.5"
                        value={settingsForm.min_withdraw_usdt}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, min_withdraw_usdt: e.target.value })
                        }
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Withdraw fee (%)</span>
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
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300">Referral bonus (%)</span>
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
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                <p className="text-xs text-zinc-500">
                  Changes take effect immediately across the site.
                </p>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="min-h-[42px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-indigo-500/25"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingSettings ? 'Saving…' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
            )}
          </div>
        )}
      </div>

      {/* CREATE / EDIT TASK MODAL */}
      <AnimatePresence>
        {taskEditorOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTaskEditorOpen(false)}
              className="absolute inset-0 bg-black/80"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleSaveAdminTask}
              className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#0f111a] p-5 sm:p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <h3 className="text-base font-semibold text-zinc-50">
                  {taskForm.id !== null ? `Edit Task #${taskForm.id}` : 'Create New Task'}
                </h3>
                <button
                  type="button"
                  onClick={() => setTaskEditorOpen(false)}
                  aria-label="Close modal"
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 3 Task Type Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      type: 'auto_join' as const,
                      title: 'Auto Verify Join',
                      desc: 'Instant Telegram channel/group membership check',
                      icon: ShieldCheck,
                      accent: 'text-emerald-400',
                    },
                    {
                      type: 'view_redirect' as const,
                      title: 'Views Verify',
                      desc: 'Instant reward when member opens Telegram post',
                      icon: Eye,
                      accent: 'text-violet-300',
                    },
                    {
                      type: 'manual_ss' as const,
                      title: 'Manual Verify',
                      desc: 'Member uploads compressed screenshot for review',
                      icon: Camera,
                      accent: 'text-indigo-400',
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = taskForm.task_type === item.type;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() =>
                        setTaskForm((prev) => ({
                          ...prev,
                          task_type: item.type,
                          category:
                            item.type === 'auto_join'
                              ? 'telegram_join'
                              : item.type === 'view_redirect'
                              ? 'visit_link'
                              : prev.category,
                        }))
                      }
                      className={`text-left p-3.5 rounded-xl border transition-all ${
                        active
                          ? 'bg-indigo-500/15 border-indigo-400/50'
                          : 'bg-[#0b0d14] border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon className={`w-4 h-4 ${item.accent}`} />
                        <span className="text-xs font-semibold text-zinc-100">{item.title}</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{item.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="sm:col-span-2 block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">Task Title</span>
                  <input
                    required
                    minLength={4}
                    maxLength={90}
                    value={taskForm.title}
                    onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                    placeholder={
                      taskForm.task_type === 'auto_join'
                        ? 'Join Official Announcement Channel'
                        : taskForm.task_type === 'view_redirect'
                        ? 'Read Today’s Pinned Announcement Post'
                        : 'Follow & Submit Proof Screenshot'
                    }
                    className={INPUT_CLASS}
                  />
                </label>

                {taskForm.task_type === 'auto_join' && (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">
                      Channel / Group ID or @username
                    </span>
                    <input
                      required
                      value={taskForm.chat_id}
                      onChange={(e) => setTaskForm({ ...taskForm, chat_id: e.target.value })}
                      placeholder="@YourChannel or -1001234567890"
                      className={`${INPUT_CLASS} font-mono text-xs`}
                    />
                  </label>
                )}

                <label
                  className={
                    taskForm.task_type === 'auto_join'
                      ? 'block space-y-1.5'
                      : 'sm:col-span-2 block space-y-1.5'
                  }
                >
                  <span className="text-xs font-medium text-zinc-300">
                    {taskForm.task_type === 'auto_join'
                      ? 'Channel / Group Invite URL'
                      : taskForm.task_type === 'view_redirect'
                      ? 'Target Telegram Post URL'
                      : 'Target Link URL'}
                  </span>
                  <input
                    required
                    type="url"
                    value={taskForm.target_url}
                    onChange={(e) => setTaskForm({ ...taskForm, target_url: e.target.value })}
                    placeholder={
                      taskForm.task_type === 'view_redirect'
                        ? 'https://t.me/YourChannel/42'
                        : 'https://t.me/YourChannel'
                    }
                    className={`${INPUT_CLASS} font-mono text-xs`}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">Category</span>
                  <select
                    value={taskForm.category}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, category: e.target.value as TaskCategory })
                    }
                    className={INPUT_CLASS}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">Reward (USDT)</span>
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={taskForm.reward_usdt}
                      onChange={(e) => setTaskForm({ ...taskForm, reward_usdt: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-emerald-400`}
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">Total Slots</span>
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={taskForm.total_slots}
                      onChange={(e) => setTaskForm({ ...taskForm, total_slots: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </label>
                </div>

                {taskForm.task_type === 'manual_ss' && (
                  <label className="sm:col-span-2 block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">
                      Screenshot Proof Instructions
                    </span>
                    <input
                      required
                      value={taskForm.proof_instructions}
                      onChange={(e) =>
                        setTaskForm({ ...taskForm, proof_instructions: e.target.value })
                      }
                      placeholder="e.g. Take a screenshot showing you followed the account"
                      className={INPUT_CLASS}
                    />
                  </label>
                )}

                <label className="sm:col-span-2 block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">
                    Description (optional)
                  </span>
                  <textarea
                    rows={2}
                    value={taskForm.description}
                    onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                    placeholder="Short guidance shown on the task card"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400 resize-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={taskForm.featured}
                    onChange={(e) => setTaskForm({ ...taskForm, featured: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 rounded"
                  />
                  <span className="text-xs font-medium text-zinc-300">
                    Highlight as Featured task on Home
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTaskEditorOpen(false)}
                    className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingTask}
                    className="min-h-[40px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 shadow-sm shadow-indigo-500/25"
                  >
                    {savingTask ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{taskForm.id !== null ? 'Save Changes' : 'Publish Task'}</span>
                  </button>
                </div>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* ADJUST BALANCE MODAL */}
      <AnimatePresence>
        {adjustTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAdjustTarget(null)}
              className="absolute inset-0 bg-black/80"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              onSubmit={handleAdjustBalance}
              className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#0f111a] p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Adjust Member Balance</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {adjustTarget.first_name} ({adjustTarget.tg_user_id}) · Current:{' '}
                    <span className="font-mono text-emerald-400">
                      {formatUsdt(adjustTarget.wallet_balance)} USDT
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  aria-label="Close modal"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">
                  Amount delta (use negative to deduct)
                </span>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  placeholder="e.g. 10 or -5"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Reason note</span>
                <input
                  required
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Manual adjustment note"
                  className={INPUT_CLASS}
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm shadow-indigo-500/25"
                >
                  Apply Balance Update
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Full-screen Clickable Lightbox for Base64 Screenshot Proofs */}
      <AnimatePresence>
        {lightboxImage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxImage(null)}
              className="absolute inset-0 bg-black/90"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.18 }}
              className="relative max-w-3xl w-full rounded-2xl bg-[#0f111a] border border-white/15 p-3 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close screenshot preview"
                className="absolute top-3 right-3 z-10 min-h-[40px] min-w-[40px] rounded-full bg-black/75 text-white hover:bg-black flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={lightboxImage}
                alt="Full-size submitted proof screenshot"
                className="w-full max-h-[82vh] object-contain rounded-xl"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
