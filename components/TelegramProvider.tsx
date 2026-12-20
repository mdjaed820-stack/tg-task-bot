'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getTelegramWebApp, triggerHaptic } from '@/lib/api-client';
import type { AppConfigPublic, AuthSessionResponse, UserRecord } from '@/lib/types';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface TelegramContextValue {
  user: UserRecord | null;
  config: AppConfigPublic | null;
  isAdmin: boolean;
  isPreview: boolean;
  authProvider: 'telegram' | 'google' | 'preview' | null;
  loading: boolean;
  authError: string | null;
  refreshSession: () => Promise<void>;
  refreshBranding: () => Promise<void>;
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [authProvider, setAuthProvider] = useState<'telegram' | 'google' | 'preview' | null>(null);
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
    } catch {
      // keep existing config if branding endpoint is unreachable
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      setAuthError(null);
      const data = await apiRequest<AuthSessionResponse>('/api/auth/me');
      setUser(data.user);
      setConfig(data.config);
      setIsAdmin(data.is_admin);
      setIsPreview(data.is_preview);
      setAuthProvider(data.auth_provider ?? (data.is_preview ? 'preview' : 'telegram'));
    } catch (err) {
      setUser(null);
      setIsAdmin(false);
      setIsPreview(false);
      setAuthProvider(null);
      setAuthError(err instanceof Error ? err.message : 'Unable to connect right now.');
      void refreshBranding();
    } finally {
      setLoading(false);
    }
  }, [refreshBranding]);

  const signOut = useCallback(async () => {
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local session state even if network call fails
    }
    setUser(null);
    setIsAdmin(false);
    setIsPreview(false);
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
      tg.setHeaderColor?.('#07090f');
      tg.setBackgroundColor?.('#07090f');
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
        isAdmin,
        isPreview,
        authProvider,
        loading,
        authError,
        refreshSession,
        refreshBranding,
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
