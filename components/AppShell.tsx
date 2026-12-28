'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Home,
  ListChecks,
  Wallet,
  UserRound,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { BrandMark } from './BrandMark';
import { GoogleSignInButton } from './GoogleSignInButton';
import { formatUsdt } from '@/lib/types';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/tasks', label: 'Tasks', icon: ListChecks },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/profile', label: 'Profile', icon: UserRound },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    config,
    isAdmin,
    adminClaimed,
    botConfigured,
    claimingAdmin,
    claimAdmin,
    loading,
    authError,
    refreshSession,
    toasts,
    dismissToast,
  } = useTelegramSession();

  const isAuthPage = pathname === '/login' || pathname === '/signup';
  const isAdminPage = pathname.startsWith('/admin');
  const isChangelogPage = pathname === '/v' || pathname.startsWith('/v/');
  const isPublicBrowsePage = pathname === '/' || pathname.startsWith('/tasks') || isChangelogPage;
  const isRouteActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const siteName = config?.site_name?.trim() || 'Task Bot';

  const handleClaimAdminClick = async () => {
    const ok = await claimAdmin();
    if (ok) {
      router.push('/admin');
    }
  };

  return (
    <div
      className={`min-h-screen text-zinc-100 flex flex-col ${
        isChangelogPage ? 'bg-[#0b0c12]' : 'bg-[#09090b]'
      }`}
    >
      {/* Compact single-row top bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#09090b]/95 border-b border-white/10">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          {/* Brand mark with dynamic uploaded logo & site name */}
          <Link href="/" className="whitespace-nowrap shrink-0">
            <BrandMark size="sm" />
          </Link>

          {/* Tablet single-line nav links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex lg:hidden items-center gap-6 text-sm font-medium text-zinc-400"
          >
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-zinc-50 border-indigo-400'
                      : 'border-transparent hover:text-zinc-200'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                href="/admin"
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  isRouteActive('/admin')
                    ? 'text-indigo-300 border-indigo-400'
                    : 'border-transparent hover:text-indigo-300'
                }`}
              >
                Admin
              </Link>
            )}
          </nav>

          {/* Right action zone */}
          <div className="flex items-center gap-2 shrink-0">
            {config && !adminClaimed && !isAdminPage && (
              <button
                type="button"
                disabled={claimingAdmin}
                onClick={() => void handleClaimAdminClick()}
                className="min-h-[36px] px-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{claimingAdmin ? 'Claiming…' : 'Claim Admin'}</span>
              </button>
            )}
            {isAdmin && (
              <Link
                href="/admin"
                aria-label="Open Admin panel"
                className={`lg:hidden min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  isRouteActive('/admin')
                    ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
                    : 'bg-white/[0.03] text-zinc-300 border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin</span>
              </Link>
            )}
            {user ? (
              <Link
                href="/wallet"
                className="min-h-[36px] px-3.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <span className="font-mono tabular-nums text-emerald-400">
                  {formatUsdt(user.wallet_balance)}
                </span>
                <span className="text-zinc-400">USDT</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="min-h-[36px] px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Body Layout: Desktop Sidebar (hidden on auth & admin pages so Admin has its own dedicated sidebar) */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto flex">
        {!isAuthPage && !isAdminPage && (
          <aside
            aria-label="Sidebar Navigation"
            className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-white/10 bg-[#0b0d14]/70 px-4 py-6 justify-between gap-6"
          >
            <div className="space-y-6">
              <Link href="/" className="block px-2">
                <BrandMark size="md" showTagline />
              </Link>

              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`min-h-[42px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-all border ${
                        active
                          ? 'bg-indigo-500/15 text-zinc-50 border-indigo-400/25 shadow-sm shadow-indigo-950/30'
                          : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-indigo-400' : 'text-zinc-400'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}

                {isAdmin && (
                  <Link
                    href="/admin"
                    className="min-h-[42px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-all border border-transparent text-zinc-400 hover:text-indigo-300 hover:bg-white/[0.04]"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span className="truncate">Admin Console</span>
                  </Link>
                )}
              </nav>
            </div>

            <div className="space-y-3 pt-4 border-t border-white/10">
              {user && (
                <div className="px-3.5 py-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] font-medium text-zinc-400">Available balance</p>
                  <p className="font-mono tabular-nums text-base font-semibold text-emerald-400 mt-0.5">
                    {formatUsdt(user.wallet_balance)}{' '}
                    <span className="text-xs font-normal text-zinc-400">USDT</span>
                  </p>
                </div>
              )}
              <Link
                href="/login"
                className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] flex items-center gap-2.5 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>{user ? 'Switch Account' : 'Sign In / Sign Up'}</span>
              </Link>
            </div>
          </aside>
        )}

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Main Content */}
          <main
            className={`flex-1 w-full mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12 ${
              isAdminPage ? 'max-w-[1440px]' : 'max-w-5xl'
            }`}
          >
            {isAuthPage || isAdminPage || isChangelogPage ? (
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {children}
              </motion.div>
            ) : loading && !user ? (
              <div className="space-y-4 pt-2 animate-pulse">
                <div className="h-44 rounded-2xl bg-white/[0.03] border border-white/10" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="h-20 rounded-xl bg-white/[0.03] border border-white/5" />
                  <div className="h-20 rounded-xl bg-white/[0.03] border border-white/5" />
                  <div className="h-20 rounded-xl bg-white/[0.03] border border-white/5" />
                  <div className="h-20 rounded-xl bg-white/[0.03] border border-white/5" />
                </div>
                <div className="h-56 rounded-2xl bg-white/[0.03] border border-white/10" />
              </div>
            ) : authError && !user && !isPublicBrowsePage ? (
              <div className="max-w-md mx-auto mt-14 p-6 rounded-2xl bg-[#0f111a] border border-white/10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6 text-indigo-400" />
                </div>
                <div className="space-y-1">
                  <h1 className="text-lg font-semibold text-zinc-50">
                    {!adminClaimed && !botConfigured ? 'Initial Bot Setup' : 'Sign in to continue'}
                  </h1>
                  <p className="text-sm text-zinc-400">{authError}</p>
                </div>
                <div className="space-y-2.5 pt-1">
                  {config && !adminClaimed && (
                    <button
                      type="button"
                      disabled={claimingAdmin}
                      onClick={() => void handleClaimAdminClick()}
                      className="w-full min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {claimingAdmin ? 'Claiming Admin…' : 'Claim Admin & Connect Bot'}
                    </button>
                  )}
                  {config?.google_login_enabled && config?.google_configured && (
                    <GoogleSignInButton />
                  )}
                  <button
                    onClick={() => void refreshSession()}
                    className="w-full min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Try Again
                  </button>
                  <Link
                    href="/login"
                    className="block text-xs text-indigo-400 hover:text-indigo-300 pt-1"
                  >
                    Open full sign-in options
                  </Link>
                </div>
              </div>
            ) : (
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {children}
              </motion.div>
            )}
          </main>

          {/* Branded Footer */}
          <footer className="border-t border-white/10 bg-[#09090b]/80 px-4 sm:px-6 py-5 mb-16 lg:mb-0">
            <div
              className={`mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                isAdminPage ? 'max-w-[1440px]' : 'max-w-5xl'
              }`}
            >
              <BrandMark size="sm" showTagline />
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
                <Link href="/" className="hover:text-zinc-200 transition-colors">
                  Home
                </Link>
                <Link href="/tasks" className="hover:text-zinc-200 transition-colors">
                  Tasks
                </Link>
                <Link href="/wallet" className="hover:text-zinc-200 transition-colors">
                  Wallet
                </Link>
                <Link href="/v" className="hover:text-zinc-200 transition-colors">
                  Releases
                </Link>
                <Link href="/login" className="hover:text-zinc-200 transition-colors">
                  Sign In
                </Link>
                <span className="text-zinc-600">© {new Date().getFullYear()} {siteName}</span>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Mobile / Telegram Mini App fixed 4-tab bottom navigation */}
      {!isAuthPage && (
        <nav
          aria-label="Bottom Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0f111a]/98 border-t border-white/10 pb-safe"
        >
          <div className="grid grid-cols-4 h-16 max-w-lg mx-auto px-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                    active ? 'text-indigo-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="bottom-tab-indicator"
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute top-0 w-8 h-0.5 rounded-full bg-gradient-to-r from-indigo-400 to-violet-400"
                    />
                  )}
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                  <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {/* Glassmorphic Toast notifications */}
      <div
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 max-w-sm ml-auto pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[#0f111a] border border-white/15 shadow-lg text-sm text-zinc-100"
            >
              {toast.tone === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              )}
              {toast.tone === 'error' && (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              {toast.tone === 'info' && (
                <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-zinc-400 hover:text-zinc-200 p-0.5 -m-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
