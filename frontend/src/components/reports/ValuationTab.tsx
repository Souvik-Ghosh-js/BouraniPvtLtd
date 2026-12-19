'use client';

import { useMemo, useState } from 'react';
import { Card, CardHeader, ErrorBox, LoadingBlock, EmptyState, Table, THead, Th, TBody, Tr, Td, SlabChip, Tabs, StatCard, Badge, cn } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { ExportButtons } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { inr, inrCompact, num, LOCATION_TYPE_LABEL } from '@/lib/format';
import { downloadCsv, sortSlabRows } from '@/lib/insights';
import type { LocationType } from '@/lib/types';
import { Boxes, IndianRupee, Tag, Warehouse, Store } from 'lucide-react';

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
  const { data, error, isLoading, mutate } = useApi<ValuationRes>('/reports/valuation', { location_id: loc || undefined });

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

  const margin = data && data.totals.mrp_value ? ((data.totals.mrp_value - data.totals.cost_value) / data.totals.mrp_value) * 100 : null;

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LocationSelect value={loc} onChange={setLoc} allLabel="Whole network" className="w-64" />
          <ExportButtons onExport={exportCsv} disabled={!data?.rows.length} />
        </div>
      </Card>

      {error ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Pieces in stock" value={num(data.totals.qty)} icon={<Boxes className="h-5 w-5" />} />
            <StatCard label="Stock at cost" value={inr(data.totals.cost_value)} sub="Purchase cost of unsold pieces" icon={<IndianRupee className="h-5 w-5" />} tone="slate" />
            <StatCard label="Stock at MRP" value={inr(data.totals.mrp_value)} sub={margin !== null ? `Potential gross margin ${margin.toFixed(1)}%` : undefined} icon={<Tag className="h-5 w-5" />} tone="green" />
          </div>

          {byLocation.length === 0 ? (
            <Card>
              <EmptyState title="No stock" description="There is no stock at the selected location." />
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {byLocation.map((l) => (
                  <Card key={l.location_id} className="!p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{l.location_name}</p>
                        <Badge tone={typeTone(l.location_type)} className="mt-1">
                          {l.location_type === 'WAREHOUSE' ? <Warehouse className="h-3 w-3" /> : <Store className="h-3 w-3" />}
                          {LOCATION_TYPE_LABEL[l.location_type] ?? l.location_type}
                        </Badge>
                      </div>
                      <div className="text-right">
                        <p className="text-xl font-semibold tabular-nums text-slate-900">{num(l.qty)}</p>
                        <p className="text-xs text-slate-500">pieces</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-sm">
                      <div>
                        <p className="text-xs text-slate-500">Cost</p>
                        <p className="font-medium tabular-nums text-slate-900">{inrCompact(l.cost_value)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">MRP</p>
                        <p className="font-medium tabular-nums text-slate-900">{inrCompact(l.mrp_value)}</p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              <Card padded={false}>
                <div className="px-5 pt-5">
                  <CardHeader title="Valuation by location" />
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
                        <Td className="font-medium text-slate-900">{l.location_name}</Td>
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
                    <tr className="bg-slate-50">
                      <Td className="font-semibold text-slate-900">Total</Td>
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
                      <Tr key={s.price_slab_id} className={cn(s.is_highlight && 'bg-gold-50/80')}>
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
                    <tr className="bg-slate-50">
                      <Td className="font-semibold text-slate-900">Total</Td>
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
        </>
      )}
    </div>
  );
}
