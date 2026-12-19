'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import AppShell, { BrandMark } from '@/components/layout/AppShell';
import { useAuth } from '@/lib/auth';

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#f8f7f5]">
        <BrandMark />
        <div className="h-[3px] w-40 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full w-2/5 animate-progress rounded-full bg-brand-700" />
        </div>
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
