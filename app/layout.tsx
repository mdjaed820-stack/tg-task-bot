import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import { TelegramProvider } from '@/components/TelegramProvider';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Task Bot — Earn & Post Micro-Tasks on Telegram',
  description:
    'Instant zero-login Telegram Mini App for completing micro-tasks, posting campaigns, and managing BEP20 USDT rewards.',
  openGraph: {
    title: 'Task Bot — Earn & Post Micro-Tasks on Telegram',
    description:
      'Instant zero-login Telegram Mini App for completing micro-tasks, posting campaigns, and managing BEP20 USDT rewards.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Task Bot — Earn & Post Micro-Tasks on Telegram',
    description:
      'Instant zero-login Telegram Mini App for completing micro-tasks, posting campaigns, and managing BEP20 USDT rewards.',
  },
};

export const viewport: Viewport = {
  themeColor: '#09090b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
      </head>
      <body
        className="min-h-screen bg-[#09090b] text-zinc-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200"
        suppressHydrationWarning
      >
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
        <TelegramProvider>
          <AppShell>{children}</AppShell>
        </TelegramProvider>
      </body>
    </html>
  );
}
