'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Users,
  MessageCircle,
  LogOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTelegramSession } from './TelegramProvider';
import { apiRequest, openExternalUrl } from '@/lib/api-client';
import {
  formatRelativeDate,
  formatUsdt,
  shortAddress,
  type AppConfigPublic,
  type TaskSubmissionRecord,
  type UserRecord,
  type WithdrawalRecord,
} from '@/lib/types';
import { StatusText } from './TaskMeta';

interface ProfileData {
  user: UserRecord;
  is_admin: boolean;
  referral_link: string;
  referrals: UserRecord[];
  withdrawals: WithdrawalRecord[];
  submissions: TaskSubmissionRecord[];
  config: AppConfigPublic;
}

export function ProfileView() {
  const router = useRouter();
  const { user: sessionUser, authProvider, signOut, notify } = useTelegramSession();
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<'withdrawals' | 'submissions' | 'referrals'>('withdrawals');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<ProfileData>('/api/profile');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const user = data?.user ?? sessionUser;

  async function copyReferral() {
    if (!data?.referral_link) return;
    try {
      await navigator.clipboard.writeText(data.referral_link);
      setCopied(true);
      notify('Referral link copied.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Unable to copy link.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Profile Identity Header */}
      <section className="rounded-2xl border border-[#24314a] bg-[#0e131f] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#2c3b59] bg-[#141c2d] shrink-0">
            <img
              src={user?.photo_url || '/images/task-bot-emblem.jpg'}
              alt={user?.first_name || 'Member avatar'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-50 truncate">
              {user?.first_name} {user?.last_name || ''}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {user?.email
                ? user.email
                : user?.username
                ? `@${user.username}`
                : 'Member'}
              <span aria-hidden="true" className="mx-1.5 text-slate-600">
                ·
              </span>
              <span className="font-mono tabular-nums text-cyan-300">
                ID {user?.tg_user_id}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {data?.is_admin && (
            <Link
              href="/admin"
              className="min-h-[42px] px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              Admin Console
            </Link>
          )}
          <button
            type="button"
            onClick={() =>
              openExternalUrl(`https://t.me/${data?.config.support_handle || 'TaskBotSupport'}`)
            }
            className="min-h-[42px] px-4 rounded-xl bg-[#151e30] hover:bg-[#1c2840] border border-[#26344f] text-slate-200 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 text-indigo-400" />
            Support
          </button>
          <button
            type="button"
            onClick={async () => {
              if (authProvider === 'google') {
                await signOut();
              }
              router.push('/login');
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#111827] hover:bg-[#182236] border border-[#24314a] text-slate-300 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 text-slate-400" />
            {authProvider === 'google' ? 'Sign Out' : 'Sign In Options'}
          </button>
        </div>
      </section>

      {/* Referral Card + Stats Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">Invite & earn</h2>
              <span className="font-mono tabular-nums text-xs text-emerald-400">
                {data?.config.referral_bonus_percent ?? 5}% bonus
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Share your link to earn a percentage of every approved task payout your friends complete.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200 bg-[#090d16] px-3.5 py-3 rounded-xl border border-[#233049]">
              {data?.referral_link || 'Loading invite link…'}
            </code>
            <button
              type="button"
              onClick={() => void copyReferral()}
              className="min-h-[44px] px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#1d273b]">
            <div>
              <p className="text-xs text-slate-400">Invited members</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-slate-50 mt-0.5">
                {user?.referral_count ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Referral earnings</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-emerald-400 mt-0.5">
                {formatUsdt(user?.referral_earnings ?? 0)} USDT
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-100">Task stats</h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <div className="border-t border-[#1d273b] pt-3">
              <p className="text-xs text-slate-400">Completed</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-cyan-300 mt-1">
                {user?.tasks_completed ?? 0}
              </p>
            </div>
            <div className="border-t border-[#1d273b] pt-3">
              <p className="text-xs text-slate-400">Posted</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-300 mt-1">
                {user?.tasks_posted ?? 0}
              </p>
            </div>
            <div className="border-t border-[#1d273b] pt-3">
              <p className="text-xs text-slate-400">Total earned</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-emerald-400 mt-1">
                {formatUsdt(user?.total_earned ?? 0)}
              </p>
            </div>
            <div className="border-t border-[#1d273b] pt-3">
              <p className="text-xs text-slate-400">Balance</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-slate-100 mt-1">
                {formatUsdt(user?.wallet_balance ?? 0)}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* History Tabs */}
      <section className="rounded-2xl border border-[#1d273b] bg-[#0e131f] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1d273b] flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090d16] border border-[#1d273b]">
            {(
              [
                { id: 'withdrawals', label: 'Withdrawals' },
                { id: 'submissions', label: 'My Proofs' },
                { id: 'referrals', label: 'Referrals' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'bg-[#172136] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openExternalUrl(`https://t.me/${data?.config.support_handle || 'TaskBotSupport'}`)}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
          >
            <span>Help & Support</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            <div className="h-12 rounded-lg bg-[#141c2d]" />
            <div className="h-12 rounded-lg bg-[#141c2d]" />
          </div>
        ) : tab === 'withdrawals' ? (
          (data?.withdrawals.length ?? 0) === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No withdrawal requests yet.</p>
          ) : (
            <div className="divide-y divide-[#1a2335]">
              {data!.withdrawals.map((w) => (
                <div key={w.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 font-mono tabular-nums">
                      {formatUsdt(w.net_amount_usdt)} USDT
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {shortAddress(w.bep20_address)}
                      <span aria-hidden="true" className="mx-1.5 text-slate-600">
                        ·
                      </span>
                      {formatRelativeDate(w.created_at)}
                      {w.admin_note ? ` · ${w.admin_note}` : ''}
                    </p>
                  </div>
                  <StatusText status={w.status} />
                </div>
              ))}
            </div>
          )
        ) : tab === 'submissions' ? (
          (data?.submissions.length ?? 0) === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No completed task proofs yet.</p>
          ) : (
            <div className="divide-y divide-[#1a2335]">
              {data!.submissions.map((s) => (
                <div key={s.id} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{s.task_title}</p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      +{formatUsdt(s.reward_usdt)} USDT
                      <span aria-hidden="true" className="mx-1.5 text-slate-600">
                        ·
                      </span>
                      {formatRelativeDate(s.created_at)}
                    </p>
                  </div>
                  <StatusText status={s.status} />
                </div>
              ))}
            </div>
          )
        ) : (data?.referrals.length ?? 0) === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Users className="w-6 h-6 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-400">No referrals yet. Share your link to start earning.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#1a2335]">
            {data!.referrals.map((r) => (
              <div key={r.tg_user_id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 truncate">
                    {r.first_name} {r.last_name || ''}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {r.username ? `@${r.username}` : `ID ${r.tg_user_id}`}
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">
                      ·
                    </span>
                    {r.tasks_completed} tasks completed
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-emerald-400">
                  {formatUsdt(r.total_earned)} earned
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
