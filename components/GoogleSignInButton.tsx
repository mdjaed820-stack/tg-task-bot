'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, LogIn } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { useTelegramSession } from './TelegramProvider';

interface GoogleSignInButtonProps {
  label?: string;
  redirectTo?: string;
  className?: string;
}

export function GoogleSignInButton({
  label = 'Continue with Google',
  redirectTo = '/',
  className = '',
}: GoogleSignInButtonProps) {
  const router = useRouter();
  const { config, refreshSession, notify } = useTelegramSession();
  const [busy, setBusy] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const isEnabled = Boolean(config?.google_login_enabled);
  const isConfigured = Boolean(config?.google_configured);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setBusy(false);
        void refreshSession().then(() => {
          notify('Signed in with Google.', 'success');
          router.push(redirectTo);
        });
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setBusy(false);
        notify(payload.error || 'Google sign-in could not be completed.', 'error');
      }
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [notify, redirectTo, refreshSession, router]);

  async function handleClick() {
    if (busy) return;
    if (!isEnabled || !isConfigured) {
      notify('Google Login is not enabled yet in Admin Settings.', 'info');
      return;
    }

    const inIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    if (!inIframe) {
      setBusy(true);
      window.location.assign('/api/auth/google');
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ url: string }>('/api/auth/google?mode=popup');
      const popup = window.open(
        res.url,
        'taskbot_google_oauth',
        'width=520,height=640,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        setBusy(false);
        notify('Please allow popups for this site to continue with Google.', 'error');
        return;
      }
      popupRef.current = popup;
      pollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          popupRef.current = null;
          setBusy(false);
        }
      }, 450);
    } catch (err) {
      setBusy(false);
      notify(err instanceof Error ? err.message : 'Unable to start Google sign-in.', 'error');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={busy || !isEnabled || !isConfigured}
      className={`w-full min-h-[48px] px-5 rounded-xl bg-slate-50 hover:bg-white disabled:bg-[#141c2d] disabled:text-slate-400 disabled:border disabled:border-[#24314a] text-[#07090f] text-sm font-semibold inline-flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all whitespace-nowrap ${className}`}
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <LogIn className="w-4 h-4" />
      )}
      <span>{busy ? 'Connecting to Google…' : label}</span>
    </button>
  );
}
