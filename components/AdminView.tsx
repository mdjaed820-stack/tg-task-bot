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
  Camera,
  Lock,
  LogOut,
  ZoomIn,
  ExternalLink,
  Webhook,
  ClipboardCheck,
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
type SettingsSection = 'branding' | 'google' | 'domain' | 'payments';

interface AdminAuthStatus {
  authenticated: boolean;
  admin_id: string | null;
  passcode_configured: boolean;
  can_telegram_unlock: boolean;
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

export function AdminView() {
  const { notify, refreshSession } = useTelegramSession();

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

  // Admin Create/Edit Task modal/panel state
  const [taskEditorOpen, setTaskEditorOpen] = useState(false);
  const [taskForm, setTaskForm] = useState<TaskFormState>(EMPTY_TASK_FORM);
  const [savingTask, setSavingTask] = useState(false);

  // Bot Settings & Webhook state
  const [botTokenInput, setBotTokenInput] = useState('');
  const [botWebhookConnected, setBotWebhookConnected] = useState(false);
  const [botWebhookUrl, setBotWebhookUrl] = useState('');
  const [connectingWebhook, setConnectingWebhook] = useState(false);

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
      const [ov, ts, subs, ws, ds, us, st] = await Promise.all([
        apiRequest<{ overview: AdminOverview }>('/api/admin/overview'),
        apiRequest<{ tasks: TaskRecord[] }>('/api/admin/tasks'),
        apiRequest<{ submissions: TaskSubmissionRecord[] }>('/api/admin/submissions'),
        apiRequest<{ withdrawals: WithdrawalRecord[] }>('/api/admin/withdrawals'),
        apiRequest<{ deposits: DepositRecord[] }>('/api/admin/deposits'),
        apiRequest<{ users: UserRecord[] }>('/api/admin/users'),
        apiRequest<{ settings: SettingItem[]; detected_origin?: string }>('/api/admin/settings'),
      ]);
      setOverview(ov.overview);
      setTasks(ts.tasks);
      setSubmissions(subs.submissions);
      setWithdrawals(ws.withdrawals);
      setDeposits(ds.deposits);
      setUsers(us.users);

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
  const takapayWebhookUrl = `${effectiveOrigin}/api/webhooks/takapay`;

  const curlHealth = `curl -s "${effectiveOrigin}/api/health"`;
  const curlBranding = `curl -s "${effectiveOrigin}/api/branding"`;
  const curlWebhook = `curl -X POST "${takapayWebhookUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: YOUR_GATEWAY_API_KEY" \\\n  -d '{"payment_id":"inv_12345","status":"paid","tx_hash":"0x..."}'`;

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
        <div className="h-56 rounded-2xl bg-[#0e131f] border border-[#1d273b]" />
      </div>
    );
  }

  // Strict Admin Cookie Auth Gate
  if (!isAuthenticated) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-md mx-auto mt-10 sm:mt-16 rounded-2xl bg-[#0e131f] border border-[#24314a] p-6 sm:p-7 space-y-6 shadow-2xl"
      >
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-indigo-400" />
          </div>
          <h1 className="text-xl font-semibold text-slate-50">Admin Console Sign-In</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Protected administrator workspace. Sign in to manage your Telegram bot, tasks, screenshot approvals, and payouts.
          </p>
        </div>

        {adminAuth?.can_telegram_unlock && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleAdminTelegramUnlock()}
              className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#052016] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              <span>Unlock with Authorized Telegram Admin</span>
            </button>

            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-[#1d273b]" />
              <span className="px-3 text-[11px] uppercase tracking-wider text-slate-500 bg-[#0e131f] shrink-0">
                or passcode
              </span>
              <span className="h-px w-full bg-[#1d273b]" />
            </div>
          </div>
        )}

        <form onSubmit={handleAdminPasswordLogin} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Admin Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Enter administrator password"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
            />
          </label>

          <button
            type="submit"
            disabled={signingIn || !adminPassword.trim()}
            className="w-full min-h-[46px] rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:bg-[#1a2335] disabled:text-slate-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            <span>{signingIn ? 'Verifying…' : 'Sign In'}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-[#1a2335] text-center">
          <Link href="/" className="text-xs text-slate-400 hover:text-slate-200 transition-colors">
            Return to Mini App
          </Link>
        </div>
      </motion.div>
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
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          Auto Verify
        </span>
      );
    }
    if (type === 'view_redirect') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400">
          <Eye className="w-3.5 h-3.5" />
          Views Redirect
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300">
        <Camera className="w-3.5 h-3.5" />
        Manual Screenshot
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Lock / Sign Out */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">Admin console</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Manage Telegram Bot webhook, tasks, screenshot reviews, payouts, and branding.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleAdminLogout()}
          className="self-start sm:self-auto min-h-[40px] px-3.5 rounded-xl bg-[#0e131f] hover:bg-[#172136] border border-[#24314a] text-xs font-medium text-slate-300 hover:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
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
        <button
          type="button"
          onClick={() => setTab('submissions')}
          className="text-left rounded-2xl border border-[#1d273b] hover:border-indigo-500/40 bg-[#0e131f] p-4 sm:p-5 transition-colors"
        >
          <p className="text-xs text-slate-400">Pending proofs</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-400 mt-1">
            {overview?.pending_submissions ?? '—'}
          </p>
        </button>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5">
          <p className="text-xs text-slate-400">Pending payouts</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-400 mt-1">
            {overview?.pending_withdrawals ?? '—'}
          </p>
        </div>
      </div>

      {/* Full Analyst Card */}
      <AnalystCard variant="full" />

      {/* Admin Primary Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0e131f] border border-[#1d273b] overflow-x-auto">
        {(
          [
            {
              id: 'submissions',
              label: `Submissions (${overview?.pending_submissions ?? 0})`,
            },
            { id: 'tasks', label: `Tasks (${tasks.length})` },
            {
              id: 'bot',
              label: botWebhookConnected ? 'Bot Settings · Live' : 'Bot Settings',
            },
            { id: 'withdrawals', label: `Withdrawals (${overview?.pending_withdrawals ?? 0})` },
            { id: 'deposits', label: `Deposits (${overview?.pending_deposits ?? 0})` },
            { id: 'users', label: 'Users' },
            { id: 'settings', label: 'Settings' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'bg-indigo-500 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB CONTENT */}
      {loading ? (
        <div className="h-56 rounded-2xl bg-[#0e131f] border border-[#1d273b] animate-pulse" />
      ) : tab === 'submissions' ? (
        /* SUBMISSIONS REVIEW QUEUE WITH BASE64 SCREENSHOT PREVIEW & LIGHTBOX */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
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
                  className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium border transition-colors ${
                    submissionFilter === f.id
                      ? 'bg-[#172036] border-indigo-400/60 text-indigo-300'
                      : 'bg-[#0e131f] border-[#1d273b] text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              {filteredSubmissions.length} submission{filteredSubmissions.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredSubmissions.length === 0 ? (
            <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-10 text-center space-y-2">
              <ClipboardCheck className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-200">No submissions in this queue</p>
              <p className="text-xs text-slate-400">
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
                  className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0 flex-1">
                      {/* Clickable Base64 Screenshot Preview Thumbnail */}
                      {sub.proof_image_base64 ? (
                        <button
                          type="button"
                          onClick={() => setLightboxImage(sub.proof_image_base64!)}
                          aria-label="Open full-size proof screenshot"
                          className="relative w-24 h-24 rounded-xl overflow-hidden border border-[#2a3a5c] bg-[#090d16] shrink-0 group"
                        >
                          <img
                            src={sub.proof_image_base64}
                            alt={`Proof screenshot from ${sub.worker_name || sub.worker_tg_id}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <ZoomIn className="w-5 h-5 text-white" />
                          </span>
                        </button>
                      ) : (
                        <div className="w-16 h-16 rounded-xl border border-[#1d273b] bg-[#090d16] flex items-center justify-center shrink-0">
                          <ImageIcon className="w-5 h-5 text-slate-600" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-100 truncate">
                            {sub.task_title || `Task #${sub.task_id}`}
                          </h3>
                          {sub.task_type && renderTaskTypePill(sub.task_type)}
                        </div>

                        <p className="text-xs text-slate-400">
                          <span className="text-slate-200 font-medium">
                            {sub.worker_name || 'Member'}
                          </span>
                          {sub.worker_username ? ` (@${sub.worker_username})` : ''}
                          <span aria-hidden="true" className="mx-1.5 text-slate-600">
                            ·
                          </span>
                          <span className="font-mono">ID {sub.worker_tg_id}</span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-emerald-400 font-medium">
                            +{formatUsdt(sub.reward_usdt)} USDT
                          </span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-600">
                            ·
                          </span>
                          <span>{formatRelativeDate(sub.created_at)}</span>
                        </p>

                        <div className="text-xs text-slate-200 bg-[#090d16] rounded-xl px-3.5 py-2.5 border border-[#1c263a] flex flex-wrap items-center gap-2">
                          <span>{sub.proof_text}</span>
                          {sub.proof_url && (
                            <button
                              type="button"
                              onClick={() => openExternalUrl(sub.proof_url!)}
                              className="inline-flex items-center gap-1 text-cyan-400 hover:underline"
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
                            className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052016] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {reviewingSubId === sub.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4" />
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
                            className="min-h-[42px] px-4 rounded-xl bg-[#182133] hover:bg-rose-500/20 hover:text-rose-300 border border-[#28354f] text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <X className="w-4 h-4" />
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
                        <div className="pt-3 border-t border-[#1a2335] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                          <input
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Optional rejection reason (e.g. screenshot unclear or wrong channel)"
                            className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#090d16] border border-[#28354f] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={reviewingSubId === sub.id}
                              onClick={() =>
                                void handleReviewSubmission(sub.id, 'rejected', rejectReason)
                              }
                              className="min-h-[40px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold"
                            >
                              Confirm Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTargetId(null);
                                setRejectReason('');
                              }}
                              className="min-h-[40px] px-3 rounded-xl text-xs text-slate-400 hover:text-slate-200"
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
        /* ADMIN TASKS CRUD FOR ALL 3 TASK TYPES */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Manage tasks</h2>
              <p className="text-xs text-slate-400">
                Create, edit, or delete Auto Verify Join, Views Redirect, and Manual Screenshot tasks.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateTask}
              className="min-h-[42px] px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create Task</span>
            </button>
          </div>

          {/* Create / Edit Task Form Panel */}
          <AnimatePresence>
            {taskEditorOpen && (
              <motion.form
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleSaveAdminTask}
                className="rounded-2xl border border-indigo-500/40 bg-[#0e131f] p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-50">
                    {taskForm.id !== null ? `Edit Task #${taskForm.id}` : 'Create New Task'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTaskEditorOpen(false)}
                    className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-[#172136]"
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
                        accent: 'text-cyan-400',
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
                        className={`text-left p-3.5 rounded-xl border transition-colors ${
                          active
                            ? 'bg-[#151f36] border-indigo-400/70'
                            : 'bg-[#090d16] border-[#1d273b] hover:border-[#2c3b59]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 ${item.accent}`} />
                          <span className="text-xs font-semibold text-slate-100">{item.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="sm:col-span-2 block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Task Title</span>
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
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  {taskForm.task_type === 'auto_join' && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-300">
                        Channel / Group ID or @username
                      </span>
                      <input
                        required
                        value={taskForm.chat_id}
                        onChange={(e) => setTaskForm({ ...taskForm, chat_id: e.target.value })}
                        placeholder="@YourChannel or -1001234567890"
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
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
                    <span className="text-xs font-medium text-slate-300">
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
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">Category</span>
                    <select
                      value={taskForm.category}
                      onChange={(e) =>
                        setTaskForm({ ...taskForm, category: e.target.value as TaskCategory })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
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
                      <span className="text-xs font-medium text-slate-300">Reward (USDT)</span>
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={taskForm.reward_usdt}
                        onChange={(e) => setTaskForm({ ...taskForm, reward_usdt: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-emerald-400 focus:outline-none focus:border-indigo-400"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-300">Total Slots</span>
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={taskForm.total_slots}
                        onChange={(e) => setTaskForm({ ...taskForm, total_slots: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-indigo-400"
                      />
                    </label>
                  </div>

                  {taskForm.task_type === 'manual_ss' && (
                    <label className="sm:col-span-2 block space-y-1.5">
                      <span className="text-xs font-medium text-slate-300">
                        Screenshot Proof Instructions
                      </span>
                      <input
                        required
                        value={taskForm.proof_instructions}
                        onChange={(e) =>
                          setTaskForm({ ...taskForm, proof_instructions: e.target.value })
                        }
                        placeholder="e.g. Take a screenshot showing you followed the account"
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                      />
                    </label>
                  )}

                  <label className="sm:col-span-2 block space-y-1.5">
                    <span className="text-xs font-medium text-slate-300">
                      Description (optional)
                    </span>
                    <textarea
                      rows={2}
                      value={taskForm.description}
                      onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                      placeholder="Short guidance shown on the task card"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090d16] border border-[#233049] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 resize-none"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1a2335]">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={taskForm.featured}
                      onChange={(e) => setTaskForm({ ...taskForm, featured: e.target.checked })}
                      className="w-4 h-4 accent-indigo-500 rounded"
                    />
                    <span className="text-xs font-medium text-slate-300">
                      Highlight as Featured task on Home
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTaskEditorOpen(false)}
                      className="min-h-[42px] px-4 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingTask}
                      className="min-h-[42px] px-5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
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
            )}
          </AnimatePresence>

          {/* Task List */}
          <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] divide-y divide-[#1a2335]">
            {tasks.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">No tasks created yet</p>
                <p className="text-xs text-slate-400">
                  Click Create Task above to add an Auto Verify, Views Redirect, or Manual Screenshot task.
                </p>
              </div>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-100 truncate">{t.title}</p>
                      {renderTaskTypePill(t.task_type || 'manual_ss')}
                    </div>
                    <p className="text-xs text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      <span>{CATEGORY_LABELS[t.category]}</span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-emerald-400">
                        {formatUsdt(t.reward_usdt)} USDT
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="tabular-nums">
                        {t.remaining_slots}/{t.total_slots} left
                      </span>
                      {t.chat_id && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="font-mono text-slate-300">{t.chat_id}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <StatusText status={t.status} />
                    <button
                      type="button"
                      onClick={() => openEditTask(t)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#141c2d] hover:bg-[#1c2840] border border-[#26344f] text-slate-200 text-xs inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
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
                        aria-label="Delete task"
                        className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-rose-500/15 text-rose-400 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : tab === 'bot' ? (
        /* DEDICATED /admin -> Bot Settings TAB */
        <div className="max-w-3xl space-y-5">
          <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5 text-indigo-400" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-100">Telegram Bot Settings</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Host your Telegram Bot `/start` command and Mini App launcher directly from this site with zero extra servers.
                  </p>
                </div>
              </div>

              {/* Green "Webhook Connected" Status Indicator */}
              <div
                className={`self-start sm:self-auto min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap ${
                  botWebhookConnected
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#090d16] border-[#26344f] text-slate-400'
                }`}
              >
                {botWebhookConnected ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Webhook className="w-4 h-4 text-slate-500" />
                )}
                <span>{botWebhookConnected ? 'Webhook Connected' : 'Not Connected'}</span>
              </div>
            </div>

            {/* Auto-Detected Webhook Endpoint */}
            <div className="rounded-xl bg-[#090d16] border border-[#233049] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-cyan-300">
                  Telegram Bot Webhook URL
                </span>
                <span className="text-[11px] text-slate-500">Auto-detected</span>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200 bg-[#0e131f] px-3 py-2.5 rounded-lg border border-[#1d273b]">
                  {botWebhookUrl || telegramWebhookEndpoint}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue(botWebhookUrl || telegramWebhookEndpoint, 'bot-webhook')
                  }
                  className="min-h-[40px] px-3.5 rounded-lg bg-[#162036] hover:bg-[#1e2c4a] text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedKey === 'bot-webhook' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'bot-webhook' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                When members send <span className="font-mono text-slate-200">/start</span> to your bot, it automatically registers them (including <span className="font-mono text-slate-200">ref_&lt;id&gt;</span> referrals) and sends an interactive Open Mini App button.
              </p>
            </div>

            <form onSubmit={handleConnectWebhook} className="space-y-4">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">Telegram Bot Token</span>
                  <span
                    className={`text-[11px] font-medium ${
                      secretStatus.bot ? 'text-emerald-400' : 'text-slate-500'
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-400">
                  {settingsForm.bot_username ? (
                    <>
                      Active bot:{' '}
                      <span className="font-mono text-cyan-300">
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
                  className="min-h-[46px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#052016] text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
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
            {filteredUsers.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">No members found.</p>
            ) : (
              filteredUsers.map((u) => (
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
              ))
            )}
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
        /* SETTINGS TAB: Site Branding, Google Login, Domain & API Docs, Payments & Fees */
        <div className="space-y-5 max-w-4xl">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0b101b] border border-[#1d273b] overflow-x-auto">
            {(
              [
                { id: 'branding', label: 'Site Branding', icon: Palette },
                { id: 'google', label: 'Google Login', icon: KeyRound },
                { id: 'domain', label: 'Domain & API Docs', icon: Globe },
                { id: 'payments', label: 'Payments & Fees', icon: CreditCard },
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
                    <span>{settingsForm.google_login_enabled ? 'Enabled' : 'Disabled'}</span>
                  </button>
                </div>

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
                    Your live site address is detected automatically for Telegram webhooks, OAuth callbacks, and API snippets.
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

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Live Callback Endpoints
                  </h3>

                  {[
                    {
                      key: 'wh-telegram',
                      label: 'Telegram Bot Webhook URL',
                      url: telegramWebhookEndpoint,
                    },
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

            {/* SECTION 4: PAYMENTS & FEES */}
            {settingsSection === 'payments' && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">
                    Payment gateway & wallet limits
                  </h2>
                  <p className="text-xs text-slate-400">
                    Secret keys are encrypted at rest. Leave secret fields blank to keep the current value.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

      {/* Full-screen Clickable Lightbox for Base64 Screenshot Proofs */}
      <AnimatePresence>
        {lightboxImage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxImage(null)}
              className="absolute inset-0 bg-black/85 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.18 }}
              className="relative max-w-3xl w-full rounded-2xl bg-[#0e131f] border border-[#263552] p-3 shadow-2xl"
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
