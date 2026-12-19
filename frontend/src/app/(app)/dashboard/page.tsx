'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  IndianRupee, CalendarRange, Boxes, Warehouse, Star, ShoppingCart, PackagePlus, Truck, AlertTriangle, Clock, ArrowRight, ScanSearch, Network,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, LIVE_REFRESH } from '@/lib/hooks';
import { inr, inrCompact, num, fmtDateTime, LOCATION_TYPE_LABEL } from '@/lib/format';
import { sortSlabRows, type DashboardData } from '@/lib/insights';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, LoadingBlock, PageHeader, StatCard, StatusBadge, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { LiveIndicator } from '@/components/insights/common';
import { PaymentSplitChart, SalesTrendChart, SlabStockChart } from '@/components/insights/charts';

function greeting() {
  const h = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function DashboardPage() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const [locationId, setLocationId] = useState<number | ''>('');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const { data, error, isLoading, isValidating, mutate } = useApi<DashboardData>(
    '/dashboard',
    { location_id: isStore ? undefined : locationId || undefined },
    { refreshInterval: LIVE_REFRESH, keepPreviousData: true, onSuccess: () => setUpdatedAt(Date.now()) },
  );

  const k = data?.kpis;
  const slabRows = data ? sortSlabRows(data.slab_stock) : [];

  return (
    <div>
      <PageHeader
        title={`${greeting()}, ${user?.name?.split(' ')[0] ?? ''}`}
        subtitle={isStore ? `${user?.location_name ?? 'Your store'} · live store overview` : 'Network overview across warehouse, stores and franchises'}
        actions={
          <>
            <LiveIndicator updatedAt={updatedAt} validating={isValidating && !isLoading} />
            {!isStore && <LocationSelect value={locationId} onChange={setLocationId} allLabel="All locations" className="w-56" />}
            {(user?.role === 'STORE' || user?.role === 'ADMIN') && (
              <Link href="/pos">
                <Button icon={<ShoppingCart className="h-4 w-4" />}>New Bill</Button>
              </Link>
            )}
            {(user?.role === 'WAREHOUSE' || user?.role === 'ADMIN') && (
              <>
                <Link href="/purchases/new">
                  <Button variant={user?.role === 'WAREHOUSE' ? 'primary' : 'outline'} icon={<PackagePlus className="h-4 w-4" />}>
                    New Stock-In
                  </Button>
                </Link>
                <Link href="/transfers/new">
                  <Button variant="outline" icon={<Truck className="h-4 w-4" />}>
                    New Dispatch
                  </Button>
                </Link>
              </>
            )}
          </>
        }
      />

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : isLoading || !data || !k ? (
        <LoadingBlock label="Loading dashboard…" />
      ) : (
        <div className="space-y-6">
          {/* KPI row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Today's sales" value={inr(k.today_sales)} sub={`${num(k.today_bills)} bills · ${num(k.today_qty)} pieces`} icon={<IndianRupee className="h-5 w-5" />} />
            <StatCard label="This month" value={inrCompact(k.month_sales)} sub={`${num(k.month_qty)} pieces sold · ${inr(k.month_sales)}`} icon={<CalendarRange className="h-5 w-5" />} tone="blue" />
            <StatCard
              label={isStore ? 'Store stock' : locationId ? 'Location stock' : 'Network stock'}
              value={`${num(k.stock_qty)} pcs`}
              sub={`${inr(k.stock_value_mrp)} at MRP`}
              icon={<Boxes className="h-5 w-5" />}
              tone="green"
            />
            {k.warehouse_stock_value_cost !== null && k.warehouse_stock_value_cost !== undefined ? (
              <StatCard label="Warehouse stock" value={`${num(k.warehouse_stock_qty)} pcs`} sub={`${inr(k.warehouse_stock_value_cost)} at cost`} icon={<Warehouse className="h-5 w-5" />} tone="slate" />
            ) : (
              <StatCard label="Warehouse stock" value={`${num(k.warehouse_stock_qty)} pcs`} sub="Available to dispatch" icon={<Warehouse className="h-5 w-5" />} tone="slate" />
            )}
            {/* ₹650 signature card */}
            <div className="relative overflow-hidden rounded-xl border border-gold-300 bg-gradient-to-br from-gold-100 via-gold-50 to-white p-5 shadow-card">
              <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gold-300/30" />
              <div className="relative">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-gold-300 to-gold-500 text-gold-900">
                    <Star className="h-4 w-4" fill="currentColor" />
                  </span>
                  <p className="text-sm font-semibold text-gold-900">₹650 Signature Range</p>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    ['Today', k.highlight.today_sold],
                    ['Month', k.highlight.month_sold],
                    ['In stock', k.highlight.in_stock],
                  ].map(([l, v]) => (
                    <div key={l as string}>
                      <div className="text-xl font-bold tabular-nums text-slate-900">{num(v as number)}</div>
                      <div className="text-[11px] uppercase tracking-wide text-gold-800">{l}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-gold-800/80">pieces sold / available</p>
              </div>
            </div>
          </div>

          {/* Alerts */}
          {(data.alerts.dead_stock > 0 || data.alerts.exchange_due > 0) && (
            <div className="grid gap-3 md:grid-cols-2">
              {data.alerts.exchange_due > 0 && (
                <Link href="/alerts?tab=exchange" className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition hover:bg-amber-100">
                  <Clock className="h-5 w-5 shrink-0 text-amber-600" />
                  <span className="flex-1">
                    <b>{num(data.alerts.exchange_due)}</b> purchase lot(s) nearing the vendor exchange deadline — exchange unsold pieces before the window closes.
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              {data.alerts.dead_stock > 0 && (
                <Link href="/alerts?tab=dead" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 transition hover:bg-red-100">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
                  <span className="flex-1">
                    <b>{num(data.alerts.dead_stock)}</b> pieces are dead stock (not moved in a long time). Consider transferring or exchanging them.
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>
          )}

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Sales trend" subtitle="Last 14 days · net sales" actions={<span className="text-sm font-semibold tabular-nums text-slate-900">{inr(data.sales_trend.reduce((a, d) => a + Number(d.amount || 0), 0))}</span>} />
              <SalesTrendChart data={data.sales_trend} />
            </Card>
            <Card>
              <CardHeader title="Today's collections" subtitle="By payment mode" />
              <PaymentSplitChart split={data.payment_split_today} />
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Slab-wise stock vs sales"
                subtitle="Pieces in stock and sold in the last 30 days"
                actions={
                  <Link href="/inventory" className="text-sm font-medium text-brand-700 hover:underline">
                    Stock detail →
                  </Link>
                }
              />
              {slabRows.length ? <SlabStockChart rows={slabRows} /> : <EmptyState title="No stock yet" />}
            </Card>

            <div className="space-y-6 lg:col-span-2">
              {!isStore && (
                <Card padded={false}>
                  <div className="px-5 pt-5">
                    <CardHeader
                      title="Top locations"
                      subtitle="This month's sales"
                      actions={
                        <Link href="/ledger" className="text-sm font-medium text-brand-700 hover:underline">
                          Ledger →
                        </Link>
                      }
                    />
                  </div>
                  {data.top_locations?.length ? (
                    <Table>
                      <THead>
                        <tr>
                          <Th>Location</Th>
                          <Th align="right">Pieces</Th>
                          <Th align="right">Sales</Th>
                        </tr>
                      </THead>
                      <TBody>
                        {data.top_locations.map((l, i) => (
                          <Tr key={l.location_id}>
                            <Td>
                              <Link href={`/ledger/${l.location_id}`} className="flex items-center gap-2 hover:text-brand-700">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                                <span>
                                  <span className="block font-medium text-slate-900">{l.name}</span>
                                  <span className="block text-xs text-slate-500">{LOCATION_TYPE_LABEL[l.type] ?? l.type}</span>
                                </span>
                              </Link>
                            </Td>
                            <Td align="right">{num(l.month_qty)}</Td>
                            <Td align="right" className="font-semibold text-slate-900">
                              {inr(l.month_sales)}
                            </Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  ) : (
                    <EmptyState title="No sales this month yet" />
                  )}
                </Card>
              )}

              <Card padded={false}>
                <div className="px-5 pt-5">
                  <CardHeader
                    title="Recent sales"
                    actions={
                      <Link href="/sales" className="text-sm font-medium text-brand-700 hover:underline">
                        All invoices →
                      </Link>
                    }
                  />
                </div>
                {data.recent_sales.length ? (
                  <ul className="divide-y divide-slate-100">
                    {data.recent_sales.map((s) => (
                      <li key={s.id}>
                        <Link href={`/sales/${s.id}`} className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-slate-50">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-slate-900">{s.invoice_no}</span>
                              {s.status !== 'COMPLETED' && <StatusBadge status={s.status} />}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                              {!isStore && `${s.location_name} · `}
                              {s.customer_name || 'Walk-in'} · {fmtDateTime(s.created_at)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold tabular-nums text-slate-900">{inr(s.net_amount)}</div>
                            <div className="flex justify-end gap-1">
                              {(s.payment_modes || '')
                                .split(',')
                                .filter(Boolean)
                                .map((m) => (
                                  <Badge key={m} className="px-1.5 text-[10px]">
                                    {m === 'CREDIT_NOTE' ? 'CN' : m}
                                  </Badge>
                                ))}
                            </div>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No sales yet" description="Bills created at the POS appear here instantly." />
                )}
              </Card>
            </div>
          </div>

          {/* Quick links */}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { href: '/inventory/lookup', icon: ScanSearch, title: 'Scan a piece', text: 'Find supplier, status & history' },
              { href: '/availability', icon: Network, title: 'Branch availability', text: 'Which branch has a slab in stock' },
              { href: '/inventory', icon: Boxes, title: 'Price-slab stock', text: 'Received, sold & in stock per slab' },
            ].map((q) => (
              <Link key={q.href} href={q.href} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-card transition hover:border-brand-200">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <q.icon className="h-5 w-5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{q.title}</span>
                  <span className="block text-xs text-slate-500">{q.text}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
