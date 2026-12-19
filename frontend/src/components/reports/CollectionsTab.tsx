'use client';

import { useState } from 'react';
import { Card, CardHeader, ErrorBox, LoadingBlock, EmptyState, Table, THead, Th, TBody, Tr, Td, StatCard } from '@/components/ui';
import DateRange from '@/components/DateRange';
import LocationSelect from '@/components/LocationSelect';
import { DailyCollectionsChart } from '@/components/insights/charts';
import { ExportButtons } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { inr, num, monthStartIST, todayIST, PAYMENT_LABEL } from '@/lib/format';
import { downloadCsv, type ModeAmounts } from '@/lib/insights';
import { PAYMENT_MODES } from '@/components/insights/palette';
import { Banknote, Receipt, Percent, Wallet } from 'lucide-react';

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
  const { data, error, isLoading, mutate } = useApi<CollectionsRes>('/reports/collections', { from, to, location_id: isStore ? undefined : loc || undefined });

  const exportCsv = () => {
    if (!data) return;
    const rows = data.rows.map((r) => [r.location_name, r.bills, r.qty, r.CASH, r.UPI, r.CARD, r.CREDIT_NOTE, r.discount, r.net]);
    const t = data.totals;
    rows.push(['TOTAL', t.bills, t.qty, t.CASH, t.UPI, t.CARD, t.CREDIT_NOTE, t.discount, t.net]);
    downloadCsv(`collections_${from}_${to}`, ['Location', 'Bills', 'Pieces', 'Cash', 'UPI', 'Card', 'Credit Note', 'Discount', 'Net'], rows);
  };

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <DateRange
              from={from}
              to={to}
              onChange={(f, t) => {
                setFrom(f);
                setTo(t);
              }}
            />
            {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" className="w-56" />}
          </div>
          <ExportButtons onExport={exportCsv} disabled={!data?.rows.length} />
        </div>
      </Card>

      {error ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Net collection" value={inr(data.totals.net)} sub={`${num(data.totals.bills)} bills`} icon={<Wallet className="h-5 w-5" />} />
            <StatCard label="Pieces sold" value={num(data.totals.qty)} icon={<Receipt className="h-5 w-5" />} tone="blue" />
            <StatCard label="Cash in hand" value={inr(data.totals.CASH)} sub={`UPI ${inr(data.totals.UPI)} · Card ${inr(data.totals.CARD)}`} icon={<Banknote className="h-5 w-5" />} tone="green" />
            <StatCard label="Discounts given" value={inr(data.totals.discount)} sub={`Credit notes redeemed ${inr(data.totals.CREDIT_NOTE)}`} icon={<Percent className="h-5 w-5" />} tone="slate" />
          </div>

          <Card>
            <CardHeader title="Daily collections by payment mode" subtitle="Stacked by mode; hover a day for the breakdown" />
            {data.daily.length ? <DailyCollectionsChart daily={data.daily} /> : <EmptyState title="No sales in this period" />}
          </Card>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Collections by location" />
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
                      <Td className="font-medium text-slate-900">{r.location_name}</Td>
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
                  <tr className="bg-slate-50">
                    <Td className="font-semibold text-slate-900">Total</Td>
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
        </>
      )}
    </div>
  );
}
