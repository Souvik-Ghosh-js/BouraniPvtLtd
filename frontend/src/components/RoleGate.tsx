'use client';

import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Role } from '@/lib/types';
import { EmptyState } from './ui';

/** Wrap a page's content to restrict it to certain roles. */
export default function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title="You don't have access to this page" description="Ask your head office admin if you need access." />;
  }
  return <>{children}</>;
}
