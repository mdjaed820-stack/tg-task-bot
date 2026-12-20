'use client';

import React from 'react';
import { useTelegramSession } from './TelegramProvider';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export function BrandMark({ size = 'md', showTagline = false, className = '' }: BrandMarkProps) {
  const { config } = useTelegramSession();
  const siteName = config?.site_name?.trim() || 'Task Bot';
  const tagline = config?.site_tagline?.trim() || '';
  const customLogo = config?.site_logo_url?.trim() || '';

  const boxSize =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
      ? 'w-11 h-11 rounded-xl'
      : 'w-8 h-8 rounded-lg';

  const titleClass =
    size === 'sm'
      ? 'text-sm font-semibold tracking-tight text-slate-50'
      : size === 'lg'
      ? 'text-xl font-semibold tracking-tight text-slate-50'
      : 'text-base font-semibold tracking-tight text-slate-50';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <div
        className={`${boxSize} overflow-hidden border border-[#24314a] bg-[#111827] flex items-center justify-center shrink-0`}
      >
        <img
          src={customLogo || '/images/task-bot-emblem.jpg'}
          alt={`${siteName} logo`}
          referrerPolicy="no-referrer"
          className={
            customLogo
              ? 'w-full h-full object-contain p-0.5'
              : 'w-full h-full object-cover'
          }
        />
      </div>
      <div className="min-w-0">
        <p className={`${titleClass} truncate leading-tight`}>{siteName}</p>
        {showTagline && tagline && (
          <p className="text-[11px] text-slate-400 truncate leading-tight mt-0.5">
            {tagline}
          </p>
        )}
      </div>
    </div>
  );
}
