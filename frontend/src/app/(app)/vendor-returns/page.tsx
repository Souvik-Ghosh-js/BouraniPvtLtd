'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import RoleGate from '@/components/RoleGate';
import { startProgress } from '@/components/TopProgress';
import { Button, Card, EmptyState, PageHeader, Pagination, Select, StatusBadge, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { AsyncList, FilterBar } from '@/components/ops/shared';
import type { VendorReturnRow } from '@/components/ops/types';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, inr, num } from '@/lib/format';
import type { Paginated, Vendor } from '@/lib/types';

export default function VendorReturnsPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <List />
    </RoleGate>
  );
}

function List() {
  const router = useRouter();
  const [vendor, setVendor] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [vendor]);
  const { data: vendors } = useApi<Vendor[]>('/vendors');
  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<VendorReturnRow>>('/vendor-returns', { vendor_id: vendor, page, pageSize: 25 });

  return (
    <div>
      <PageHeader
        title="Vendor Exchange & Returns"
        subtitle="Send unsold / defective pieces back to the vendor"
        actions={
          <Link href="/vendor-returns/new">
            <Button icon={<Undo2 className="h-4 w-4" />}>New return / exchange</Button>
          </Link>
        }
      />
      <FilterBar loading={isValidating && !!data}>
        <Select value={vendor} onChange={(e) => setVendor(e.target.value)} className="w-64">
          <option value="">All vendors</option>
          {(vendors ?? []).map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </Select>
      </FilterBar>
      <Card padded={false}>
        <AsyncList
          data={data}
          error={error}
          refreshing={isLoading && !!data}
          cols={9}
          onRetry={() => mutate()}
          isEmpty={(d) => !d.data.length}
          empty={<EmptyState icon={<Undo2 className="h-6 w-6" />} title="No vendor returns yet" action={<Link href="/vendor-returns/new"><Button size="sm">New return / exchange</Button></Link>} />}
        >
          {(data) => (
            <>
              <Table>
                <THead>
                  <tr>
                    <Th>Return no.</Th>
                    <Th>Date</Th>
                    <Th>Vendor</Th>
                    <Th>Type</Th>
                    <Th>Exchange status</Th>
                    <Th>From</Th>
                    <Th align="right">Pieces</Th>
                    <Th align="right">Cost value</Th>
                    <Th>By</Th>
                  </tr>
                </THead>
                <TBody>
                  {data.data.map((r) => (
                    <Tr key={r.id} onClick={() => { startProgress(); router.push(`/vendor-returns/${r.id}`); }}>
                      <Td className="font-mono font-semibold text-brand-800">{r.return_no}</Td>
                      <Td className="text-slate-500">{fmtDateTime(r.created_at)}</Td>
                      <Td className="font-medium text-slate-900">{r.vendor_name}</Td>
                      <Td><StatusBadge status={r.type} /></Td>
                      <Td>
                        {r.type === 'EXCHANGE' ? (
                          <StatusBadge status={r.exchange_status || 'PENDING'} />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </Td>
                      <Td>{r.location_name || '—'}</Td>
                      <Td align="right" className="font-semibold">{num(r.total_qty)}</Td>
                      <Td align="right">{inr(r.total_cost)}</Td>
                      <Td className="text-slate-500">{r.created_by_name || '—'}</Td>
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
