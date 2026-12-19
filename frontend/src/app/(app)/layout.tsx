'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import AppShell from '@/components/layout/AppShell';
import { Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
