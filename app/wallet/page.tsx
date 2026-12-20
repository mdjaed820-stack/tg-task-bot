import { Suspense } from 'react';
import { WalletView } from '@/components/WalletView';

export default function WalletPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-10 w-40 rounded-lg bg-[#0e131f]" />
          <div className="h-64 rounded-2xl bg-[#0e131f]" />
        </div>
      }
    >
      <WalletView />
    </Suspense>
  );
}
