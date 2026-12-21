'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getTelegramWebApp, triggerHaptic } from '@/lib/api-client';
import type { AppConfigPublic, TaskRecord, UserRecord } from '@/lib/types';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface BootstrapResponse {
  user: UserRecord | null;
  tasks: TaskRecord[];
  is_admin: boolean;
  is_preview: boolean;
  auth_provider: 'telegram' | 'google' | null;
  admin_claimed: boolean;
  bot_configured: boolean;
  setup_required: boolean;
  auth_error: string | null;
  config: AppConfigPublic;
}

interface TelegramContextValue {
  user: UserRecord | null;
  config: AppConfigPublic | null;
  initialTasks: TaskRecord[];
  isAdmin: boolean;
  adminClaimed: boolean;
  botConfigured: boolean;
  claimingAdmin: boolean;
  authProvider: 'telegram' | 'google' | null;
  loading: boolean;
  authError: string | null;
  refreshSession: () => Promise<void>;
  refreshBranding: () => Promise<void>;
  claimAdmin: () => Promise<boolean>;
  signOut: () => Promise<void>;
  updateUser: (user: UserRecord | null | undefined) => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
}

const TelegramContext = createContext<TelegramContextValue | null>(null);

export function TelegramProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [config, setConfig] = useState<AppConfigPublic | null>(null);
  const [initialTasks, setInitialTasks] = useState<TaskRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [botConfigured, setBotConfigured] = useState(true);
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [authProvider, setAuthProvider] = useState<'telegram' | 'google' | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      if (tone === 'success') triggerHaptic('success');
      if (tone === 'error') triggerHaptic('error');
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    },
    []
  );

  const refreshBranding = useCallback(async () => {
    try {
      const res = await apiRequest<{ config: AppConfigPublic }>('/api/branding');
      setConfig(res.config);
      if (typeof res.config.admin_claimed === 'boolean') {
        setAdminClaimed(res.config.admin_claimed);
      }
      if (typeof res.config.bot_configured === 'boolean') {
        setBotConfigured(res.config.bot_configured);
      }
    } catch {
      // keep existing config if branding endpoint is unreachable
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      setAuthError(null);
      // Single batched D1 round-trip for config + active tasks + verified user profile
      const data = await apiRequest<BootstrapResponse>('/api/bootstrap');
      setUser(data.user);
      setConfig(data.config);
      setInitialTasks(Array.isArray(data.tasks) ? data.tasks : []);
      setIsAdmin(Boolean(data.is_admin));
      setAdminClaimed(Boolean(data.admin_claimed));
      setBotConfigured(Boolean(data.bot_configured));
      setAuthProvider(data.auth_provider ?? null);
      setAuthError(data.auth_error ?? null);
    } catch (err) {
      setUser(null);
      setIsAdmin(false);
      setAuthProvider(null);
      setAuthError(err instanceof Error ? err.message : 'Unable to connect right now.');
      void refreshBranding();
    } finally {
      setLoading(false);
    }
  }, [refreshBranding]);

  const claimAdmin = useCallback(async (): Promise<boolean> => {
    setClaimingAdmin(true);
    try {
      const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
      const res = await apiRequest<{
        ok: boolean;
        claimed: boolean;
        admin_id?: string;
        user?: UserRecord;
        bot_configured?: boolean;
      }>('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({
          first_name: tgUser?.first_name || undefined,
        }),
      });
      if (res.claimed) {
        setAdminClaimed(true);
        setIsAdmin(true);
        if (res.user) setUser(res.user);
        if (typeof res.bot_configured === 'boolean') setBotConfigured(res.bot_configured);
        setConfig((prev) => (prev ? { ...prev, admin_claimed: true } : prev));
        setAuthError(null);
        notify('Admin access claimed! Open Bot Settings to connect your Telegram Bot.', 'success');
        return true;
      }
      setAdminClaimed(true);
      notify('Admin has already been claimed.', 'error');
      return false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to claim admin access.';
      if (/already been claimed/i.test(msg)) {
        setAdminClaimed(true);
        setConfig((prev) => (prev ? { ...prev, admin_claimed: true } : prev));
      }
      notify(msg, 'error');
      return false;
    } finally {
      setClaimingAdmin(false);
    }
  }, [notify]);

  const signOut = useCallback(async () => {
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local session state even if network call fails
    }
    setUser(null);
    setIsAdmin(false);
    setAuthProvider(null);
    notify('Signed out.', 'info');
  }, [notify]);

  const updateUser = useCallback((next: UserRecord | null | undefined) => {
    if (next) setUser(next);
  }, []);

  useEffect(() => {
    const tg = getTelegramWebApp();
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      tg.setHeaderColor?.('#09090b');
      tg.setBackgroundColor?.('#09090b');
    }
    void refreshSession();
  }, [refreshSession]);

  // Dynamically inject favicon and document title from Admin Site Branding settings
  const faviconUrl = config?.site_favicon_url || '';
  const siteName = config?.site_name || '';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (siteName.trim()) {
      document.title = siteName.trim();
    }
  }, [siteName]);

  useEffect(() => {
    if (typeof document === 'undefined' || !faviconUrl) return;
    const head = document.head;
    if (!head) return;

    let link = head.querySelector<HTMLLinkElement>('link[data-site-favicon="true"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.setAttribute('data-site-favicon', 'true');
      head.appendChild(link);
    }
    link.href = faviconUrl;
  }, [faviconUrl]);

  return (
    <TelegramContext.Provider
      value={{
        user,
        config,
        initialTasks,
        isAdmin,
        adminClaimed,
        botConfigured,
        claimingAdmin,
        authProvider,
        loading,
        authError,
        refreshSession,
        refreshBranding,
        claimAdmin,
        signOut,
        updateUser,
        notify,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </TelegramContext.Provider>
  );
}

export function useTelegramSession() {
  const ctx = useContext(TelegramContext);
  if (!ctx) {
    throw new Error('useTelegramSession must be used inside TelegramProvider');
  }
  return ctx;
}
