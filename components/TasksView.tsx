'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ExternalLink,
  Check,
  X,
  Trash2,
  ClipboardCheck,
  AlertCircle,
  Send,
  ShieldCheck,
  Eye,
  Camera,
  Upload,
  Loader2,
  CheckCircle2,
  ZoomIn,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { apiRequest, openExternalUrl } from '@/lib/api-client';
import { compressScreenshotToBase64 } from '@/lib/image-compress';
import {
  CATEGORY_LABELS,
  TASK_TYPE_LABELS,
  formatRelativeDate,
  formatUsdt,
  roundUsdt,
  type TaskCategory,
  type TaskRecord,
  type TaskSubmissionRecord,
  type TaskVerificationType,
} from '@/lib/types';
import { CategoryIcon, StatusText } from './TaskMeta';

type MainTab = 'earn' | 'post' | 'mine';

const CATEGORY_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'telegram_join', label: 'Telegram' },
  { value: 'visit_link', label: 'Visit Post' },
  { value: 'follow_social', label: 'Social' },
  { value: 'app_action', label: 'App Action' },
  { value: 'other', label: 'Custom' },
];

export function TasksView() {
  const searchParams = useSearchParams();
  const { user, config, initialTasks, updateUser, refreshSession, notify } = useTelegramSession();

  const initialTab = useMemo<MainTab>(() => {
    const t = searchParams.get('tab');
    if (t === 'post' || t === 'mine') return t;
    return 'earn';
  }, [searchParams]);

  const [tab, setTab] = useState<MainTab>(initialTab);
  const [category, setCategory] = useState('all');
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [postedTasks, setPostedTasks] = useState<TaskRecord[]>([]);
  const [reviewQueue, setReviewQueue] = useState<TaskSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const usedInitialTasksRef = useRef(false);

  // Auto-join verify & view redirect state
  const [verifyingTaskId, setVerifyingTaskId] = useState<number | null>(null);
  const [openingPostId, setOpeningPostId] = useState<number | null>(null);

  // Manual screenshot proof submission sheet state
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null);
  const [proofText, setProofText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofImageBase64, setProofImageBase64] = useState<string | null>(null);
  const [proofImageSizeKb, setProofImageSizeKb] = useState<number | null>(null);
  const [compressingImage, setCompressingImage] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox preview for My Posted Tasks submissions
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Post task form state
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskVerificationType>('manual_ss');
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('telegram_join');
  const [chatId, setChatId] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [description, setDescription] = useState('');
  const [proofInstructions, setProofInstructions] = useState('');
  const [rewardUsdt, setRewardUsdt] = useState('0.25');
  const [totalSlots, setTotalSlots] = useState('20');
  const [autoApprove, setAutoApprove] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);

  // Review action loading state
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'post' || t === 'mine' || t === 'earn') {
      setTab(t);
    }
  }, [searchParams]);

  const loadEarnTasks = useCallback(
    async (cat: string, skipCache = false) => {
      const requestedId = Number(searchParams.get('task'));
      if (!skipCache && !usedInitialTasksRef.current && cat === 'all' && initialTasks.length > 0 && !requestedId) {
        usedInitialTasksRef.current = true;
        setTasks(initialTasks);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const qs = cat && cat !== 'all' ? `?category=${encodeURIComponent(cat)}` : '';
        const endpoint = user ? `/api/tasks${qs}` : `/api/tasks/public${qs}`;
        const res = await apiRequest<{ tasks: TaskRecord[] }>(endpoint);
        usedInitialTasksRef.current = true;
        setTasks(res.tasks);

        if (requestedId > 0) {
          const match = res.tasks.find((item) => item.id === requestedId);
          if (
            match &&
            match.task_type === 'manual_ss' &&
            !match.my_submission_status &&
            match.creator_tg_id !== user?.tg_user_id
          ) {
            setSelectedTask(match);
          }
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load tasks.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [initialTasks, notify, searchParams, user]
  );

  const loadMyTasks = useCallback(async () => {
    if (!user) {
      setPostedTasks([]);
      setReviewQueue([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        posted: TaskRecord[];
        submissions: TaskSubmissionRecord[];
      }>('/api/tasks/mine');
      setPostedTasks(res.posted);
      setReviewQueue(res.submissions);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load your campaigns.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, user]);

  useEffect(() => {
    if (tab === 'earn') {
      void loadEarnTasks(category);
    } else if (tab === 'mine') {
      void loadMyTasks();
    } else {
      setLoading(false);
    }
  }, [tab, category, loadEarnTasks, loadMyTasks]);

  // Refresh tasks/balance when returning to tab after opening a view_redirect post
  useEffect(() => {
    if (openingPostId === null) return;
    const handleFocus = () => {
      void Promise.all([loadEarnTasks(category), refreshSession()]);
      setOpeningPostId(null);
    };
    window.addEventListener('focus', handleFocus);
    const timer = window.setTimeout(() => {
      void Promise.all([loadEarnTasks(category), refreshSession()]);
      setOpeningPostId(null);
    }, 3500);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearTimeout(timer);
    };
  }, [openingPostId, category, loadEarnTasks, refreshSession]);

  // Live campaign cost calculation
  const parsedReward = Math.max(0, Number(rewardUsdt) || 0);
  const parsedSlots = Math.max(0, Math.floor(Number(totalSlots) || 0));
  const feePercent = config?.platform_fee_percent ?? 0;
  const baseBudget = roundUsdt(parsedReward * parsedSlots);
  const platformFee = roundUsdt((baseBudget * feePercent) / 100);
  const totalCost = roundUsdt(baseBudget + platformFee);
  const walletBalance = user?.wallet_balance ?? 0;
  const hasSufficientBalance = walletBalance >= totalCost && totalCost > 0;

  const pendingReviewsCount = reviewQueue.filter((s) => s.status === 'pending').length;

  function openProofModal(task: TaskRecord) {
    setSelectedTask(task);
    setProofText('');
    setProofUrl('');
    setProofImageBase64(null);
    setProofImageSizeKb(null);
  }

  async function handleAutoJoinVerify(task: TaskRecord) {
    setVerifyingTaskId(task.id);
    try {
      const res = await apiRequest<{
        ok: boolean;
        verified: boolean;
        already_completed?: boolean;
        user?: typeof user;
      }>(`/api/tasks/${task.id}/verify-join`, {
        method: 'POST',
      });
      if (res.user) updateUser(res.user);
      notify(
        res.already_completed
          ? 'This task is already completed.'
          : `Membership verified! +${formatUsdt(task.reward_usdt)} USDT credited instantly.`,
        'success'
      );
      await loadEarnTasks(category);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not verify membership yet.',
        'error'
      );
    } finally {
      setVerifyingTaskId(null);
    }
  }

  function handleOpenRedirectPost(task: TaskRecord) {
    if (!user?.tg_user_id) {
      notify('Please sign in first to earn from post views.', 'error');
      return;
    }
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin.replace(/\/+$/, '')
        : '';
    const redirectUrl = `${origin}/go/${task.id}?uid=${encodeURIComponent(user.tg_user_id)}`;
    setOpeningPostId(task.id);
    openExternalUrl(redirectUrl);
    notify(`Opening post… +${formatUsdt(task.reward_usdt)} USDT will credit automatically.`, 'info');
  }

  async function handleScreenshotSelected(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Please select an image screenshot (PNG, JPG, or WebP).', 'error');
      return;
    }
    setCompressingImage(true);
    try {
      const compressed = await compressScreenshotToBase64(file, 600, 0.6);
      setProofImageBase64(compressed.dataUrl);
      setProofImageSizeKb(compressed.sizeKb);
      notify(`Screenshot ready (${compressed.sizeKb} KB).`, 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not compress screenshot.',
        'error'
      );
    } finally {
      setCompressingImage(false);
      if (screenshotInputRef.current) screenshotInputRef.current.value = '';
    }
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask) return;
    if (!proofImageBase64 && proofText.trim().length < 2) {
      notify('Upload a screenshot or enter proof details before submitting.', 'error');
      return;
    }
    setSubmittingProof(true);
    try {
      const res = await apiRequest<{ submission: TaskSubmissionRecord; user?: typeof user }>(
        `/api/tasks/${selectedTask.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            proof_text: proofText.trim() || 'Screenshot proof attached',
            proof_url: proofUrl.trim(),
            proof_image_base64: proofImageBase64 || undefined,
          }),
        }
      );
      if (res.user) updateUser(res.user);
      notify(
        res.submission.status === 'approved'
          ? `Approved instantly. +${formatUsdt(res.submission.reward_usdt)} USDT added.`
          : 'Proof submitted! Your reward will be credited once approved.',
        'success'
      );
      setSelectedTask(null);
      setProofText('');
      setProofUrl('');
      setProofImageBase64(null);
      setProofImageSizeKb(null);
      await loadEarnTasks(category);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit proof.', 'error');
    } finally {
      setSubmittingProof(false);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!hasSufficientBalance) {
      notify('Top up your USDT balance to fund this task.', 'error');
      return;
    }
    setCreatingTask(true);
    try {
      const res = await apiRequest<{ task: TaskRecord; user?: typeof user }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category: taskCategory,
          task_type: taskType,
          chat_id: taskType === 'auto_join' ? chatId.trim() : undefined,
          target_url: targetUrl.trim(),
          description: description.trim(),
          proof_instructions:
            proofInstructions.trim() ||
            (taskType === 'auto_join'
              ? 'Join the Telegram channel/group and tap Verify.'
              : taskType === 'view_redirect'
              ? 'Tap Open Post to view and earn instantly.'
              : 'Upload a screenshot showing completion.'),
          reward_usdt: parsedReward,
          total_slots: parsedSlots,
          auto_approve: taskType !== 'manual_ss' ? true : autoApprove,
        }),
      });
      if (res.user) updateUser(res.user);
      notify(`Task published. ${formatUsdt(totalCost)} USDT allocated.`, 'success');
      setTitle('');
      setChatId('');
      setTargetUrl('');
      setDescription('');
      setProofInstructions('');
      setTab('mine');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to post task.', 'error');
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleReview(submissionId: number, decision: 'approved' | 'rejected') {
    setReviewingId(submissionId);
    try {
      await apiRequest(`/api/submissions/${submissionId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      notify(
        decision === 'approved'
          ? 'Payout released to member.'
          : 'Submission rejected and slot reopened.',
        'success'
      );
      await loadMyTasks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update submission.', 'error');
    } finally {
      setReviewingId(null);
    }
  }

  async function handleCancelTask(taskId: number) {
    try {
      const res = await apiRequest<{ refunded: number; user?: typeof user }>(
        `/api/tasks/${taskId}/cancel`,
        { method: 'POST' }
      );
      if (res.user) updateUser(res.user);
      notify(`Campaign closed. ${formatUsdt(res.refunded)} USDT refunded.`, 'success');
      await loadMyTasks();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not cancel campaign.', 'error');
    }
  }

  function renderVerificationTag(type: TaskVerificationType) {
    if (type === 'auto_join') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <ShieldCheck className="w-3 h-3" />
          Auto Verify
        </span>
      );
    }
    if (type === 'view_redirect') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-violet-500/10 text-violet-300 border border-violet-500/20">
          <Eye className="w-3 h-3" />
          Instant View
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-400/20">
        <Camera className="w-3 h-3" />
        Screenshot
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Heading + Segmented Tab Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">Tasks</h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Complete verified tasks for instant USDT rewards or launch your own campaign.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-white/[0.03] border border-white/10 self-start sm:self-auto">
          {(
            [
              { id: 'earn', label: 'Earn' },
              { id: 'post', label: 'Post Task' },
              {
                id: 'mine',
                label:
                  pendingReviewsCount > 0
                    ? `My Posted (${pendingReviewsCount})`
                    : 'My Posted Tasks',
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                tab === item.id
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* EARN TAB */}
      {tab === 'earn' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => setCategory(cat.value)}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-all ${
                  category === cat.value
                    ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200'
                    : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-100 hover:border-white/20'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-48 rounded-2xl bg-white/[0.03] border border-white/10"
                />
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-200">No active tasks available yet</p>
              <p className="text-xs text-zinc-400">
                Check back shortly for new tasks or publish a campaign of your own.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tasks.map((task, idx) => {
                const isOwn = task.creator_tg_id === user?.tg_user_id;
                const type: TaskVerificationType = task.task_type || 'manual_ss';
                const progressRatio =
                  task.total_slots > 0
                    ? Math.min(
                        1,
                        Math.max(0, (task.total_slots - task.remaining_slots) / task.total_slots)
                      )
                    : 0;
                const isVerifying = verifyingTaskId === task.id;
                const isOpening = openingPostId === task.id;

                return (
                  <motion.article
                    key={task.id}
                    className="rounded-2xl border border-white/10 bg-[#0f111a] p-5 flex flex-col justify-between gap-4 hover:border-indigo-400/35 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center shrink-0">
                            <CategoryIcon category={task.category} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-zinc-50 leading-snug">
                              {task.title}
                            </h2>
                            <div className="text-xs text-zinc-400 mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span>{CATEGORY_LABELS[task.category]}</span>
                              {renderVerificationTag(type)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-mono tabular-nums text-base font-semibold text-emerald-400">
                            +{formatUsdt(task.reward_usdt)}
                          </p>
                          <p className="text-[11px] text-zinc-500">USDT</p>
                        </div>
                      </div>

                      {task.description && (
                        <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
                          {task.description}
                        </p>
                      )}

                      <div className="space-y-1.5">
                        <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full w-full bg-gradient-to-r from-indigo-500 via-violet-400 to-emerald-400 origin-left transition-transform duration-300"
                            style={{ transform: `scaleX(${progressRatio})` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                          <span>
                            {task.remaining_slots} of {task.total_slots} slots open
                          </span>
                          <span>by {task.creator_name || 'Official'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Action Bar customized per Task Verification Type */}
                    <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-white/[0.06]">
                      {task.my_submission_status ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openExternalUrl(task.target_url)}
                            className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Link
                          </button>
                          <div className="min-h-[40px] px-1 flex items-center">
                            <StatusText status={task.my_submission_status} />
                          </div>
                        </>
                      ) : isOwn ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openExternalUrl(task.target_url)}
                            className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Link
                          </button>
                          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-zinc-500/10 text-zinc-400 border border-white/10">
                            Your campaign
                          </span>
                        </>
                      ) : type === 'auto_join' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openExternalUrl(task.target_url)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                            Join Channel
                          </button>
                          <button
                            type="button"
                            disabled={isVerifying}
                            onClick={() => void handleAutoJoinVerify(task)}
                            className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap shadow-sm shadow-emerald-500/20"
                          >
                            {isVerifying ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Checking…
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Verify
                              </>
                            )}
                          </button>
                        </>
                      ) : type === 'view_redirect' ? (
                        <>
                          <span className="text-xs text-zinc-400">
                            Credits once on post open
                          </span>
                          <button
                            type="button"
                            disabled={isOpening}
                            onClick={() => handleOpenRedirectPost(task)}
                            className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap shadow-sm shadow-violet-500/25"
                          >
                            {isOpening ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Opening…
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Open Post
                              </>
                            )}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openExternalUrl(task.target_url)}
                            className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Link
                          </button>
                          <button
                            type="button"
                            onClick={() => openProofModal(task)}
                            className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap shadow-sm shadow-indigo-500/25"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Submit Proof
                          </button>
                        </>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* POST TASK TAB */}
      {tab === 'post' && (
        <form
          onSubmit={handleCreateTask}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0f111a] p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-zinc-50">Campaign details</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Funds are reserved from your USDT balance and released only when completions verify.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="sm:col-span-2 block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Task title</span>
                <input
                  required
                  minLength={4}
                  maxLength={90}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Join our official Telegram announcements channel"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Verification type</span>
                <select
                  value={taskType}
                  onChange={(e) => {
                    const nextType = e.target.value as TaskVerificationType;
                    setTaskType(nextType);
                    if (nextType === 'auto_join') setTaskCategory('telegram_join');
                    if (nextType === 'view_redirect') setTaskCategory('visit_link');
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-indigo-400"
                >
                  {(Object.entries(TASK_TYPE_LABELS) as Array<[TaskVerificationType, string]>).map(
                    ([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Category</span>
                <select
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value as TaskCategory)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-indigo-400"
                >
                  {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              {taskType === 'auto_join' && (
                <label className="sm:col-span-2 block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">
                    Channel / Group ID or @username
                  </span>
                  <input
                    required
                    value={chatId}
                    onChange={(e) => setChatId(e.target.value)}
                    placeholder="@YourChannel or -1001234567890"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </label>
              )}

              <label className="sm:col-span-2 block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">
                  {taskType === 'auto_join'
                    ? 'Invite URL'
                    : taskType === 'view_redirect'
                    ? 'Telegram Post URL'
                    : 'Target URL'}
                </span>
                <input
                  required
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder={
                    taskType === 'view_redirect'
                      ? 'https://t.me/YourChannel/123'
                      : 'https://t.me/YourChannel'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Reward per user (USDT)</span>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={rewardUsdt}
                  onChange={(e) => setRewardUsdt(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 font-mono tabular-nums text-sm text-emerald-400 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Total slots</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  value={totalSlots}
                  onChange={(e) => setTotalSlots(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-indigo-400"
                />
              </label>

              {taskType === 'manual_ss' && (
                <label className="sm:col-span-2 block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">Proof instructions</span>
                  <input
                    required
                    minLength={4}
                    maxLength={240}
                    value={proofInstructions}
                    onChange={(e) => setProofInstructions(e.target.value)}
                    placeholder="e.g. Upload a screenshot showing your follow or completed action"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </label>
              )}

              <label className="sm:col-span-2 block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">
                  Short description (optional)
                </span>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain the exact action members should take."
                  className="w-full px-3.5 py-3 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400 resize-none"
                />
              </label>
            </div>

            {taskType === 'manual_ss' && (
              <label className="flex items-start gap-3 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-indigo-500 rounded"
                />
                <div>
                  <p className="text-sm font-medium text-zinc-100">Auto-approve submissions</p>
                  <p className="text-xs text-zinc-400">
                    Release USDT immediately when proof is submitted instead of reviewing manually.
                  </p>
                </div>
              </label>
            )}
          </div>

          {/* Live Total Cost Summary */}
          <aside className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0f111a] p-5 sm:p-6 space-y-5 lg:sticky lg:top-20">
            <h3 className="text-sm font-semibold text-zinc-100">Budget breakdown</h3>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-zinc-400">Reward × Slots</dt>
                <dd className="font-mono tabular-nums text-zinc-100">
                  {formatUsdt(baseBudget)} USDT
                </dd>
              </div>
              {feePercent > 0 && (
                <div className="flex items-center justify-between">
                  <dt className="text-zinc-400">Service fee ({feePercent}%)</dt>
                  <dd className="font-mono tabular-nums text-zinc-300">
                    {formatUsdt(platformFee)} USDT
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <dt className="font-medium text-zinc-100">Total cost</dt>
                <dd className="font-mono tabular-nums text-xl font-semibold text-indigo-300">
                  {formatUsdt(totalCost)} USDT
                </dd>
              </div>
              <div className="flex items-center justify-between text-xs">
                <dt className="text-zinc-400">Current balance</dt>
                <dd className="font-mono tabular-nums text-emerald-400">
                  {formatUsdt(walletBalance)} USDT
                </dd>
              </div>
              <div className="flex items-center justify-between text-xs">
                <dt className="text-zinc-400">Remaining after post</dt>
                <dd
                  className={`font-mono tabular-nums ${
                    hasSufficientBalance ? 'text-zinc-200' : 'text-rose-400'
                  }`}
                >
                  {formatUsdt(walletBalance - totalCost)} USDT
                </dd>
              </div>
            </dl>

            {!hasSufficientBalance && totalCost > 0 && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Insufficient balance.{' '}
                  <Link href="/wallet?tab=deposit" className="underline font-medium text-rose-200">
                    Deposit USDT (BEP20)
                  </Link>
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={creatingTask || !hasSufficientBalance}
              className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-white/[0.06] disabled:text-zinc-500 text-white text-sm font-medium active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 shadow-sm shadow-indigo-500/25 disabled:shadow-none"
            >
              <Send className="w-4 h-4" />
              <span>{creatingTask ? 'Publishing…' : 'Publish Task'}</span>
            </button>
          </aside>
        </form>
      )}

      {/* MY POSTED TASKS TAB */}
      {tab === 'mine' && (
        <div className="space-y-6">
          {/* Pending Proofs Review Queue */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-100">Submitted proofs to review</h2>
              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums bg-amber-500/10 text-amber-300 border border-amber-500/20">
                {pendingReviewsCount} pending
              </span>
            </div>

            {loading ? (
              <div className="h-28 rounded-2xl bg-white/[0.03] border border-white/10 animate-pulse" />
            ) : reviewQueue.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
                <ClipboardCheck className="w-7 h-7 text-zinc-500 mx-auto mb-2" />
                <p className="text-sm text-zinc-300">No proof submissions yet</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Submitted member proofs will appear here for 1-click payout release.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] divide-y divide-white/[0.06] overflow-hidden">
                {reviewQueue.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="min-w-0 flex-1 flex items-start gap-3.5">
                      {sub.proof_image_base64 && (
                        <button
                          type="button"
                          onClick={() => setLightboxImage(sub.proof_image_base64!)}
                          aria-label="Enlarge proof screenshot"
                          className="relative w-16 h-16 rounded-xl overflow-hidden border border-white/15 bg-[#0b0d14] shrink-0 group"
                        >
                          <img
                            src={sub.proof_image_base64}
                            alt="Submitted proof screenshot"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <ZoomIn className="w-4 h-4 text-white" />
                          </span>
                        </button>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium text-zinc-100 truncate">
                          {sub.task_title}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {sub.worker_name}
                          {sub.worker_username ? ` (@${sub.worker_username})` : ''}
                          <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-emerald-400">
                            {formatUsdt(sub.reward_usdt)} USDT
                          </span>
                          <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                            ·
                          </span>
                          <span>{formatRelativeDate(sub.created_at)}</span>
                        </p>
                        <p className="text-xs text-zinc-200 bg-[#0b0d14] rounded-lg px-3 py-2 mt-2 border border-white/[0.08]">
                          {sub.proof_text}
                          {sub.proof_url && (
                            <button
                              type="button"
                              onClick={() => openExternalUrl(sub.proof_url!)}
                              className="inline-flex items-center gap-1 text-indigo-400 hover:underline ml-2"
                            >
                              Proof link
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {sub.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReview(sub.id, 'approved')}
                            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReview(sub.id, 'rejected')}
                            className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/15 hover:text-rose-300 border border-white/10 text-zinc-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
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
                ))}
              </div>
            )}
          </section>

          {/* Posted Campaigns List */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-zinc-100">Your posted campaigns</h2>
            {postedTasks.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center space-y-2">
                <p className="text-sm text-zinc-300">You have not posted a task yet</p>
                <button
                  type="button"
                  onClick={() => setTab('post')}
                  className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Create your first task
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {postedTasks.map((t) => {
                  const ratio = t.total_slots > 0 ? t.completed_slots / t.total_slots : 0;
                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3 hover:border-white/20 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-zinc-100 truncate">
                            {t.title}
                          </h3>
                          <p className="text-xs text-zinc-400 mt-1">
                            {TASK_TYPE_LABELS[t.task_type || 'manual_ss']}
                            <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-emerald-400">
                              {formatUsdt(t.reward_usdt)} USDT
                            </span>
                          </p>
                        </div>
                        <StatusText status={t.status} />
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full w-full bg-gradient-to-r from-emerald-500 to-emerald-400 origin-left transition-transform duration-300"
                            style={{ transform: `scaleX(${Math.min(1, ratio)})` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                          <span>
                            {t.completed_slots} / {t.total_slots} paid
                          </span>
                          <span>{t.remaining_slots} slots remaining</span>
                        </div>
                      </div>

                      {t.status === 'active' && (
                        <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                          <span className="text-xs text-zinc-400">
                            Refundable:{' '}
                            <span className="font-mono tabular-nums text-zinc-200">
                              {formatUsdt(t.remaining_slots * t.reward_usdt)} USDT
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCancelTask(t.id)}
                            className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Close & Refund
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Manual Screenshot Proof Submission Sheet / Modal */}
      <AnimatePresence>
        {selectedTask && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedTask(null)}
              className="absolute inset-0 bg-black/80"
            />
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 28 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#0f111a] border border-white/15 p-6 space-y-5 shadow-2xl pb-safe"
            >
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden -mt-2 mb-1" />

              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium text-indigo-400">
                    {CATEGORY_LABELS[selectedTask.category]} · +{formatUsdt(selectedTask.reward_usdt)} USDT
                  </p>
                  <h2 className="text-lg font-semibold text-zinc-50 leading-snug">
                    {selectedTask.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  aria-label="Close"
                  className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#0b0d14] border border-white/10 space-y-2">
                <p className="text-xs font-medium text-zinc-300">Step 1 · Complete the action</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {selectedTask.description ||
                    selectedTask.proof_instructions ||
                    'Open the link below and complete the requested step.'}
                </p>
                <button
                  type="button"
                  onClick={() => openExternalUrl(selectedTask.target_url)}
                  className="min-h-[40px] px-4 mt-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-indigo-300 text-xs font-medium inline-flex items-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Task Link
                </button>
              </div>

              <form onSubmit={handleSubmitProof} className="space-y-4">
                {/* Client-side HTML5 Canvas Screenshot Upload & Compression */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-300">
                      Step 2 · Upload screenshot proof
                    </span>
                    {proofImageSizeKb !== null && (
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Optimized · {proofImageSizeKb} KB
                      </span>
                    )}
                  </div>

                  <input
                    ref={screenshotInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleScreenshotSelected(e.target.files?.[0] ?? null)
                    }
                  />

                  {proofImageBase64 ? (
                    <div className="relative rounded-xl border border-white/15 bg-[#0b0d14] p-3 flex items-center gap-3.5">
                      <img
                        src={proofImageBase64}
                        alt="Compressed screenshot preview"
                        className="w-20 h-20 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-medium text-zinc-100">
                          Screenshot attached
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Auto-resized for fast upload ({proofImageSizeKb} KB JPEG)
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => screenshotInputRef.current?.click()}
                            className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                          >
                            Replace
                          </button>
                          <span className="text-zinc-600">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              setProofImageBase64(null);
                              setProofImageSizeKb(null);
                            }}
                            className="text-xs font-medium text-rose-400 hover:text-rose-300"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={compressingImage}
                      onClick={() => screenshotInputRef.current?.click()}
                      className="w-full min-h-[96px] rounded-xl border border-dashed border-white/20 hover:border-indigo-400 bg-[#0b0d14] px-4 py-4 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
                    >
                      {compressingImage ? (
                        <>
                          <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
                          <span className="text-xs text-zinc-300">Optimizing screenshot…</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-5 h-5 text-indigo-400" />
                          <span className="text-xs font-medium text-zinc-200">
                            Tap to choose screenshot
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            Automatically optimized for quick approval
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">
                    Proof note ({selectedTask.proof_instructions || 'username or note'})
                  </span>
                  <textarea
                    required={!proofImageBase64}
                    maxLength={500}
                    rows={2}
                    value={proofText}
                    onChange={(e) => setProofText(e.target.value)}
                    placeholder="Add your @username or a short note (optional if screenshot uploaded)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400 resize-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">
                    Reference link (optional)
                  </span>
                  <input
                    type="url"
                    value={proofUrl}
                    onChange={(e) => setProofUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0b0d14] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submittingProof || compressingImage}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold active:scale-[0.98] transition-all disabled:opacity-50 shadow-sm shadow-emerald-500/20"
                >
                  {submittingProof ? 'Submitting…' : 'Submit Proof'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Lightbox Modal for Screenshot Preview */}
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
              className="relative max-w-2xl w-full rounded-2xl bg-[#0f111a] border border-white/15 p-3 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close screenshot preview"
                className="absolute top-3 right-3 z-10 min-h-[38px] min-w-[38px] rounded-full bg-black/75 text-white hover:bg-black flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={lightboxImage}
                alt="Full proof screenshot"
                className="w-full max-h-[80vh] object-contain rounded-xl"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
