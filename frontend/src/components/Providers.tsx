'use client';

import { Suspense, type ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/lib/auth';
import { fetcher } from '@/lib/api';
import TopProgress from './TopProgress';

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher,
        // Keep showing the last data while new data loads (filters, pagination, revisits) — no blank flashes
        keepPreviousData: true,
        dedupingInterval: 4000,
        focusThrottleInterval: 15000,
        errorRetryCount: 2,
        shouldRetryOnError: (err: any) => !(err?.status >= 400 && err?.status < 500),
      }}
    >
      <AuthProvider>
        <Suspense fallback={null}>
          <TopProgress />
        </Suspense>
        {children}
      </AuthProvider>
      <Toaster richColors position="top-right" closeButton toastOptions={{ className: 'font-sans' }} />
    </SWRConfig>
  );
}
