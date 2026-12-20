'use client';

import React, { useEffect, useState } from 'react';
import { Activity, TrendingUp, Layers, CheckCircle2, Clock } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import {
  CATEGORY_LABELS,
  formatUsdt,
  type AnalystSummary,
} from '@/lib/types';

interface AnalystCardProps {
  variant?: 'compact' | 'full';
}

export function AnalystCard({ variant = 'compact' }: AnalystCardProps) {
  const [summary, setSummary] = useState<AnalystSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<{ summary: AnalystSummary }>('/api/analytics/summary')
      .then((res) => {
        if (active) setSummary(res.summary);
      })
      .catch(() => {
        if (active) setSummary(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 animate-pulse space-y-4">
        <div className="h-5 w-40 rounded-lg bg-white/[0.05]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="h-16 rounded-xl bg-white/[0.04]" />
          <div className="h-16 rounded-xl bg-white/[0.04]" />
          <div className="h-16 rounded-xl bg-white/[0.04]" />
          <div className="h-16 rounded-xl bg-white/[0.04]" />
        </div>
        <div className="h-28 rounded-xl bg-white/[0.04]" />
      </section>
    );
  }

  if (!summary) return null;

  const maxTrend = Math.max(
    1,
    ...summary.trend.flatMap((pt) => [pt.inflow, pt.outflow])
  );
  const netPositive = summary.net_flow_usdt >= 0;
  const visibleCategories =
    variant === 'compact' ? summary.categories.slice(0, 3) : summary.categories;

  return (
    <section
      aria-label="Performance analyst overview"
      className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm p-5 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-indigo-300" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-zinc-50">
              Performance analyst
            </h2>
            <p className="text-xs text-zinc-400">
              Live task velocity, approval rate, and 7-day USDT flow
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-mono tabular-nums text-emerald-300">
              {summary.total_completed_slots}
            </span>
            <span className="text-emerald-400/80">filled</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 bg-indigo-500/10 border border-indigo-400/20">
            <Clock className="w-3.5 h-3.5 text-indigo-300" />
            <span className="font-mono tabular-nums text-indigo-200">
              {summary.total_available_slots}
            </span>
            <span className="text-indigo-300/80">open</span>
          </span>
        </div>
      </div>

      {/* 4 Key Analyst Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-3.5 hover:border-white/15 transition-colors">
          <p className="text-[11px] font-medium text-zinc-400">Completion rate</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-violet-300 mt-1">
            {summary.completion_rate_pct}%
          </p>
        </div>

        <div className="rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-3.5 hover:border-white/15 transition-colors">
          <p className="text-[11px] font-medium text-zinc-400">Approval rate</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-emerald-400 mt-1">
            {summary.approval_rate_pct}%
          </p>
        </div>

        <div className="rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-3.5 hover:border-white/15 transition-colors">
          <p className="text-[11px] font-medium text-zinc-400">Net liquidity flow</p>
          <p
            className={`font-mono tabular-nums text-xl font-semibold mt-1 ${
              netPositive ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {netPositive ? '+' : ''}
            {formatUsdt(summary.net_flow_usdt)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-3.5 hover:border-white/15 transition-colors">
          <p className="text-[11px] font-medium text-zinc-400">Avg task reward</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-indigo-300 mt-1">
            {formatUsdt(summary.avg_reward_usdt)}{' '}
            <span className="text-xs font-normal text-zinc-400">USDT</span>
          </p>
        </div>
      </div>

      {/* 7-day Flow Trend & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 7-day Inflow vs Outflow Chart */}
        <div className="lg:col-span-7 rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-4 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-indigo-400" />
              7-day USDT flow
            </span>
            <div className="flex items-center gap-3 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Inflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-400" />
                Payouts
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-24 pt-2">
            {summary.trend.map((pt) => {
              const inflowPct = Math.max(8, Math.round((pt.inflow / maxTrend) * 100));
              const outflowPct = Math.max(
                pt.outflow > 0 ? 10 : 4,
                Math.round((pt.outflow / maxTrend) * 100)
              );
              return (
                <div
                  key={pt.label}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                  title={`${pt.label}: +${formatUsdt(pt.inflow)} / -${formatUsdt(pt.outflow)} USDT`}
                >
                  <div className="w-full flex items-end justify-center gap-1 h-16">
                    <div
                      style={{ height: `${inflowPct}%` }}
                      className="w-2.5 sm:w-3 rounded-t-md bg-gradient-to-t from-emerald-500/70 to-emerald-400 transition-all"
                    />
                    <div
                      style={{ height: `${outflowPct}%` }}
                      className="w-2.5 sm:w-3 rounded-t-md bg-gradient-to-t from-indigo-600/80 to-violet-400 transition-all"
                    />
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category Performance */}
        <div className="lg:col-span-5 rounded-xl bg-[#0b0d14]/80 border border-white/[0.07] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-violet-400" />
              Category breakdown
            </span>
            {summary.pending_reviews > 0 && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-mono tabular-nums font-medium bg-amber-500/10 text-amber-300 border border-amber-500/25">
                {summary.pending_reviews} pending
              </span>
            )}
          </div>

          {visibleCategories.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">
              Category activity appears as tasks launch.
            </p>
          ) : (
            <div className="space-y-3">
              {visibleCategories.map((cat) => {
                const pct =
                  cat.total_slots > 0
                    ? Math.min(100, Math.round((cat.completed_slots / cat.total_slots) * 100))
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-200 truncate">
                        {CATEGORY_LABELS[cat.category]}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                        {formatUsdt(cat.volume_usdt)} USDT · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, pct)}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-400 to-emerald-400"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
