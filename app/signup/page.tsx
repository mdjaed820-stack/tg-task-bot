import React, { Suspense } from 'react';
import { LoginView } from '@/components/LoginView';

export default function SignUpPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] animate-pulse" />}>
      <LoginView mode="signup" />
    </Suspense>
  );
}
