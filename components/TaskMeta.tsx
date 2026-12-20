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
      return <Send className={`${className} text-cyan-400`} />;
    case 'visit_link':
      return <ExternalLink className={`${className} text-indigo-400`} />;
    case 'follow_social':
      return <UserPlus className={`${className} text-emerald-400`} />;
    case 'app_action':
      return <Smartphone className={`${className} text-sky-400`} />;
    default:
      return <Layers className={`${className} text-slate-300`} />;
  }
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (s === 'approved' || s === 'confirmed' || s === 'active' || s === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span className="capitalize">{status}</span>
      </span>
    );
  }
  if (s === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" />
        <span>Pending</span>
      </span>
    );
  }
  if (s === 'paused') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 whitespace-nowrap">
        <PauseCircle className="w-3.5 h-3.5" />
        <span>Paused</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5" />
      <span className="capitalize">{status}</span>
    </span>
  );
}
