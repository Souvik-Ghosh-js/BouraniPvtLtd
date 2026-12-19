'use client';

import { Fragment, useMemo, useState } from 'react';
import { Hourglass, PackageX, IndianRupee } from 'lucide-react';
import { Card, CardHeader, ErrorBox, LoadingBlock, EmptyState, Table, THead, Th, TBody, Tr, Td, SlabChip, Badge, Input, Button, StatCard, cn } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { ExportButtons } from '@/components/insights/common';
import { useApi, useMeta } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate, inr, num } from '@/lib/format';
import { downloadCsv } from '@/lib/insights';

interface DeadGroup {
  location_id: number;
  location_name: string;
  vendor_id: number;
  vendor_name: string;
  price_slab_id: number;
  slab_label: string;
  is_highlight: boolean;
  qty: number;
  oldest_received_at: string;
  max_age_days: number;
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
  const { data, error, isLoading, mutate } = useApi<DeadRes>('/alerts/dead-stock', { days: days ?? undefined, location_id: isStore ? undefined : loc || undefined });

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
      ['Location', 'Vendor', 'Slab', 'Qty', 'Oldest received', 'Max age (days)', 'Cost value'],
      data.groups.map((g) => [g.location_name, g.vendor_name, g.slab_label, g.qty, fmtDate(g.oldest_received_at), g.max_age_days, g.cost_value ?? '']),
    );
  };

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Not moved for at least</label>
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
                <span className="text-sm text-slate-500">days</span>
                {[30, 60, 90, 180].map((d) => (
                  <Button
                    key={d}
                    size="sm"
                    variant={threshold === d ? 'secondary' : 'ghost'}
                    onClick={() => {
                      setDraft(String(d));
                      setDays(d);
                    }}
                  >
                    {d}d
                  </Button>
                ))}
              </div>
            </div>
            {!isStore && (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Location</label>
                <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" className="w-56" />
              </div>
            )}
          </div>
          <ExportButtons onExport={exportCsv} disabled={!data?.groups.length} />
        </div>
      </Card>

      {error ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Dead stock pieces" value={num(data.total_qty)} sub={`Unmoved for ${threshold}+ days`} icon={<PackageX className="h-5 w-5" />} />
            <StatCard label="Locations affected" value={num(byLocation.length)} icon={<Hourglass className="h-5 w-5" />} tone="gold" />
            {showCost && <StatCard label="Cost value blocked" value={inr(totalCost)} icon={<IndianRupee className="h-5 w-5" />} tone="slate" />}
          </div>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Slow-moving stock" subtitle="In-stock pieces whose last movement is older than the threshold. Consider transferring to a faster branch or returning to the vendor." />
            </div>
            {byLocation.length === 0 ? (
              <EmptyState title="No dead stock" description={`Every piece has moved within the last ${threshold} days.`} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>Vendor</Th>
                    <Th>Slab</Th>
                    <Th align="right">Qty</Th>
                    <Th>Oldest received</Th>
                    <Th>Max age</Th>
                    {showCost && <Th align="right">Cost value</Th>}
                  </tr>
                </THead>
                <TBody>
                  {byLocation.map(([locId, e]) => (
                    <Fragment key={locId}>
                      <tr className="bg-slate-50">
                        <td colSpan={showCost ? 6 : 5} className="px-4 py-2 text-sm">
                          <span className="font-semibold text-slate-900">{e.name}</span>
                          <span className="ml-2 text-slate-500">
                            {num(e.qty)} pcs{showCost ? ` · ${inr(e.cost)}` : ''}
                          </span>
                        </td>
                      </tr>
                      {e.rows.map((g) => (
                        <Tr key={`${g.location_id}-${g.vendor_id}-${g.price_slab_id}`} className={cn(g.is_highlight && 'bg-gold-50/60')}>
                          <Td className="pl-8">{g.vendor_name}</Td>
                          <Td>
                            <SlabChip label={g.slab_label} price={0} highlight={g.is_highlight} size="sm" />
                          </Td>
                          <Td align="right" className="font-semibold text-slate-900">
                            {num(g.qty)}
                          </Td>
                          <Td>{fmtDate(g.oldest_received_at)}</Td>
                          <Td>{ageBadge(g.max_age_days)}</Td>
                          {showCost && <Td align="right">{inr(g.cost_value)}</Td>}
                        </Tr>
                      ))}
                    </Fragment>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
