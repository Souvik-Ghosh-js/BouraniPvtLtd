'use client';

import { useRouter } from 'next/navigation';
import { Receipt, Search, ShoppingCart } from 'lucide-react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import DateRange from '@/components/DateRange';
import LocationSelect from '@/components/LocationSelect';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, LoadingBlock, PageHeader, Pagination, Select, StatusBadge, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { FilterBar } from '@/components/ops/shared';
import type { SalesList } from '@/components/ops/types';
import { useDebounced } from '@/components/ops/utils';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, inr, num, PAYMENT_LABEL, todayIST } from '@/lib/format';
import type { PaymentMode } from '@/lib/types';

const MODE_TONE: Record<PaymentMode, 'green' | 'blue' | 'purple' | 'amber'> = { CASH: 'green', UPI: 'blue', CARD: 'purple', CREDIT_NOTE: 'amber' };

export default function SalesPage() {
  const { user, hasRole } = useAuth();
  const router = useRouter();
  const isStore = user?.role === 'STORE';
  const [from, setFrom] = useState(todayIST());
  const [to, setTo] = useState(todayIST());
  const [loc, setLoc] = useState<number | ''>('');
  const [mode, setMode] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);

  useEffect(() => setPage(1), [from, to, loc, mode, status, dq]);

  const { data, error, isLoading, mutate } = useApi<SalesList>('/sales', { from, to, location_id: isStore ? undefined : loc, mode, status, q: dq.trim(), page, pageSize: 25 });

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="All POS bills with payment split"
        icon={<Receipt className="h-5 w-5" />}
        actions={
          hasRole('ADMIN', 'STORE') && (
            <Link href="/pos">
              <Button icon={<ShoppingCart className="h-4 w-4" />}>New bill</Button>
            </Link>
          )
        }
      />

      <FilterBar>
        <DateRange from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
        {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" types={['COMPANY_STORE', 'FRANCHISE', 'WHOLESALE']} className="w-52" />}
        <Select value={mode} onChange={(e) => setMode(e.target.value)} className="w-40">
          <option value="">All payment modes</option>
          {Object.entries(PAYMENT_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
          <option value="">All status</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Invoice no, customer name or phone" className="pl-9" />
        </div>
      </FilterBar>

      {data?.summary && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-100 bg-gradient-to-r from-brand-50 to-white px-5 py-3">
          <div className="mr-4">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Bills</div>
            <div className="text-xl font-bold tabular-nums text-slate-900">{num(data.summary.count)}</div>
          </div>
          <div className="mr-6">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Net collection</div>
            <div className="text-xl font-bold tabular-nums text-brand-800">{inr(data.summary.net_amount)}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PAYMENT_LABEL) as PaymentMode[]).map((m) => (
              <Badge key={m} tone={MODE_TONE[m]} className="px-3 py-1 text-sm">
                {PAYMENT_LABEL[m]} <b className="tabular-nums">{inr(data.summary?.by_mode?.[m] ?? 0)}</b>
              </Badge>
            ))}
          </div>
        </div>
      )}

      <Card padded={false}>
        {error ? (
          <div className="p-4"><ErrorBox error={error} onRetry={() => mutate()} /></div>
        ) : isLoading && !data ? (
          <LoadingBlock />
        ) : !data?.data.length ? (
          <EmptyState icon={<Receipt className="h-6 w-6" />} title="No invoices found" description="Try a different date range or filter." />
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <Th>Invoice</Th>
                  <Th>Date</Th>
                  {!isStore && <Th>Location</Th>}
                  <Th>Customer</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Gross</Th>
                  <Th align="right">Disc.</Th>
                  <Th align="right">Net</Th>
                  <Th>Payment</Th>
                  <Th>Status</Th>
                </tr>
              </THead>
              <TBody>
                {data.data.map((s) => (
                  <Tr key={s.id} onClick={() => router.push(`/sales/${s.id}`)} className={s.status === 'CANCELLED' ? 'opacity-60' : ''}>
                    <Td className="font-mono font-semibold text-brand-800">{s.invoice_no}</Td>
                    <Td className="text-slate-500">{fmtDateTime(s.created_at)}</Td>
                    {!isStore && <Td>{s.location_name}</Td>}
                    <Td>
                      <div className="font-medium text-slate-900">{s.customer_name || 'Walk-in'}</div>
                      {s.customer_phone && <div className="font-mono text-xs text-slate-500">{s.customer_phone}</div>}
                    </Td>
                    <Td align="right">{s.total_qty}</Td>
                    <Td align="right">{inr(s.gross_amount)}</Td>
                    <Td align="right" className="text-emerald-700">{Number(s.discount_amount) ? inr(s.discount_amount) : '—'}</Td>
                    <Td align="right" className="font-semibold text-slate-900">{inr(s.net_amount)}</Td>
                    <Td>
                      <div className="flex gap-1">
                        {(s.payment_modes || '').split(',').filter(Boolean).map((m) => (
                          <Badge key={m} tone={MODE_TONE[m as PaymentMode] ?? 'gray'}>{PAYMENT_LABEL[m] ?? m}</Badge>
                        ))}
                      </div>
                    </Td>
                    <Td><StatusBadge status={s.status} /></Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
