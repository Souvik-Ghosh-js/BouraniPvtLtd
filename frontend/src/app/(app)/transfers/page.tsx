'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import DateRange from '@/components/DateRange';
import LocationSelect from '@/components/LocationSelect';
import { startProgress } from '@/components/TopProgress';
import { Badge, Button, Card, EmptyState, PageHeader, Pagination, Table, Tabs, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { AsyncList, FilterBar } from '@/components/ops/shared';
import type { TransferRow } from '@/components/ops/types';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, inr, num, todayIST } from '@/lib/format';
import type { Paginated } from '@/lib/types';

type Dir = 'all' | 'out' | 'in';

export default function TransfersPage() {
  const { user, hasRole } = useAuth();
  const router = useRouter();
  const isStore = user?.role === 'STORE';
  const [dir, setDir] = useState<Dir>('all');
  const [loc, setLoc] = useState<number | ''>(user?.role === 'WAREHOUSE' ? (user.location_id ?? '') : '');
  const [from, setFrom] = useState(todayIST(-29));
  const [to, setTo] = useState(todayIST());
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [dir, loc, from, to]);

  const scopeLoc = isStore ? (user?.location_id ?? undefined) : loc || undefined;
  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<TransferRow>>('/transfers', {
    location_id: scopeLoc,
    direction: dir === 'all' ? undefined : dir,
    from,
    to,
    page,
    pageSize: 25,
  });
  const dirEnabled = !!scopeLoc;

  return (
    <div>
      <PageHeader
        title="Dispatch Challans"
        subtitle="Stock movements between warehouse, stores and franchises"
        actions={
          hasRole('ADMIN', 'WAREHOUSE') && (
            <Link href="/transfers/new">
              <Button icon={<Truck className="h-4 w-4" />}>New Dispatch</Button>
            </Link>
          )
        }
      />
      <FilterBar loading={isValidating && !!data}>
        {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" className="w-56" />}
        {dirEnabled ? (
          <Tabs<Dir>
            value={dir}
            onChange={setDir}
            tabs={[
              { value: 'all', label: 'All' },
              { value: 'out', label: <span className="inline-flex items-center gap-1"><ArrowUpRight className="h-3.5 w-3.5" />Outgoing</span> },
              { value: 'in', label: <span className="inline-flex items-center gap-1"><ArrowDownLeft className="h-3.5 w-3.5" />Incoming</span> },
            ]}
          />
        ) : (
          <span className="text-xs text-slate-400">Pick a location to filter incoming / outgoing</span>
        )}
        <DateRange from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
      </FilterBar>

      <Card padded={false}>
        <AsyncList
          data={data}
          error={error}
          refreshing={isLoading && !!data}
          cols={7}
          onRetry={() => mutate()}
          isEmpty={(d) => !d.data.length}
          empty={<EmptyState icon={<Truck className="h-6 w-6" />} title="No challans in this period" />}
        >
          {(data) => (
            <>
              <Table>
                <THead>
                  <tr>
                    <Th>Challan no.</Th>
                    <Th>Date</Th>
                    <Th>Route</Th>
                    <Th align="right">Pieces</Th>
                    <Th align="right">MRP value</Th>
                    <Th>Vehicle</Th>
                    <Th>By</Th>
                  </tr>
                </THead>
                <TBody>
                  {data.data.map((t) => {
                    const incoming = scopeLoc && t.to_location_id === scopeLoc;
                    const outgoing = scopeLoc && t.from_location_id === scopeLoc;
                    return (
                      <Tr key={t.id} onClick={() => { startProgress(); router.push(`/transfers/${t.id}`); }}>
                        <Td>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-brand-800">{t.challan_no}</span>
                            {incoming && <Badge tone="green"><ArrowDownLeft className="h-3 w-3" />In</Badge>}
                            {outgoing && <Badge tone="blue"><ArrowUpRight className="h-3 w-3" />Out</Badge>}
                          </div>
                        </Td>
                        <Td className="text-slate-500">{fmtDateTime(t.created_at)}</Td>
                        <Td>
                          <span className="inline-flex items-center gap-2">
                            <span className="font-medium text-slate-900">{t.from_location_name}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            <span className="font-medium text-slate-900">{t.to_location_name}</span>
                          </span>
                        </Td>
                        <Td align="right" className="font-semibold">{num(t.total_qty)}</Td>
                        <Td align="right">{inr(t.total_mrp)}</Td>
                        <Td className="font-mono text-xs">{t.vehicle_no || '—'}</Td>
                        <Td className="text-slate-500">{t.created_by_name || '—'}</Td>
                      </Tr>
                    );
                  })}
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
