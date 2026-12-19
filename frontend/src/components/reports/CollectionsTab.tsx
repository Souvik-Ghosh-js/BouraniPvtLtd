'use client';

import { useState } from 'react';
import { Card, CardHeader, ErrorBox, EmptyState, Table, TableSkeleton, THead, Th, TBody, Tr, Td, StatCell, StatStrip } from '@/components/ui';
import DateRange from '@/components/DateRange';
import LocationSelect from '@/components/LocationSelect';
import { DailyCollectionsChart } from '@/components/insights/charts';
import { ChartSkeleton, ExportButtons, FilterBar, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { inr, num, monthStartIST, todayIST, PAYMENT_LABEL } from '@/lib/format';
import { downloadCsv, type ModeAmounts } from '@/lib/insights';
import { PAYMENT_MODES } from '@/components/insights/palette';

type Row = { location_id: number; location_name: string; bills: number; qty: number; discount: number; net: number } & ModeAmounts;
interface CollectionsRes {
  rows: Row[];
  daily: ({ date: string; net: number } & ModeAmounts)[];
  totals: { bills: number; qty: number; discount: number; net: number } & ModeAmounts;
}

export default function CollectionsTab() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const [from, setFrom] = useState(monthStartIST());
  const [to, setTo] = useState(todayIST());
  const [loc, setLoc] = useState<number | ''>('');
  const { data, error, isLoading, isValidating, mutate } = useApi<CollectionsRes>('/reports/collections', { from, to, location_id: isStore ? undefined : loc || undefined });

  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;

  const exportCsv = () => {
    if (!data) return;
    const rows = data.rows.map((r) => [r.location_name, r.bills, r.qty, r.CASH, r.UPI, r.CARD, r.CREDIT_NOTE, r.discount, r.net]);
    const t = data.totals;
    rows.push(['TOTAL', t.bills, t.qty, t.CASH, t.UPI, t.CARD, t.CREDIT_NOTE, t.discount, t.net]);
    downloadCsv(`collections_${from}_${to}`, ['Location', 'Bills', 'Pieces', 'Cash', 'UPI', 'Card', 'Credit Note', 'Discount', 'Net'], rows);
  };

  return (
    <div>
      <FilterBar actions={<ExportButtons onExport={exportCsv} disabled={!data?.rows.length} />}>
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
          <Card>
            <CardHeader title="Daily collections by payment mode" subtitle="Stacked by mode; hover a day for the breakdown" />
            <ChartSkeleton height={290} />
          </Card>
          <Card padded={false}>
            <TableSkeleton rows={6} cols={9} />
          </Card>
        </div>
      ) : (
        <div className={`space-y-5 ${staleCls(stale)}`}>
          <StatStrip className="mb-0">
            <StatCell label="Net collection" value={inr(data.totals.net)} sub={`${num(data.totals.bills)} bills`} />
            <StatCell label="Pieces sold" value={num(data.totals.qty)} />
            <StatCell label="Cash in hand" value={inr(data.totals.CASH)} sub={`UPI ${inr(data.totals.UPI)} · Card ${inr(data.totals.CARD)}`} />
            <StatCell label="Discounts given" value={inr(data.totals.discount)} sub={`Credit notes redeemed ${inr(data.totals.CREDIT_NOTE)}`} />
          </StatStrip>

          <Card>
            <CardHeader title={<TitleWithSpinner refreshing={refreshing}>Daily collections by payment mode</TitleWithSpinner>} subtitle="Stacked by mode; hover a day for the breakdown" />
            {data.daily.length ? <DailyCollectionsChart daily={data.daily} /> : <EmptyState title="No sales in this period" />}
          </Card>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Collections by location" subtitle={`${data.rows.length} location${data.rows.length === 1 ? '' : 's'}`} />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState title="No collections" description="No completed bills in the selected range." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>Location</Th>
                    <Th align="right">Bills</Th>
                    <Th align="right">Pieces</Th>
                    {PAYMENT_MODES.map((m) => (
                      <Th key={m} align="right">
                        {PAYMENT_LABEL[m]}
                      </Th>
                    ))}
                    <Th align="right">Discount</Th>
                    <Th align="right">Net</Th>
                  </tr>
                </THead>
                <TBody>
                  {data.rows.map((r) => (
                    <Tr key={r.location_id}>
                      <Td className="font-semibold text-slate-900">{r.location_name}</Td>
                      <Td align="right">{num(r.bills)}</Td>
                      <Td align="right">{num(r.qty)}</Td>
                      {PAYMENT_MODES.map((m) => (
                        <Td key={m} align="right">
                          {inr(r[m])}
                        </Td>
                      ))}
                      <Td align="right" className="text-slate-500">
                        {inr(r.discount)}
                      </Td>
                      <Td align="right" className="font-semibold text-slate-900">
                        {inr(r.net)}
                      </Td>
                    </Tr>
                  ))}
                  <tr className="bg-[#f8f7f5]">
                    <Td className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">Total</Td>
                    <Td align="right" className="font-semibold">{num(data.totals.bills)}</Td>
                    <Td align="right" className="font-semibold">{num(data.totals.qty)}</Td>
                    {PAYMENT_MODES.map((m) => (
                      <Td key={m} align="right" className="font-semibold">
                        {inr(data.totals[m])}
                      </Td>
                    ))}
                    <Td align="right" className="font-semibold">{inr(data.totals.discount)}</Td>
                    <Td align="right" className="font-bold text-slate-900">{inr(data.totals.net)}</Td>
                  </tr>
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
