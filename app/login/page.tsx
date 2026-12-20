import React, { Suspense } from 'react';
import { LoginView } from '@/components/LoginView';

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] animate-pulse" />}>
      <LoginView mode="login" />
    </Suspense>
  );
}
