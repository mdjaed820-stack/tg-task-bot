'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Send, ShieldCheck } from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { BrandMark } from './BrandMark';
import { GoogleSignInButton } from './GoogleSignInButton';
import { openExternalUrl } from '@/lib/api-client';

interface LoginViewProps {
  mode?: 'login' | 'signup';
}

export function LoginView({ mode = 'login' }: LoginViewProps) {
  const searchParams = useSearchParams();
  const { user, config, notify } = useTelegramSession();

  const errorCode = searchParams.get('error');
  useEffect(() => {
    if (errorCode === 'google_disabled') {
      notify('Google Login is currently turned off by the site administrator.', 'info');
    } else if (errorCode === 'oauth_failed') {
      notify('Google sign-in could not be completed. Please try again.', 'error');
    }
  }, [errorCode, notify]);

  const siteName = config?.site_name?.trim() || 'Task Bot';
  const siteTagline =
    config?.site_tagline?.trim() ||
    'Complete quick community tasks, grow your channels, and settle instantly in USDT.';
  const botUsername = config?.bot_username || 'TaskBotApp';
  const googleReady = Boolean(config?.google_login_enabled && config?.google_configured);

  return (
    <div className="min-h-[78vh] flex items-center justify-center py-8 px-2">
      <div className="w-full max-w-md rounded-2xl border border-[#24314a] bg-[#0e131f] p-6 sm:p-8 space-y-6">
        {/* Brand header */}
        <div className="space-y-3">
          <BrandMark size="lg" />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
              {mode === 'signup' ? `Create your ${siteName} account` : `Sign in to ${siteName}`}
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">{siteTagline}</p>
          </div>
        </div>

        {/* Already authenticated shortcut */}
        {user && (
          <div className="p-4 rounded-xl bg-[#090d16] border border-[#1d273b] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-400">Active session</p>
              <p className="text-sm font-medium text-slate-100 truncate">
                {user.first_name}
                {user.email ? ` · ${user.email}` : user.username ? ` · @${user.username}` : ''}
              </p>
            </div>
            <Link
              href="/"
              className="min-h-[38px] px-3.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
            >
              <span>Open App</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Sign-in actions */}
        <div className="space-y-3">
          <GoogleSignInButton
            label={mode === 'signup' ? 'Continue with Google' : 'Continue with Google'}
          />

          {!googleReady && (
            <p className="text-xs text-slate-400 leading-relaxed px-1">
              Google Login can be enabled anytime by an administrator in Settings.
            </p>
          )}

          <div className="relative py-1 flex items-center gap-3">
            <div className="flex-1 h-px bg-[#1d273b]" />
            <span className="text-[11px] text-slate-500 uppercase tracking-wider">or</span>
            <div className="flex-1 h-px bg-[#1d273b]" />
          </div>

          <button
            type="button"
            onClick={() => openExternalUrl(`https://t.me/${botUsername}`)}
            className="w-full min-h-[48px] px-5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Open in Telegram</span>
          </button>
        </div>

        {/* Footer switch between Login and Sign Up */}
        <div className="pt-4 border-t border-[#1d273b] flex items-center justify-between gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Instant account setup
          </span>
          {mode === 'signup' ? (
            <Link href="/login" className="text-cyan-400 hover:text-cyan-300 font-medium">
              Sign in instead
            </Link>
          ) : (
            <Link href="/signup" className="text-cyan-400 hover:text-cyan-300 font-medium">
              Create account
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
