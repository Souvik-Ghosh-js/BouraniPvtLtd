'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Badge, PageHeader, Skeleton, Tabs, TableSkeleton, TodoStrip } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import DeadStockTab from '@/components/reports/DeadStockTab';
import VendorExchangeTab from '@/components/reports/VendorExchangeTab';

type Tab = 'dead' | 'exchange';

/** Same default keys the tabs use, so SWR dedupes these into the tabs' own requests. */
interface DeadSummary {
  total_qty: number;
}
interface ExchangeSummary {
  groups: { days_left: number; qty_unsold: number }[];
}

function AlertsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = sp.get('tab') === 'exchange' ? 'exchange' : 'dead';

  const { data: dead } = useApi<DeadSummary>('/alerts/dead-stock');
  const { data: ex } = useApi<ExchangeSummary>('/alerts/vendor-exchange');
  const upcoming = (ex?.groups ?? []).filter((g) => g.days_left >= 0);
  const overdue = (ex?.groups ?? []).filter((g) => g.days_left < 0);
  const dueThisWeek = upcoming.filter((g) => g.days_left <= 7);

  const count = (n: number | undefined, tone: 'amber' | 'red') => (n ? <Badge tone={tone} className="ml-1.5 px-1.5 py-0 text-[10px]">{n}</Badge> : null);

  return (
    <div>
      <PageHeader title="Alerts" subtitle="Slow-moving stock and vendor exchange deadlines that need action" />
      <TodoStrip
        items={[
          { n: dueThisWeek.length, label: `exchange lot${dueThisWeek.length === 1 ? '' : 's'} due within 7 days`, href: '/alerts?tab=exchange' },
          { n: upcoming.length - dueThisWeek.length, label: 'more lots nearing exchange deadline', href: '/alerts?tab=exchange' },
          { n: Number(dead?.total_qty || 0), label: 'dead-stock pieces to move', href: '/alerts?tab=dead' },
        ]}
      />
      <div className="mb-5 no-print">
        <Tabs
          value={tab}
          onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
          tabs={[
            { value: 'dead', label: <span className="inline-flex items-center">Dead Stock{tab !== 'dead' && count(Number(dead?.total_qty || 0), 'amber')}</span> },
            { value: 'exchange', label: <span className="inline-flex items-center">Vendor Exchange Deadlines{tab !== 'exchange' && count(upcoming.length + overdue.length, overdue.length ? 'red' : 'amber')}</span> },
          ]}
        />
      </div>
      {tab === 'dead' ? <DeadStockTab /> : <VendorExchangeTab />}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-5">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-10 w-80 rounded-full" />
          <TableSkeleton rows={8} cols={6} />
        </div>
      }
    >
      <AlertsInner />
    </Suspense>
  );
}
