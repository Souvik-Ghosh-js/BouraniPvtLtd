'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BookOpenCheck, ArrowRight, Warehouse, Store, Handshake, Building2, LayoutGrid, Rows3 } from 'lucide-react';
import { useApi, LIVE_REFRESH } from '@/lib/hooks';
import { fmtDateTime, inr, num, LOCATION_TYPE_LABEL } from '@/lib/format';
import type { LedgerLocationRow } from '@/lib/insights';
import { Badge, Card, EmptyState, ErrorBox, LoadingBlock, PageHeader, StatCard, Table, TBody, Td, Th, THead, Tr, Tabs } from '@/components/ui';
import { LiveIndicator, Progress } from '@/components/insights/common';
import { useRouter } from 'next/navigation';

const TYPE_ICON = { WAREHOUSE: Warehouse, COMPANY_STORE: Store, FRANCHISE: Handshake, WHOLESALE: Building2 } as const;
const TYPE_ORDER: Record<string, number> = { WAREHOUSE: 0, COMPANY_STORE: 1, FRANCHISE: 2, WHOLESALE: 3 };

export default function LedgerPage() {
  const router = useRouter();
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const { data, error, isLoading, isValidating, mutate } = useApi<LedgerLocationRow[]>('/ledger/locations', undefined, {
    refreshInterval: LIVE_REFRESH,
    onSuccess: () => setUpdatedAt(Date.now()),
  });

  const rows = useMemo(() => [...(data ?? [])].sort((a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) || a.name.localeCompare(b.name)), [data]);
  const stores = rows.filter((r) => r.type !== 'WAREHOUSE');
  const tot = rows.reduce(
    (a, r) => ({ in_stock: a.in_stock + Number(r.in_stock || 0), mrp: a.mrp + Number(r.stock_value_mrp || 0), today: a.today + Number(r.today_sales_amount || 0), todayQty: a.todayQty + Number(r.today_sales_qty || 0) }),
    { in_stock: 0, mrp: 0, today: 0, todayQty: 0 },
  );

  return (
    <div>
      <PageHeader
        icon={<BookOpenCheck className="h-5 w-5" />}
        title="Franchise Ledger"
        subtitle="Live account of what each location received, sold and holds"
        actions={
          <>
            <LiveIndicator updatedAt={updatedAt} validating={isValidating && !isLoading} />
            {rows.length > 1 && (
              <Tabs
                value={view}
                onChange={setView}
                tabs={[
                  { value: 'cards', label: <LayoutGrid className="h-4 w-4" /> },
                  { value: 'table', label: <Rows3 className="h-4 w-4" /> },
                ]}
              />
            )}
          </>
        }
      />

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : !rows.length ? (
        <EmptyState title="No locations" />
      ) : (
        <div className="space-y-6">
          {rows.length > 1 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Locations" value={num(rows.length)} sub={`${stores.length} stores / franchises`} icon={<Store className="h-5 w-5" />} tone="slate" />
              <StatCard label="Pieces in stock" value={num(tot.in_stock)} sub="Across all locations" icon={<Warehouse className="h-5 w-5" />} tone="green" />
              <StatCard label="Stock at MRP" value={inr(tot.mrp)} icon={<BookOpenCheck className="h-5 w-5" />} />
              <StatCard label="Today's sales" value={inr(tot.today)} sub={`${num(tot.todayQty)} pieces`} icon={<Handshake className="h-5 w-5" />} tone="blue" />
            </div>
          )}

          {view === 'cards' || rows.length === 1 ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((r) => {
                const Icon = TYPE_ICON[r.type] ?? Store;
                const received = Number(r.received || 0);
                const soldPct = received ? Number(r.sold || 0) / received : 0;
                const isWh = r.type === 'WAREHOUSE';
                return (
                  <Link key={r.location_id} href={`/ledger/${r.location_id}`} className="group">
                    <Card className="h-full transition group-hover:border-brand-300 group-hover:shadow-md">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                            <Icon className="h-5 w-5" />
                          </span>
                          <div>
                            <div className="font-semibold text-slate-900">{r.name}</div>
                            <div className="text-xs text-slate-500">
                              {r.code} · {LOCATION_TYPE_LABEL[r.type] ?? r.type}
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
                      </div>

                      {/* narrative */}
                      <div className="mt-4 flex items-center justify-between gap-1 rounded-lg bg-slate-50 px-3 py-2.5 text-center">
                        <div>
                          <div className="text-lg font-bold tabular-nums text-slate-900">{num(received)}</div>
                          <div className="text-[10px] uppercase tracking-wide text-slate-500">Received</div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" />
                        <div>
                          <div className="text-lg font-bold tabular-nums text-red-600">−{num(isWh ? r.dispatched : r.sold)}</div>
                          <div className="text-[10px] uppercase tracking-wide text-slate-500">{isWh ? 'Dispatched' : 'Sold'}</div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" />
                        <div>
                          <div className="text-lg font-bold tabular-nums text-emerald-700">{num(r.in_stock)}</div>
                          <div className="text-[10px] uppercase tracking-wide text-slate-500">In stock</div>
                        </div>
                      </div>

                      {!isWh && (
                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-xs text-slate-500">
                            <span>Sell-through</span>
                            <span className="font-medium text-slate-700">{Math.round(soldPct * 100)}%</span>
                          </div>
                          <Progress value={soldPct} />
                        </div>
                      )}

                      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm">
                        <div>
                          <div className="text-xs text-slate-500">Stock value (MRP)</div>
                          <div className="font-semibold tabular-nums text-slate-900">{inr(r.stock_value_mrp)}</div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Today&apos;s sales</div>
                          <div className="font-semibold tabular-nums text-slate-900">
                            {inr(r.today_sales_amount)} <span className="text-xs font-normal text-slate-500">({num(r.today_sales_qty)} pcs)</span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {Number(r.returned_by_customer) > 0 && <Badge tone="amber">{num(r.returned_by_customer)} customer returns</Badge>}
                        {Number(r.returned_to_vendor) > 0 && <Badge tone="purple">{num(r.returned_to_vendor)} to vendor</Badge>}
                        <span className="ml-auto">Last activity: {r.last_activity_at ? fmtDateTime(r.last_activity_at) : '—'}</span>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Card padded={false}>
              <Table>
                <THead>
                  <tr>
                    <Th>Location</Th>
                    <Th align="right">Received</Th>
                    <Th align="right">Dispatched</Th>
                    <Th align="right">Sold</Th>
                    <Th align="right">Cust. ret.</Th>
                    <Th align="right">Vendor ret.</Th>
                    <Th align="right">In stock</Th>
                    <Th align="right">Stock MRP</Th>
                    <Th align="right">Today</Th>
                    <Th>Last activity</Th>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <Tr key={r.location_id} onClick={() => router.push(`/ledger/${r.location_id}`)}>
                      <Td>
                        <div className="font-medium text-slate-900">{r.name}</div>
                        <div className="text-xs text-slate-500">{LOCATION_TYPE_LABEL[r.type] ?? r.type}</div>
                      </Td>
                      <Td align="right">{num(r.received)}</Td>
                      <Td align="right">{num(r.dispatched)}</Td>
                      <Td align="right">{num(r.sold)}</Td>
                      <Td align="right">{num(r.returned_by_customer)}</Td>
                      <Td align="right">{num(r.returned_to_vendor)}</Td>
                      <Td align="right" className="text-base font-bold text-slate-900">
                        {num(r.in_stock)}
                      </Td>
                      <Td align="right">{inr(r.stock_value_mrp)}</Td>
                      <Td align="right">{inr(r.today_sales_amount)}</Td>
                      <Td className="text-xs text-slate-500">{fmtDateTime(r.last_activity_at)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
