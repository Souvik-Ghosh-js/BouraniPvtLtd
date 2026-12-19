'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Boxes, PackageCheck, ShoppingBag, Star, IndianRupee, List } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, useMeta } from '@/lib/hooks';
import { inr, num } from '@/lib/format';
import { qs } from '@/lib/api';
import type { StockSummary } from '@/lib/insights';
import { Button, ErrorBox, LoadingBlock, PageHeader, StatCard } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import SlabStockTable from '@/components/insights/SlabStockTable';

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

  return (
    <div>
      <PageHeader
        icon={<Boxes className="h-5 w-5" />}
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

      {error ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="In stock" value={`${num(data.totals.in_stock)} pcs`} sub={`${num(saree.reduce((a, s) => a + s.in_stock, 0))} sarees · ${num(churidar.reduce((a, s) => a + s.in_stock, 0))} churidars`} icon={<PackageCheck className="h-5 w-5" />} tone="green" />
            <StatCard
              label="Stock value"
              value={inr(data.totals.stock_value_mrp)}
              sub={data.totals.stock_value_cost !== null && data.totals.stock_value_cost !== undefined ? `Cost ${inr(data.totals.stock_value_cost)}` : 'At MRP'}
              icon={<IndianRupee className="h-5 w-5" />}
            />
            <StatCard label="Sold (all time)" value={`${num(data.totals.sold)} pcs`} sub={`${num(data.totals.received)} received · ${num(data.totals.dispatched)} dispatched`} icon={<ShoppingBag className="h-5 w-5" />} tone="blue" />
            <StatCard label="₹650 Signature range" value={`${num(hlStock)} pcs`} sub={`${num(hlSold)} sold so far`} icon={<Star className="h-5 w-5" fill="currentColor" />} tone="gold" highlight />
          </div>

          <SlabStockTable title="Sarees" rows={saree} locationId={effectiveLoc} showCost={showCost} />
          <SlabStockTable title="Churidars" rows={churidar} locationId={effectiveLoc} showCost={showCost} />
          <p className="text-xs text-slate-500">
            <b>Received</b> = stock-in + transfers in{!effectiveLoc && ' (whole network: purchases only)'}. <b>Sold</b> = sales net of customer returns and cancellations. <b>In stock</b> is the live piece count.
          </p>
        </div>
      )}
    </div>
  );
}
