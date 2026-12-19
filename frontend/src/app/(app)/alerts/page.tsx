'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BellRing } from 'lucide-react';
import { LoadingBlock, PageHeader, Tabs } from '@/components/ui';
import DeadStockTab from '@/components/reports/DeadStockTab';
import VendorExchangeTab from '@/components/reports/VendorExchangeTab';

type Tab = 'dead' | 'exchange';

function AlertsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = sp.get('tab') === 'exchange' ? 'exchange' : 'dead';

  return (
    <div>
      <PageHeader icon={<BellRing className="h-5 w-5" />} title="Alerts" subtitle="Slow-moving stock and vendor exchange deadlines that need action" />
      <div className="mb-5 no-print">
        <Tabs
          value={tab}
          onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
          tabs={[
            { value: 'dead', label: 'Dead Stock' },
            { value: 'exchange', label: 'Vendor Exchange Deadlines' },
          ]}
        />
      </div>
      {tab === 'dead' ? <DeadStockTab /> : <VendorExchangeTab />}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AlertsInner />
    </Suspense>
  );
}
