'use client';

import { Fragment, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Card, CardHeader, ErrorBox, EmptyState, Table, TableSkeleton, THead, Th, TBody, Tr, Td, SlabChip, Badge, Input, StatCell, StatStrip, cn } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { ExportButtons, FilterBar, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { useApi, useMeta } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate, inr, num } from '@/lib/format';
import { downloadCsv } from '@/lib/insights';

interface DeadGroup {
  location_id: number;
  location_name: string;
  vendor_id: number | null;
  vendor_name: string | null;
  price_slab_id: number;
  slab_label: string;
  is_highlight: boolean;
  qty: number;
  oldest_received_at: string;
  max_age_days: number;
  exchange_deadline?: string | null;
  exchange_days_left?: number | null;
  cost_value: number | null;
}
interface DeadRes {
  days: number;
  groups: DeadGroup[];
  total_qty: number;
}

export default function DeadStockTab() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const { settings } = useMeta();
  const [days, setDays] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [loc, setLoc] = useState<number | ''>('');
  const effectiveDays = days ?? settings?.dead_stock_days ?? null;
  const { data, error, isLoading, isValidating, mutate } = useApi<DeadRes>('/alerts/dead-stock', { days: days ?? undefined, location_id: isStore ? undefined : loc || undefined });

  const byLocation = useMemo(() => {
    const m = new Map<number, { name: string; rows: DeadGroup[]; qty: number; cost: number }>();
    (data?.groups ?? []).forEach((g) => {
      let e = m.get(g.location_id);
      if (!e) {
        e = { name: g.location_name, rows: [], qty: 0, cost: 0 };
        m.set(g.location_id, e);
      }
      e.rows.push(g);
      e.qty += Number(g.qty || 0);
      e.cost += Number(g.cost_value || 0);
    });
    m.forEach((e) => e.rows.sort((a, b) => b.max_age_days - a.max_age_days));
    return [...m.entries()].sort((a, b) => b[1].qty - a[1].qty);
  }, [data]);

  const showCost = (data?.groups ?? []).some((g) => g.cost_value !== null && g.cost_value !== undefined);
  const totalCost = (data?.groups ?? []).reduce((a, g) => a + Number(g.cost_value || 0), 0);
  const threshold = data?.days ?? effectiveDays ?? 0;
  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;
  const hlQty = (data?.groups ?? []).filter((g) => g.is_highlight).reduce((a, g) => a + Number(g.qty || 0), 0);

  const apply = () => {
    const n = parseInt(draft, 10);
    setDays(Number.isFinite(n) && n > 0 ? n : null);
  };

  const ageBadge = (age: number) => {
    if (threshold && age >= threshold * 2) return <Badge tone="red">{age} days</Badge>;
    return <Badge tone="amber">{age} days</Badge>;
  };

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `dead_stock_${threshold}d`,
      isStore
        ? ['Location', 'Slab', 'Qty', 'Oldest received', 'Max age (days)']
        : ['Location', 'Vendor', 'Slab', 'Qty', 'Oldest received', 'Max age (days)', 'Exchange deadline', 'Cost value'],
      data.groups.map((g) =>
        isStore
          ? [g.location_name, g.slab_label, g.qty, fmtDate(g.oldest_received_at), g.max_age_days]
          : [g.location_name, g.vendor_name ?? '', g.slab_label, g.qty, fmtDate(g.oldest_received_at), g.max_age_days, fmtDate(g.exchange_deadline), g.cost_value ?? ''],
      ),
    );
  };

  return (
    <div>
      <FilterBar actions={<ExportButtons onExport={exportCsv} disabled={!data?.groups.length} />}>
        <span className="text-[13px] font-medium text-slate-600">Received more than</span>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            className="w-24"
            placeholder={String(effectiveDays ?? '')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apply()}
            onBlur={apply}
          />
          <span className="text-[13px] text-slate-500">days</span>
          <div className="flex gap-1">
            {[30, 60, 90, 180].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDraft(String(d));
                  setDays(d);
                }}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-semibold transition active:scale-[0.97]',
                  threshold === d ? 'bg-brand-700 text-white shadow-brand' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
        {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" className="w-56" />}
      </FilterBar>

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-5">
          <StatStripSkeleton cells={showCost ? 4 : 3} />
          <Card padded={false}>
            <TableSkeleton rows={8} cols={6} />
          </Card>
        </div>
      ) : (
        <div className={`space-y-5 ${staleCls(stale)}`}>
          <StatStrip className="mb-0">
            <StatCell label="Dead stock pieces" value={num(data.total_qty)} sub={`Aged ${threshold}+ days from receipt`} />
            <StatCell label="Locations affected" value={num(byLocation.length)} />
            <StatCell label="₹650 pieces stuck" value={num(hlQty)} sub="Signature range in dead stock" highlight />
            {showCost && <StatCell label="Cost value blocked" value={inr(totalCost)} />}
          </StatStrip>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title={<TitleWithSpinner refreshing={refreshing}>Slow-moving stock</TitleWithSpinner>} subtitle="In-stock pieces aged from original receipt date (transfers do not reset the clock), staying visible through the vendor exchange deadline." />
            </div>
            {byLocation.length === 0 ? (
              <EmptyState title="No dead stock" description={`Every piece was received within the last ${threshold} days.`} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    {!isStore && <Th>Vendor</Th>}
                    <Th>Slab</Th>
                    <Th align="right">Qty</Th>
                    <Th>Oldest received</Th>
                    <Th>Max age</Th>
                    {!isStore && <Th>Exchange by</Th>}
                    {showCost && <Th align="right">Cost value</Th>}
                  </tr>
                </THead>
                <TBody>
                  {byLocation.map(([locId, e]) => (
                    <Fragment key={locId}>
                      <tr className="bg-[#fbfaf9]">
                        <td colSpan={isStore ? 4 : showCost ? 7 : 6} className="border-b border-slate-200 px-4 py-2.5 text-[13px]">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                            <MapPin className="h-3.5 w-3.5 text-slate-400" />
                            {e.name}
                          </span>
                          <span className="ml-2 text-slate-500">
                            {num(e.qty)} pcs{showCost ? ` · ${inr(e.cost)}` : ''}
                          </span>
                        </td>
                      </tr>
                      {e.rows.map((g) => (
                        <Tr key={`${g.location_id}-${g.vendor_id ?? 'x'}-${g.price_slab_id}`} className={cn(g.is_highlight && 'bg-gold-50/60 hover:bg-gold-50')}>
                          {!isStore && <Td className="pl-8">{g.vendor_name}</Td>}
                          <Td className={isStore ? 'pl-8' : undefined}>
                            <SlabChip label={g.slab_label} price={0} highlight={g.is_highlight} size="sm" />
                          </Td>
                          <Td align="right" className="font-semibold text-slate-900">
                            {num(g.qty)}
                          </Td>
                          <Td>{fmtDate(g.oldest_received_at)}</Td>
                          <Td>{ageBadge(g.max_age_days)}</Td>
                          {!isStore && <Td>{g.exchange_deadline ? fmtDate(g.exchange_deadline) : '—'}</Td>}
                          {showCost && <Td align="right">{inr(g.cost_value)}</Td>}
                        </Tr>
                      ))}
                    </Fragment>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
