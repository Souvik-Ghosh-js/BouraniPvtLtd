'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Boxes, ChevronRight, Network, PackagePlus, ScanSearch, ShoppingCart, Truck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, LIVE_REFRESH } from '@/lib/hooks';
import { inr, inrCompact, num, fmtDateTime, LOCATION_TYPE_LABEL } from '@/lib/format';
import { sortSlabRows, type DashboardData } from '@/lib/insights';
import {
  Badge, Button, Card, CardHeader, EmptyState, ErrorBox, PageHeader, Skeleton, StatCell, StatStrip, StatusBadge, Table, TableSkeleton, TBody, Td, Th, THead, TodoStrip, Tr,
} from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { LiveIndicator } from '@/components/insights/common';
import { PaymentSplitChart, SalesTrendChart, SlabStockChart } from '@/components/insights/charts';

function greeting() {
  const h = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100">
      {children} <ChevronRight className="h-3 w-3" />
    </Link>
  );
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
  const loading = !data; // with keepPreviousData, isLoading is also true while old data is still shown
  const slabRows = data ? sortSlabRows(data.slab_stock) : [];
  const stockLabel = isStore ? 'Store stock' : locationId ? 'Location stock' : 'Network stock';

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`${greeting()}, ${user?.name?.split(' ')[0] ?? ''} — ${isStore ? `${user?.location_name ?? 'your store'} today` : 'warehouse, stores & franchises at a glance'}`}
        actions={
          <>
            <LiveIndicator updatedAt={updatedAt} validating={isValidating && !isLoading} />
            {!isStore && <LocationSelect value={locationId} onChange={setLocationId} allLabel="All locations" className="w-52 !rounded-full" />}
            {(user?.role === 'STORE' || user?.role === 'ADMIN') && (
              <Link href="/pos">
                <Button icon={<ShoppingCart className="h-4 w-4" />}>New Bill</Button>
              </Link>
            )}
            {(user?.role === 'WAREHOUSE' || user?.role === 'ADMIN') && (
              <>
                <Link href="/purchases/new">
                  <Button variant={user?.role === 'WAREHOUSE' ? 'primary' : 'secondary'} icon={<PackagePlus className="h-4 w-4" />}>
                    Stock-In
                  </Button>
                </Link>
                <Link href="/transfers/new">
                  <Button variant="secondary" icon={<Truck className="h-4 w-4" />}>
                    Dispatch
                  </Button>
                </Link>
              </>
            )}
          </>
        }
      />

      {error && !data && (
        <div className="mb-5">
          <ErrorBox error={error} onRetry={() => mutate()} />
        </div>
      )}

      {data && (
        <TodoStrip
          items={[
            { n: data.alerts.exchange_due, label: data.alerts.exchange_due === 1 ? 'purchase lot near vendor exchange deadline' : 'purchase lots near vendor exchange deadline', href: '/alerts?tab=exchange' },
            { n: data.alerts.dead_stock, label: data.alerts.dead_stock === 1 ? 'dead-stock piece to move or exchange' : 'dead-stock pieces to move or exchange', href: '/alerts?tab=dead' },
          ]}
        />
      )}

      {/* KPI strip */}
      <StatStrip>
        <StatCell loading={loading} label="Today's sales" value={inr(k?.today_sales)} sub={k ? `${num(k.today_bills)} bills · ${num(k.today_qty)} pcs` : undefined} href="/sales" />
        <StatCell loading={loading} label="This month" value={inrCompact(k?.month_sales)} sub={k ? `${num(k.month_qty)} pcs sold` : undefined} href="/reports" />
        <StatCell loading={loading} label={stockLabel} value={k ? `${num(k.stock_qty)} pcs` : ''} sub={k ? `${inrCompact(k.stock_value_mrp)} at MRP` : undefined} href="/inventory" />
        {!isStore && (
          <StatCell
            loading={loading}
            label="Warehouse stock"
            value={k ? `${num(k.warehouse_stock_qty)} pcs` : ''}
            sub={k ? (k.warehouse_stock_value_cost != null ? `${inrCompact(k.warehouse_stock_value_cost)} at cost` : 'Ready to dispatch') : undefined}
            href="/availability"
          />
        )}
        <StatCell loading={loading} highlight label="₹650 sold today" value={num(k?.highlight.today_sold)} sub={k ? `${num(k.highlight.month_sold)} this month` : undefined} href="/reports" />
        <StatCell loading={loading} highlight label="₹650 in stock" value={k ? `${num(k.highlight.in_stock)} pcs` : ''} sub="Signature range" href="/inventory" />
      </StatStrip>

      {/* Charts */}
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Sales trend"
            subtitle="Net sales · last 14 days"
            actions={data && <span className="text-sm font-bold tabular-nums text-slate-900">{inr(data.sales_trend.reduce((a, d) => a + Number(d.amount || 0), 0))}</span>}
          />
          {loading ? <Skeleton className="h-[240px] w-full" /> : <SalesTrendChart data={data.sales_trend} />}
        </Card>
        <Card>
          <CardHeader title="Today's collections" subtitle="By payment mode" />
          {loading ? (
            <div className="flex h-[240px] items-center justify-center">
              <Skeleton className="h-40 w-40 rounded-full" />
            </div>
          ) : (
            <PaymentSplitChart split={data.payment_split_today} />
          )}
        </Card>
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Price-slab stock vs sales" subtitle="In stock now · sold in the last 30 days" actions={<CardLink href="/inventory">Stock detail</CardLink>} />
          {loading ? <Skeleton className="h-[320px] w-full" /> : slabRows.length ? <SlabStockChart rows={slabRows} /> : <EmptyState title="No stock yet" />}
        </Card>

        <Card padded={false} className="lg:col-span-2">
          <div className="px-5 pt-5">
            <CardHeader title={isStore ? 'Recent bills' : 'Top locations'} subtitle={isStore ? 'Latest invoices at your store' : "This month's sales"} actions={<CardLink href={isStore ? '/sales' : '/ledger'}>{isStore ? 'All invoices' : 'Ledger'}</CardLink>} />
          </div>
          {loading ? (
            <TableSkeleton rows={5} cols={3} />
          ) : isStore ? (
            <RecentList data={data} isStore />
          ) : data.top_locations?.length ? (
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
                      <Link href={`/ledger/${l.location_id}`} className="flex items-center gap-2.5 hover:text-brand-700">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-700/[0.07] text-[11px] font-bold text-brand-700">{i + 1}</span>
                        <span>
                          <span className="block font-semibold text-slate-900">{l.name}</span>
                          <span className="block text-[11.5px] text-slate-500">{LOCATION_TYPE_LABEL[l.type] ?? l.type}</span>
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
      </div>

      {!isStore && (
        <Card padded={false} className="mb-5">
          <div className="px-5 pt-5">
            <CardHeader title="Recent sales" subtitle="Latest bills across all stores" actions={<CardLink href="/sales">All invoices</CardLink>} />
          </div>
          {loading ? <TableSkeleton rows={6} cols={5} /> : <RecentList data={data} />}
        </Card>
      )}

      {/* Quick links */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { href: '/inventory/lookup', icon: ScanSearch, title: 'Scan a piece', text: 'Supplier, status & full history' },
          { href: '/availability', icon: Network, title: 'Branch availability', text: 'Which branch has a slab in stock' },
          { href: '/inventory', icon: Boxes, title: 'Price-slab stock', text: 'Received, sold & remaining per slab' },
        ].map((q) => (
          <Link key={q.href} href={q.href} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lift">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-700/[0.07] text-brand-700">
              <q.icon className="h-[18px] w-[18px]" />
            </span>
            <span className="flex-1">
              <span className="block text-[13.5px] font-semibold text-slate-900">{q.title}</span>
              <span className="block text-xs text-slate-500">{q.text}</span>
            </span>
            <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function RecentList({ data, isStore }: { data: DashboardData; isStore?: boolean }) {
  if (!data.recent_sales.length) return <EmptyState title="No sales yet" description="Bills created at the POS appear here instantly." />;
  return (
    <Table>
      <THead>
        <tr>
          <Th>Invoice</Th>
          {!isStore && <Th>Store</Th>}
          <Th>Customer</Th>
          {!isStore && <Th>Time</Th>}
          <Th>Paid by</Th>
          <Th align="right">Amount</Th>
        </tr>
      </THead>
      <TBody>
        {data.recent_sales.map((s) => (
          <Tr key={s.id}>
            <Td>
              <Link href={`/sales/${s.id}`} className="font-mono text-[12.5px] font-semibold text-slate-900 hover:text-brand-700">
                {s.invoice_no}
              </Link>
              {s.status !== 'COMPLETED' && (
                <span className="ml-2">
                  <StatusBadge status={s.status} />
                </span>
              )}
            </Td>
            {!isStore && <Td className="text-slate-600">{s.location_name}</Td>}
            <Td className="font-medium text-slate-800">{s.customer_name || <span className="text-slate-400">Walk-in</span>}</Td>
            {!isStore && <Td className="text-xs text-slate-500">{fmtDateTime(s.created_at)}</Td>}
            <Td>
              <div className="flex gap-1">
                {(s.payment_modes || '')
                  .split(',')
                  .filter(Boolean)
                  .map((m) => (
                    <Badge key={m} tone={m === 'UPI' ? 'blue' : m === 'CASH' ? 'green' : m === 'CARD' ? 'purple' : 'gold'}>
                      {m === 'CREDIT_NOTE' ? 'CN' : m}
                    </Badge>
                  ))}
              </div>
            </Td>
            <Td align="right" className="font-semibold text-slate-900">
              {inr(s.net_amount)}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
