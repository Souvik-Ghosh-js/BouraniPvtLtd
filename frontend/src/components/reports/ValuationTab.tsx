'use client';

import { useMemo, useState } from 'react';
import { Card, CardHeader, ErrorBox, EmptyState, Skeleton, Table, TableSkeleton, THead, Th, TBody, Tr, Td, SlabChip, Tabs, StatCell, StatStrip, Badge, cn } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { ExportButtons, FilterBar, Progress, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { inr, inrCompact, num, LOCATION_TYPE_LABEL } from '@/lib/format';
import { downloadCsv, sortSlabRows } from '@/lib/insights';
import type { LocationType } from '@/lib/types';
import { Warehouse, Store } from 'lucide-react';

interface ValRow {
  location_id: number;
  location_name: string;
  location_type: LocationType;
  price_slab_id: number;
  slab_label: string;
  category_code: 'S' | 'C';
  price: number;
  is_highlight: boolean;
  qty: number;
  cost_value: number;
  mrp_value: number;
}
interface ValuationRes {
  rows: ValRow[];
  by_location: { location_id: number; location_name: string; location_type: LocationType; qty: number; cost_value: number; mrp_value: number }[];
  totals: { qty: number; cost_value: number; mrp_value: number };
}

type Metric = 'qty' | 'cost_value' | 'mrp_value';
const TYPE_RANK: Record<string, number> = { WAREHOUSE: 0, COMPANY_STORE: 1, FRANCHISE: 2, WHOLESALE: 3 };
const typeTone = (t: string) => (t === 'WAREHOUSE' ? 'brand' : t === 'FRANCHISE' ? 'blue' : t === 'COMPANY_STORE' ? 'green' : 'purple') as 'brand' | 'blue' | 'green' | 'purple';

export default function ValuationTab() {
  const [loc, setLoc] = useState<number | ''>('');
  const [metric, setMetric] = useState<Metric>('qty');
  const { data, error, isLoading, isValidating, mutate } = useApi<ValuationRes>('/reports/valuation', { location_id: loc || undefined });

  const byLocation = useMemo(
    () => [...(data?.by_location ?? [])].sort((a, b) => (TYPE_RANK[a.location_type] ?? 9) - (TYPE_RANK[b.location_type] ?? 9) || a.location_name.localeCompare(b.location_name)),
    [data],
  );

  const pivot = useMemo(() => {
    const slabs = new Map<number, { price_slab_id: number; slab_label: string; category_code: 'S' | 'C'; price: number; is_highlight: boolean; cells: Record<number, ValRow>; qty: number; cost_value: number; mrp_value: number }>();
    (data?.rows ?? []).forEach((r) => {
      let s = slabs.get(r.price_slab_id);
      if (!s) {
        s = { price_slab_id: r.price_slab_id, slab_label: r.slab_label, category_code: r.category_code, price: r.price, is_highlight: r.is_highlight, cells: {}, qty: 0, cost_value: 0, mrp_value: 0 };
        slabs.set(r.price_slab_id, s);
      }
      s.cells[r.location_id] = r;
      s.qty += Number(r.qty || 0);
      s.cost_value += Number(r.cost_value || 0);
      s.mrp_value += Number(r.mrp_value || 0);
    });
    return sortSlabRows([...slabs.values()]);
  }, [data]);

  const fmt = (v: number | undefined) => (v === undefined || v === null ? '—' : metric === 'qty' ? num(v) : inr(v));

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `stock_valuation${loc ? `_${loc}` : ''}`,
      ['Location', 'Type', 'Slab', 'Price', 'Qty', 'Cost value', 'MRP value'],
      [
        ...data.rows.map((r) => [r.location_name, LOCATION_TYPE_LABEL[r.location_type] ?? r.location_type, r.slab_label, r.price, r.qty, r.cost_value, r.mrp_value]),
        ['TOTAL', '', '', '', data.totals.qty, data.totals.cost_value, data.totals.mrp_value],
      ],
    );
  };

  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;
  const margin = data && data.totals.mrp_value ? ((data.totals.mrp_value - data.totals.cost_value) / data.totals.mrp_value) * 100 : null;

  return (
    <div>
      <FilterBar actions={<ExportButtons onExport={exportCsv} disabled={!data?.rows.length} />}>
        <LocationSelect value={loc} onChange={setLoc} allLabel="Whole network" className="w-64" />
      </FilterBar>

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-5">
          <StatStripSkeleton cells={4} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-1.5 w-full rounded-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ))}
          </div>
          <Card padded={false}>
            <TableSkeleton rows={6} cols={6} />
          </Card>
        </div>
      ) : (
        <div className={`space-y-5 ${staleCls(stale)}`}>
          <StatStrip className="mb-0">
            <StatCell label="Pieces in stock" value={num(data.totals.qty)} sub={`${byLocation.length} location${byLocation.length === 1 ? '' : 's'}`} />
            <StatCell label="Stock at cost" value={inr(data.totals.cost_value)} sub="Purchase cost of unsold pieces" />
            <StatCell label="Stock at MRP" value={inr(data.totals.mrp_value)} sub="Retail value on hand" />
            <StatCell label="Potential margin" value={margin !== null ? `${margin.toFixed(1)}%` : '—'} sub={margin !== null ? `${inr(data.totals.mrp_value - data.totals.cost_value)} gross` : undefined} />
          </StatStrip>

          {byLocation.length === 0 ? (
            <Card>
              <EmptyState title="No stock" description="There is no stock at the selected location." />
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {byLocation.map((l) => (
                  <div key={l.location_id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-bold text-slate-900">{l.location_name}</p>
                        <Badge tone={typeTone(l.location_type)} className="mt-1">
                          {l.location_type === 'WAREHOUSE' ? <Warehouse className="h-3 w-3" /> : <Store className="h-3 w-3" />}
                          {LOCATION_TYPE_LABEL[l.location_type] ?? l.location_type}
                        </Badge>
                      </div>
                      <div className="text-right">
                        <p className="text-xl font-bold tracking-[-0.015em] tabular-nums text-slate-900">{num(l.qty)}</p>
                        <p className="text-xs text-slate-500">pieces</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                        <span>Share of MRP</span>
                        <span className="font-semibold tabular-nums text-slate-700">{data.totals.mrp_value ? `${((l.mrp_value / data.totals.mrp_value) * 100).toFixed(1)}%` : '—'}</span>
                      </div>
                      <Progress value={data.totals.mrp_value ? l.mrp_value / data.totals.mrp_value : 0} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-[13px]">
                      <div>
                        <p className="text-xs text-slate-500">Cost</p>
                        <p className="font-medium tabular-nums text-slate-900">{inrCompact(l.cost_value)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">MRP</p>
                        <p className="font-medium tabular-nums text-slate-900">{inrCompact(l.mrp_value)}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <Card padded={false}>
                <div className="px-5 pt-5">
                  <CardHeader title={<TitleWithSpinner refreshing={refreshing}>Valuation by location</TitleWithSpinner>} />
                </div>
                <Table>
                  <THead>
                    <tr>
                      <Th>Location</Th>
                      <Th>Type</Th>
                      <Th align="right">Qty</Th>
                      <Th align="right">Cost value</Th>
                      <Th align="right">MRP value</Th>
                      <Th align="right">Share of MRP</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {byLocation.map((l) => (
                      <Tr key={l.location_id}>
                        <Td className="font-semibold text-slate-900">{l.location_name}</Td>
                        <Td>
                          <Badge tone={typeTone(l.location_type)}>{LOCATION_TYPE_LABEL[l.location_type] ?? l.location_type}</Badge>
                        </Td>
                        <Td align="right">{num(l.qty)}</Td>
                        <Td align="right">{inr(l.cost_value)}</Td>
                        <Td align="right" className="font-semibold text-slate-900">
                          {inr(l.mrp_value)}
                        </Td>
                        <Td align="right" className="text-slate-500">
                          {data.totals.mrp_value ? `${((l.mrp_value / data.totals.mrp_value) * 100).toFixed(1)}%` : '—'}
                        </Td>
                      </Tr>
                    ))}
                    <tr className="bg-[#f8f7f5]">
                      <Td className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">Total</Td>
                      <Td />
                      <Td align="right" className="font-semibold">{num(data.totals.qty)}</Td>
                      <Td align="right" className="font-semibold">{inr(data.totals.cost_value)}</Td>
                      <Td align="right" className="font-bold text-slate-900">{inr(data.totals.mrp_value)}</Td>
                      <Td />
                    </tr>
                  </TBody>
                </Table>
              </Card>

              <Card padded={false}>
                <div className="px-5 pt-5">
                  <CardHeader
                    title="Slab × location detail"
                    subtitle="★ ₹650 Signature Range listed first"
                    actions={
                      <Tabs
                        value={metric}
                        onChange={setMetric}
                        tabs={[
                          { value: 'qty', label: 'Qty' },
                          { value: 'cost_value', label: 'Cost' },
                          { value: 'mrp_value', label: 'MRP' },
                        ]}
                      />
                    }
                  />
                </div>
                <Table>
                  <THead>
                    <tr>
                      <Th>Slab</Th>
                      {byLocation.map((l) => (
                        <Th key={l.location_id} align="right">
                          {l.location_name}
                        </Th>
                      ))}
                      <Th align="right">Total</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {pivot.map((s) => (
                      <Tr key={s.price_slab_id} className={cn(s.is_highlight && 'bg-gold-50/70 hover:bg-gold-50')}>
                        <Td>
                          <SlabChip label={s.slab_label} price={s.price} highlight={s.is_highlight} size="sm" />
                        </Td>
                        {byLocation.map((l) => {
                          const v = s.cells[l.location_id]?.[metric];
                          return (
                            <Td key={l.location_id} align="right" className={cn(!v && 'text-slate-300')}>
                              {v ? fmt(v) : '—'}
                            </Td>
                          );
                        })}
                        <Td align="right" className="font-semibold text-slate-900">
                          {fmt(s[metric])}
                        </Td>
                      </Tr>
                    ))}
                    <tr className="bg-[#f8f7f5]">
                      <Td className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">Total</Td>
                      {byLocation.map((l) => (
                        <Td key={l.location_id} align="right" className="font-semibold">
                          {fmt(l[metric])}
                        </Td>
                      ))}
                      <Td align="right" className="font-bold text-slate-900">
                        {fmt(data.totals[metric])}
                      </Td>
                    </tr>
                  </TBody>
                </Table>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
