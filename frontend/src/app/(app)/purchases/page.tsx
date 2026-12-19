'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PackagePlus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import DateRange from '@/components/DateRange';
import RoleGate from '@/components/RoleGate';
import { startProgress } from '@/components/TopProgress';
import { Button, Card, EmptyState, Input, PageHeader, Pagination, Select, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { AsyncList, FilterBar } from '@/components/ops/shared';
import type { PurchaseRow } from '@/components/ops/types';
import { useDebounced } from '@/components/ops/utils';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, num, todayIST } from '@/lib/format';
import type { Paginated, Vendor } from '@/lib/types';

export default function PurchasesPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <Purchases />
    </RoleGate>
  );
}

function Purchases() {
  const router = useRouter();
  const [vendor, setVendor] = useState('');
  const [from, setFrom] = useState(todayIST(-29));
  const [to, setTo] = useState(todayIST());
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [vendor, from, to, dq]);

  const { data: vendors } = useApi<Vendor[]>('/vendors');
  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<PurchaseRow>>('/purchases', { vendor_id: vendor, from, to, q: dq.trim(), page, pageSize: 25 });

  return (
    <div>
      <PageHeader
        title="Stock-In (Purchases)"
        subtitle="Goods received from vendors · every piece gets a barcode + serial"
        actions={
          <Link href="/purchases/new">
            <Button icon={<PackagePlus className="h-4 w-4" />}>New Stock-In</Button>
          </Link>
        }
      />
      <FilterBar loading={isValidating && !!data}>
        <Select value={vendor} onChange={(e) => setVendor(e.target.value)} className="w-56">
          <option value="">All vendors</option>
          {(vendors ?? []).map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </Select>
        <DateRange from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Purchase no / vendor invoice no" className="pl-9" />
        </div>
      </FilterBar>

      <Card padded={false}>
        <AsyncList
          data={data}
          error={error}
          refreshing={isLoading && !!data}
          cols={8}
          onRetry={() => mutate()}
          isEmpty={(d) => !d.data.length}
          empty={<EmptyState
            icon={<PackagePlus className="h-6 w-6" />}
            title="No purchases in this period"
            action={<Link href="/purchases/new"><Button size="sm">New Stock-In</Button></Link>}
          />}
        >
          {(data) => (
            <>
              <Table>
                <THead>
                  <tr>
                    <Th>Purchase no.</Th>
                    <Th>Received</Th>
                    <Th>Vendor</Th>
                    <Th>Vendor invoice</Th>
                    <Th>Location</Th>
                    <Th align="right">Pieces</Th>
                    <Th align="right">Cost</Th>
                    <Th align="right">MRP value</Th>
                  </tr>
                </THead>
                <TBody>
                  {data.data.map((p) => (
                    <Tr key={p.id} onClick={() => { startProgress(); router.push(`/purchases/${p.id}`); }}>
                      <Td className="font-mono font-semibold text-brand-800">{p.purchase_no}</Td>
                      <Td className="text-slate-500">
                        {fmtDateTime(p.created_at)}
                        {p.created_by_name && <div className="text-xs">by {p.created_by_name}</div>}
                      </Td>
                      <Td className="font-medium text-slate-900">{p.vendor_name}</Td>
                      <Td>
                        {p.vendor_invoice_no || '—'}
                        {p.invoice_date && <div className="text-xs text-slate-500">{fmtDate(p.invoice_date)}</div>}
                      </Td>
                      <Td>{p.location_name || '—'}</Td>
                      <Td align="right" className="font-semibold">{num(p.total_qty)}</Td>
                      <Td align="right">{inr(p.total_cost)}</Td>
                      <Td align="right">{inr(p.total_mrp)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
              <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
            </>
          )}
        </AsyncList>
      </Card>
    </div>
  );
}
