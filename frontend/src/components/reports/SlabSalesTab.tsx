'use client';

import { useState } from 'react';
import { Card, CardHeader, ErrorBox, EmptyState, Table, TableSkeleton, THead, Th, TBody, Tr, Td, SlabChip, StatCell, StatStrip, Tabs, cn } from '@/components/ui';
import DateRange from '@/components/DateRange';
import LocationSelect from '@/components/LocationSelect';
import { SlabSalesChart } from '@/components/insights/charts';
import { ChartSkeleton, ExportButtons, FilterBar, Progress, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { inr, num, monthStartIST, todayIST } from '@/lib/format';
import { downloadCsv, sortSlabRows } from '@/lib/insights';

interface SlabSalesRes {
  rows: { price_slab_id: number; slab_label: string; category_code: 'S' | 'C'; price: number; is_highlight: boolean; sold_qty: number; sold_amount: number; in_stock: number }[];
  totals: { sold_qty: number; sold_amount: number };
}

export default function SlabSalesTab() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const [from, setFrom] = useState(monthStartIST());
  const [to, setTo] = useState(todayIST());
  const [loc, setLoc] = useState<number | ''>('');
  const [metric, setMetric] = useState<'sold_amount' | 'sold_qty'>('sold_amount');
  const { data, error, isLoading, isValidating, mutate } = useApi<SlabSalesRes>('/reports/slab-sales', { from, to, location_id: isStore ? undefined : loc || undefined });

  const rows = data ? sortSlabRows(data.rows) : [];
  const totalAmt = Number(data?.totals.sold_amount || 0);
  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;
  const hlRows = rows.filter((r) => r.is_highlight);
  const hlAmt = hlRows.reduce((a, r) => a + Number(r.sold_amount || 0), 0);
  const hlQty = hlRows.reduce((a, r) => a + Number(r.sold_qty || 0), 0);
  const top = rows.reduce<(typeof rows)[number] | null>((best, r) => (!best || Number(r.sold_amount) > Number(best.sold_amount) ? r : best), null);

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `slab_sales_${from}_${to}`,
      ['Slab', 'Category', 'Price', 'Pieces sold', 'Sold amount', 'Share %', 'In stock'],
      [
        ...rows.map((r) => [r.slab_label, r.category_code === 'S' ? 'Saree' : 'Churidar', r.price, r.sold_qty, r.sold_amount, totalAmt ? ((r.sold_amount / totalAmt) * 100).toFixed(1) : '0', r.in_stock]),
        ['TOTAL', '', '', data.totals.sold_qty, data.totals.sold_amount, '100', ''],
      ],
    );
  };

  return (
    <div>
      <FilterBar actions={<ExportButtons onExport={exportCsv} disabled={!rows.length} />}>
        <DateRange
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
          }}
        />
        {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" className="w-56" />}
      </FilterBar>

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-5">
          <StatStripSkeleton cells={4} />
          <div className="grid gap-5 xl:grid-cols-5">
            <Card className="xl:col-span-2">
              <ChartSkeleton height={320} />
            </Card>
            <Card padded={false} className="xl:col-span-3">
              <TableSkeleton rows={8} cols={5} />
            </Card>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <Card className={staleCls(stale)}>
          <EmptyState title="No slab sales" description="No sales recorded in the selected range." />
        </Card>
      ) : (
        <div className={`space-y-5 ${staleCls(stale)}`}>
          <StatStrip className="mb-0">
            <StatCell label="Sold amount" value={inr(data.totals.sold_amount)} sub={`${num(data.totals.sold_qty)} pieces`} />
            <StatCell label="Avg. price / piece" value={data.totals.sold_qty ? inr(Number(data.totals.sold_amount) / Number(data.totals.sold_qty)) : '—'} />
            <StatCell label="Top slab" value={top ? top.slab_label : '—'} sub={top ? `${inr(top.sold_amount)} · ${num(top.sold_qty)} pcs` : undefined} />
            <StatCell label="₹650 Signature range" value={inr(hlAmt)} sub={`${num(hlQty)} pcs · ${totalAmt ? ((hlAmt / totalAmt) * 100).toFixed(1) : '0'}% of sales`} highlight />
          </StatStrip>
          <div className="grid gap-5 xl:grid-cols-5">
            <Card className="xl:col-span-2">
              <CardHeader
                title={<TitleWithSpinner refreshing={refreshing}>Sales by price slab</TitleWithSpinner>}
                subtitle={<span>★ ₹650 Signature Range shown in gold</span>}
                actions={
                  <Tabs
                    value={metric}
                    onChange={setMetric}
                    tabs={[
                      { value: 'sold_amount', label: '₹ Amount' },
                      { value: 'sold_qty', label: 'Pieces' },
                    ]}
                  />
                }
              />
              <SlabSalesChart rows={rows} metric={metric} />
            </Card>
            <Card padded={false} className="xl:col-span-3">
              <div className="px-5 pt-5">
                <CardHeader title="Slab-wise detail" subtitle={`${num(data.totals.sold_qty)} pieces · ${inr(data.totals.sold_amount)}`} />
              </div>
              <Table>
                <THead>
                  <tr>
                    <Th>Slab</Th>
                    <Th align="right">Pieces sold</Th>
                    <Th align="right">Sold amount</Th>
                    <Th align="right">Share</Th>
                    <Th align="right">In stock</Th>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <Tr key={r.price_slab_id} className={cn(r.is_highlight && 'bg-gold-50/70 hover:bg-gold-50')}>
                      <Td>
                        <SlabChip label={r.slab_label} price={r.price} highlight={r.is_highlight} />
                      </Td>
                      <Td align="right">{num(r.sold_qty)}</Td>
                      <Td align="right" className="font-semibold text-slate-900">
                        {inr(r.sold_amount)}
                      </Td>
                      <Td align="right" className="text-slate-500">
                        <span className="inline-flex items-center justify-end gap-2.5">
                          <Progress value={totalAmt ? r.sold_amount / totalAmt : 0} tone={r.is_highlight ? 'gold' : 'brand'} className="hidden w-16 sm:block" />
                          <span className="w-11 text-right">{totalAmt ? `${((r.sold_amount / totalAmt) * 100).toFixed(1)}%` : '—'}</span>
                        </span>
                      </Td>
                      <Td align="right" className={cn(r.in_stock === 0 && 'text-red-600')}>
                        {num(r.in_stock)}
                      </Td>
                    </Tr>
                  ))}
                  <tr className="bg-[#f8f7f5]">
                    <Td className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">Total</Td>
                    <Td align="right" className="font-semibold">{num(data.totals.sold_qty)}</Td>
                    <Td align="right" className="font-bold text-slate-900">{inr(data.totals.sold_amount)}</Td>
                    <Td align="right" className="font-semibold">100%</Td>
                    <Td />
                  </tr>
                </TBody>
              </Table>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
