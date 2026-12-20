import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { TelegramProvider } from '@/components/TelegramProvider';
import { AppShell } from '@/components/AppShell';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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
  themeColor: '#07090f',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[#07090f] text-slate-100 antialiased" suppressHydrationWarning>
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
