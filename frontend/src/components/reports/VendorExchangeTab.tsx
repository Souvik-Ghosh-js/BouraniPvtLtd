'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Phone, Undo2 } from 'lucide-react';
import { Card, CardHeader, ErrorBox, EmptyState, Table, TableSkeleton, THead, Th, TBody, Tr, Td, Input, Button, StatCell, StatStrip, cn } from '@/components/ui';
import { DaysLeftBadge, ExportButtons, FilterBar, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { startProgress } from '@/components/TopProgress';
import { useApi, useMeta } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate, inr, num } from '@/lib/format';
import { downloadCsv } from '@/lib/insights';

interface ExGroup {
  vendor_id: number | null;
  vendor_name: string | null;
  vendor_phone?: string | null;
  purchase_id: number | null;
  purchase_no: string | null;
  received_at: string;
  exchange_deadline: string;
  days_left: number;
  qty_unsold: number;
  cost_value: number | null;
  by_location: { location_name: string; qty: number }[];
}
interface ExRes {
  within: number;
  groups: ExGroup[];
}

export default function VendorExchangeTab() {
  const { user } = useAuth();
  const router = useRouter();
  const isHO = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';
  const { settings } = useMeta();
  const [within, setWithin] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const { data, error, isLoading, isValidating, mutate } = useApi<ExRes>('/alerts/vendor-exchange', { within: within ?? undefined });

  const effective = data?.within ?? within ?? settings?.exchange_alert_days ?? 0;
  const groups = [...(data?.groups ?? [])].sort((a, b) => a.days_left - b.days_left);
  const overdue = groups.filter((g) => g.days_left < 0);
  const upcoming = groups.filter((g) => g.days_left >= 0);
  const showCost = groups.some((g) => g.cost_value !== null && g.cost_value !== undefined);
  const upcomingQty = upcoming.reduce((a, g) => a + Number(g.qty_unsold || 0), 0);
  const upcomingCost = upcoming.reduce((a, g) => a + Number(g.cost_value || 0), 0);
  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;
  const dueWeek = upcoming.filter((g) => g.days_left <= 7);
  const startExchange = (vendorId: number) => {
    startProgress();
    router.push(`/vendor-returns/new?vendor_id=${vendorId}`);
  };

  const apply = () => {
    const n = parseInt(draft, 10);
    setWithin(Number.isFinite(n) && n >= 0 ? n : null);
  };

  const exportCsv = () => {
    downloadCsv(
      `vendor_exchange_deadlines_${effective}d`,
      ['Vendor', 'Phone', 'Purchase no', 'Received', 'Deadline', 'Days left', 'Unsold qty', 'Cost value', 'By location'],
      groups.map((g) => [
        g.vendor_name,
        g.vendor_phone ?? '',
        g.purchase_no,
        fmtDate(g.received_at),
        fmtDate(g.exchange_deadline),
        g.days_left,
        g.qty_unsold,
        g.cost_value ?? '',
        g.by_location.map((b) => `${b.location_name}: ${b.qty}`).join('; '),
      ]),
    );
  };

  return (
    <div>
      <FilterBar actions={<ExportButtons onExport={exportCsv} disabled={!groups.length} />}>
        <span className="text-[13px] font-medium text-slate-600">Deadline within</span>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={0}
            className="w-24"
            placeholder={String(effective || '')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apply()}
            onBlur={apply}
          />
          <span className="text-[13px] text-slate-500">days</span>
          <div className="flex gap-1">
            {[7, 15, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDraft(String(d));
                  setWithin(d);
                }}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-semibold transition active:scale-[0.97]',
                  effective === d ? 'bg-brand-700 text-white shadow-brand' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </FilterBar>

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-5">
          <StatStripSkeleton cells={3} />
          <Card padded={false}>
            <TableSkeleton rows={8} cols={8} />
          </Card>
        </div>
      ) : (
        <div className={`space-y-5 ${staleCls(stale)}`}>
          <StatStrip className="mb-0">
            <StatCell label="Unsold pieces nearing deadline" value={num(upcomingQty)} sub={`${upcoming.length} purchase lots within ${effective} days`} />
            <StatCell label="Due within 7 days" value={num(dueWeek.length)} sub="lots — act first" />
            <StatCell label="Deadline passed (last 30 days)" value={num(overdue.length)} sub="lots no longer exchangeable" />
            {showCost && <StatCell label="Cost value at risk" value={inr(upcomingCost)} />}
          </StatStrip>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title={<TitleWithSpinner refreshing={refreshing}>Vendor exchange deadlines</TitleWithSpinner>} subtitle="Unsold pieces still inside (or just past) the vendor's exchange window. Return or exchange them before the deadline." />
            </div>
            {groups.length === 0 ? (
              <EmptyState title="No deadlines coming up" description={`No unsold lots have an exchange deadline in the next ${effective} days.`} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>{isHO ? 'Vendor' : 'Batch'}</Th>
                    {isHO && <Th>Purchase</Th>}
                    <Th>Received</Th>
                    <Th>Deadline</Th>
                    <Th>Days left</Th>
                    <Th align="right">Unsold</Th>
                    {showCost && <Th align="right">Cost value</Th>}
                    <Th>Where</Th>
                    {isHO && <Th align="right" className="no-print"></Th>}
                  </tr>
                </THead>
                <TBody>
                  {groups.map((g, idx) => (
                    <Tr key={g.purchase_id ?? `lot-${idx}`} className={cn(g.days_left < 0 && 'bg-red-50/50')}>
                      <Td>
                        <div className="font-semibold text-slate-900">{isHO ? g.vendor_name : `Stock lot #${idx + 1}`}</div>
                        {isHO && g.vendor_phone && (
                          <a href={`tel:${g.vendor_phone}`} className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline">
                            <Phone className="h-3 w-3" /> {g.vendor_phone}
                          </a>
                        )}
                      </Td>
                      {isHO && (
                        <Td>
                          <Link href={`/purchases/${g.purchase_id}`} className="font-medium text-brand-700 hover:underline">
                            {g.purchase_no}
                          </Link>
                        </Td>
                      )}
                      <Td>{fmtDate(g.received_at)}</Td>
                      <Td>{fmtDate(g.exchange_deadline)}</Td>
                      <Td>
                        <DaysLeftBadge days={g.days_left} amberWithin={7} />
                      </Td>
                      <Td align="right" className="font-semibold text-slate-900">
                        {num(g.qty_unsold)}
                      </Td>
                      {showCost && <Td align="right">{inr(g.cost_value)}</Td>}
                      <Td className="whitespace-normal">
                        <div className="flex max-w-xs flex-wrap gap-1">
                          {g.by_location.map((b) => (
                            <span key={b.location_name} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                              {b.location_name} <span className="font-semibold">{num(b.qty)}</span>
                            </span>
                          ))}
                        </div>
                      </Td>
                      {isHO && (
                        <Td align="right" className="no-print">
                          {g.days_left >= 0 && g.vendor_id !== null && (
                            <Button size="sm" variant="outline" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={() => startExchange(g.vendor_id!)}>
                              Start exchange
                            </Button>
                          )}
                        </Td>
                      )}
                    </Tr>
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
