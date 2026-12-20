'use client';

import React from 'react';
import {
  Send,
  ExternalLink,
  UserPlus,
  Smartphone,
  Layers,
  CheckCircle2,
  Clock,
  XCircle,
  PauseCircle,
} from 'lucide-react';
import type { TaskCategory } from '@/lib/types';

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: TaskCategory;
  className?: string;
}) {
  switch (category) {
    case 'telegram_join':
      return <Send className={`${className} text-indigo-400`} />;
    case 'visit_link':
      return <ExternalLink className={`${className} text-violet-400`} />;
    case 'follow_social':
      return <UserPlus className={`${className} text-emerald-400`} />;
    case 'app_action':
      return <Smartphone className={`${className} text-cyan-400`} />;
    default:
      return <Layers className={`${className} text-zinc-300`} />;
  }
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (
    s === 'approved' ||
    s === 'confirmed' ||
    s === 'active' ||
    s === 'completed' ||
    s === 'live'
  ) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span className="capitalize">{status}</span>
      </span>
    );
  }
  if (s === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/25 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0" />
        <span>Pending</span>
      </span>
    );
  }
  if (s === 'paused') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-zinc-500/10 text-zinc-300 border border-white/10 whitespace-nowrap">
        <PauseCircle className="w-3 h-3 shrink-0" />
        <span>Paused</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/25 whitespace-nowrap">
      <XCircle className="w-3 h-3 shrink-0" />
      <span className="capitalize">{status}</span>
    </span>
  );
}
