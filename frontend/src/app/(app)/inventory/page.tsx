'use client';

import Link from 'next/link';
import { useState } from 'react';
import { List } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, useMeta } from '@/lib/hooks';
import { inr, num } from '@/lib/format';
import { qs } from '@/lib/api';
import type { StockSummary } from '@/lib/insights';
import { Button, ErrorBox, PageHeader, StatCell, StatStrip } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import SlabStockTable from '@/components/insights/SlabStockTable';
import { CardTableSkeleton, StatStripSkeleton } from '@/components/insights/common';

export default function InventoryPage() {
  const { user } = useAuth();
  const { locations } = useMeta();
  const isStore = user?.role === 'STORE';
  const [locationId, setLocationId] = useState<number | ''>('');
  const effectiveLoc = isStore ? user?.location_id ?? '' : locationId;
  const { data, error, isLoading, mutate } = useApi<StockSummary>('/stock/summary', { location_id: isStore ? undefined : locationId || undefined });

  const locName = effectiveLoc ? locations.find((l) => l.id === effectiveLoc)?.name ?? user?.location_name : 'Whole network';
  const slabs = data?.slabs ?? [];
  const saree = slabs.filter((s) => s.category_code === 'S');
  const churidar = slabs.filter((s) => s.category_code === 'C');
  const hl = slabs.filter((s) => s.is_highlight);
  const hlStock = hl.reduce((a, s) => a + Number(s.in_stock || 0), 0);
  const hlSold = hl.reduce((a, s) => a + Number(s.sold || 0), 0);
  const showCost = slabs.some((s) => s.stock_value_cost !== null && s.stock_value_cost !== undefined);
  // location switched: previous location's numbers stay on screen (faded) until the new ones arrive
  const refreshing = isLoading && !!data;

  return (
    <div>
      <PageHeader
        title="Price-Slab Stock"
        subtitle={`Received, dispatched, sold and live stock per price slab · ${locName}`}
        actions={
          <>
            {!isStore && <LocationSelect value={locationId} onChange={setLocationId} allLabel="Whole network" className="w-60" />}
            <Link href={`/inventory/items${qs({ location_id: effectiveLoc || undefined, status: 'IN_STOCK' })}`}>
              <Button variant="outline" icon={<List className="h-4 w-4" />}>
                All pieces
              </Button>
            </Link>
          </>
        }
      />

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-5">
          <StatStripSkeleton cells={4} />
          <CardTableSkeleton rows={8} cols={8} />
          <CardTableSkeleton rows={5} cols={8} />
        </div>
      ) : (
        <div className="animate-fade space-y-5">
          <StatStrip className="mb-0">
            <StatCell
              label="In stock"
              value={`${num(data.totals.in_stock)} pcs`}
              sub={`${num(saree.reduce((a, s) => a + s.in_stock, 0))} sarees · ${num(churidar.reduce((a, s) => a + s.in_stock, 0))} churidars`}
            />
            <StatCell
              label="Stock value (MRP)"
              value={inr(data.totals.stock_value_mrp)}
              sub={data.totals.stock_value_cost !== null && data.totals.stock_value_cost !== undefined ? `Cost ${inr(data.totals.stock_value_cost)}` : 'At MRP'}
            />
            <StatCell label="Sold (all time)" value={`${num(data.totals.sold)} pcs`} sub={`${num(data.totals.received)} received · ${num(data.totals.dispatched)} dispatched`} />
            <StatCell label="₹650 Signature range" value={`${num(hlStock)} pcs`} sub={`${num(hlSold)} sold so far`} highlight />
          </StatStrip>

          <SlabStockTable title="Sarees" rows={saree} locationId={effectiveLoc} showCost={showCost} refreshing={refreshing} />
          <SlabStockTable title="Churidars" rows={churidar} locationId={effectiveLoc} showCost={showCost} refreshing={refreshing} />
          <p className="text-xs leading-relaxed text-slate-500">
            <b className="font-semibold text-slate-700">Received</b> = stock-in + transfers in{!effectiveLoc && ' (whole network: purchases only)'}. <b className="font-semibold text-slate-700">Sold</b> = sales net of customer returns and cancellations.{' '}
            <b className="font-semibold text-slate-700">In stock</b> is the live piece count.
          </p>
        </div>
      )}
    </div>
  );
}
