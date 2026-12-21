'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  PlusCircle,
  ArrowDownLeft,
  Zap,
  ChevronRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import {
  CATEGORY_LABELS,
  TASK_TYPE_LABELS,
  formatUsdt,
} from '@/lib/types';
import { CategoryIcon } from './TaskMeta';
import { AnalystCard } from './AnalystCard';

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomeView() {
  const router = useRouter();
  const {
    user,
    config,
    initialTasks,
    loading,
    adminClaimed,
    botConfigured,
    claimingAdmin,
    claimAdmin,
  } = useTelegramSession();

  const featuredTasks = initialTasks.slice(0, 4);
  const loadingTasks = loading && initialTasks.length === 0;

  const handleClaimAdmin = async () => {
    const ok = await claimAdmin();
    if (ok) {
      router.push('/admin');
    }
  };

  const balance = user?.wallet_balance ?? 0;

  return (
    <div className="space-y-6">
      {/* Greeting header */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-zinc-400">
            {getGreeting()}
            {user?.username ? ` · @${user.username}` : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 truncate">
            {user?.first_name ?? 'Member'}
          </h1>
        </div>
        <Link
          href="/tasks"
          className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-indigo-400 hover:text-indigo-300 whitespace-nowrap shrink-0 transition-colors"
        >
          <span>Browse all tasks</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* One-Time Claim Admin Banner (permanently hidden once claimed) */}
      {config && !adminClaimed && (
        <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-emerald-300">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold text-zinc-50">Claim Admin Ownership</h2>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {!botConfigured
                ? 'First-time setup: claim admin now to open Bot Settings, paste your Telegram Bot Token, and connect your webhook.'
                : 'No administrator has claimed this workspace yet. Claim ownership to manage tasks, reviews, and payouts.'}
            </p>
          </div>
          <button
            type="button"
            disabled={claimingAdmin}
            onClick={() => void handleClaimAdmin()}
            className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            {claimingAdmin ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            <span>{claimingAdmin ? 'Claiming…' : 'Claim Admin'}</span>
          </button>
        </section>
      )}

      {/* Hero Split: Live Wallet Balance Card + Earnings Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-white/10 bg-[#0f111a] min-h-[214px] flex flex-col justify-between p-6">
          <img
            src="/images/wallet-hero.jpg"
            alt="Obsidian geometric backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#09090b]/95 via-indigo-950/60 to-violet-950/35 pointer-events-none"
          />

          <div className="relative z-10 space-y-1.5">
            <p className="text-xs font-medium text-zinc-300">Available balance</p>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                {formatUsdt(balance)}
              </span>
              <span className="text-sm font-medium text-indigo-300">USDT</span>
            </div>
            <p className="text-xs text-zinc-400 pt-1">
              BEP20 network · Instant task settlement
            </p>
          </div>

          {/* Quick Actions inside hero thumb reach */}
          <div className="relative z-10 flex flex-wrap items-center gap-2.5 pt-6">
            <Link
              href="/tasks"
              className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium inline-flex items-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-sm shadow-indigo-500/25"
            >
              <Zap className="w-4 h-4" />
              <span>Earn Now</span>
            </Link>
            <Link
              href="/tasks?tab=post"
              className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/15 text-zinc-100 text-sm font-medium inline-flex items-center gap-2 active:scale-[0.98] transition-colors whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-4 h-4 text-violet-300" />
              <span>Post Task</span>
            </Link>
            <Link
              href="/wallet?tab=deposit"
              className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/15 text-zinc-100 text-sm font-medium inline-flex items-center gap-2 active:scale-[0.98] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
              <span>Deposit</span>
            </Link>
          </div>
        </section>

        {/* Active Earnings Summary */}
        <section className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0f111a] p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Earnings summary</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {config?.referral_bonus_percent ?? 5}% lifetime referral bonus on every payout
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs text-zinc-400">Total earned</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-emerald-400 mt-1">
                {formatUsdt(user?.total_earned ?? 0)}
              </p>
            </div>
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs text-zinc-400">Total spent</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-zinc-100 mt-1">
                {formatUsdt(user?.total_spent ?? 0)}
              </p>
            </div>
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs text-zinc-400">Tasks completed</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-violet-300 mt-1">
                {user?.tasks_completed ?? 0}
              </p>
            </div>
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs text-zinc-400">Referral bonus</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-indigo-300 mt-1">
                {formatUsdt(user?.referral_earnings ?? 0)}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Live Performance Analyst Card (shown for signed-in users) */}
      {user && <AnalystCard variant="compact" />}

      {/* Featured Live Tasks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-zinc-50">Featured tasks</h2>
          <Link
            href="/tasks"
            className="text-xs font-medium text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>See all</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0f111a] divide-y divide-white/[0.06] overflow-hidden">
          {loadingTasks ? (
            <div className="p-5 space-y-3 animate-pulse">
              <div className="h-14 rounded-xl bg-white/[0.04]" />
              <div className="h-14 rounded-xl bg-white/[0.04]" />
              <div className="h-14 rounded-xl bg-white/[0.04]" />
            </div>
          ) : featuredTasks.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-200">No live tasks right now</p>
              <p className="text-xs text-zinc-400">
                Launch the first campaign and reach active members instantly.
              </p>
              <Link
                href="/tasks?tab=post"
                className="inline-flex min-h-[40px] px-4 mt-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium items-center transition-colors"
              >
                Post Task
              </Link>
            </div>
          ) : (
            featuredTasks.map((task) => {
              const isDone = task.my_submission_status === 'approved';
              const isPending = task.my_submission_status === 'pending';
              return (
                <Link
                  key={task.id}
                  href={`/tasks?task=${task.id}`}
                  className="flex items-center gap-3.5 px-4 sm:px-5 py-4 hover:bg-white/[0.04] transition-all group"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/10 group-hover:border-indigo-400/30 flex items-center justify-center shrink-0 transition-colors">
                    <CategoryIcon category={task.category} className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-zinc-100 truncate group-hover:text-white transition-colors">
                      {task.title}
                    </p>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {CATEGORY_LABELS[task.category]}
                      <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                        ·
                      </span>
                      <span className="tabular-nums">{task.remaining_slots} left</span>
                      <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                        ·
                      </span>
                      <span>{TASK_TYPE_LABELS[task.task_type || 'manual_ss']}</span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-sm font-semibold text-emerald-400">
                      +{formatUsdt(task.reward_usdt)}
                    </p>
                    {isDone ? (
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mt-0.5">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Done
                      </span>
                    ) : isPending ? (
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20 mt-0.5">
                        <Clock className="w-2.5 h-2.5" />
                        Pending
                      </span>
                    ) : (
                      <p className="text-[11px] text-zinc-500 mt-0.5">USDT</p>
                    )}
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
