'use client';

import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { PageHeader, Tabs } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import CollectionsTab from '@/components/reports/CollectionsTab';
import SlabSalesTab from '@/components/reports/SlabSalesTab';
import ValuationTab from '@/components/reports/ValuationTab';

type Tab = 'collections' | 'slabs' | 'valuation';

export default function ReportsPage() {
  const { user } = useAuth();
  const canValuation = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';
  const [tab, setTab] = useState<Tab>('collections');

  const tabs: { value: Tab; label: string }[] = [
    { value: 'collections', label: 'Collections' },
    { value: 'slabs', label: 'Price-Slab Sales' },
    ...(canValuation ? [{ value: 'valuation' as Tab, label: 'Stock Valuation' }] : []),
  ];

  return (
    <div>
      <PageHeader
        icon={<BarChart3 className="h-5 w-5" />}
        title="Reports"
        subtitle={user?.role === 'STORE' ? `Sales reports for ${user.location_name ?? 'your store'}` : 'Collections, price-slab performance and stock valuation across the network'}
      />
      <div className="mb-5 no-print">
        <Tabs value={tab} onChange={setTab} tabs={tabs} />
      </div>
      {tab === 'collections' && <CollectionsTab />}
      {tab === 'slabs' && <SlabSalesTab />}
      {tab === 'valuation' && canValuation && <ValuationTab />}
    </div>
  );
}
