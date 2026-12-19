'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, useMeta } from '@/lib/hooks';
import { fmtDate, inr, num, STATUS_LABEL } from '@/lib/format';
import { qs } from '@/lib/api';
import type { ItemSummary, Paginated, Vendor } from '@/lib/types';
import { sortSlabRows } from '@/lib/insights';
import { Card, EmptyState, ErrorBox, Input, PageHeader, Pagination, Select, SlabChip, StatusBadge, Table, TableSkeleton, TBody, Td, Th, THead, Tr, cn } from '@/components/ui';
import LocationSelect from '@/components/LocationSelect';
import { startProgress } from '@/components/TopProgress';
import { FilterBar, Refreshing, staleCls } from '@/components/insights/common';

const daysSince = (d?: string | null) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000)) : null);

function ItemsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { slabs } = useMeta();
  const isHO = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';
  const isStore = user?.role === 'STORE';

  const [locationId, setLocationId] = useState<number | ''>(sp.get('location_id') ? Number(sp.get('location_id')) : '');
  const [slabId, setSlabId] = useState<string>(sp.get('price_slab_id') ?? '');
  const [status, setStatus] = useState<string>(sp.get('status') ?? 'IN_STOCK');
  const [vendorId, setVendorId] = useState<string>(sp.get('vendor_id') ?? '');
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [qDebounced, setQDebounced] = useState(q);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => setPage(1), [locationId, slabId, status, vendorId, qDebounced]);

  const params = {
    location_id: isStore ? undefined : locationId || undefined,
    price_slab_id: slabId || undefined,
    status: status || undefined,
    vendor_id: isHO ? vendorId || undefined : undefined,
    q: qDebounced || undefined,
  };

  useEffect(() => {
    router.replace(`/inventory/items${qs(params)}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId, slabId, status, vendorId, qDebounced]);

  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<ItemSummary>>('/stock/items', { ...params, page, pageSize: 50 }, { keepPreviousData: true });
  const { data: vendors } = useApi<Vendor[]>(isHO ? '/vendors' : null);

  const slabOptions = sortSlabRows(slabs);
  const stale = isLoading && !!data;
  const openPiece = (barcode: string) => {
    startProgress();
    router.push(`/inventory/lookup?code=${encodeURIComponent(barcode)}`);
  };

  return (
    <div>
      <PageHeader title="Stock Pieces" subtitle="Every tagged piece with its barcode, serial, location and supplier" />

      <FilterBar>
        <div className="relative w-full sm:w-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Barcode or serial…" className="pl-9" />
        </div>
        {!isStore && <LocationSelect value={locationId} onChange={setLocationId} allLabel="All locations" className="w-full sm:w-52" />}
        <Select value={slabId} onChange={(e) => setSlabId(e.target.value)} className="w-full sm:w-44">
          <option value="">All price slabs</option>
          {slabOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.is_highlight ? '★ ' : ''}
              {s.label}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full sm:w-44">
          <option value="">Any status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        {isHO && (
          <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="w-full sm:w-48">
            <option value="">All vendors</option>
            {(vendors ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        )}
      </FilterBar>

      <Card padded={false}>
        {error && !data ? (
          <div className="p-5">
            <ErrorBox error={error} onRetry={() => mutate()} />
          </div>
        ) : !data ? (
          <TableSkeleton rows={8} cols={isHO ? 9 : 8} />
        ) : !data.data.length ? (
          <EmptyState title="No pieces match these filters" description="Try clearing a filter or searching by the short serial number." />
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-[13px] text-slate-500">
              <span>
                <b className="font-semibold text-slate-900">{num(data.total)}</b> pieces
              </span>
              <Refreshing show={isValidating && !!data} />
            </div>
            <Table className={staleCls(stale)}>
              <THead>
                <tr>
                  <Th>Serial</Th>
                  <Th>Barcode</Th>
                  <Th>Slab</Th>
                  <Th>Status</Th>
                  <Th>Location</Th>
                  {isHO && <Th>Vendor</Th>}
                  <Th>Received</Th>
                  <Th align="right">Days here</Th>
                  <Th align="right">MRP</Th>
                </tr>
              </THead>
              <TBody>
                {data.data.map((it) => {
                  const age = daysSince(it.last_moved_at);
                  return (
                    <Tr key={it.id} onClick={() => openPiece(it.barcode)} className={cn(it.is_highlight && 'bg-gold-50/60 hover:bg-gold-50')}>
                      <Td className="font-mono font-semibold text-slate-900">#{it.serial}</Td>
                      <Td className="font-mono text-xs text-slate-500">{it.barcode}</Td>
                      <Td>
                        <SlabChip size="sm" label={it.slab_label} price={it.mrp} highlight={it.is_highlight} />
                      </Td>
                      <Td>
                        <StatusBadge status={it.status} />
                      </Td>
                      <Td>{it.location_name}</Td>
                      {isHO && <Td>{it.vendor_name}</Td>}
                      <Td>{fmtDate(it.received_at)}</Td>
                      <Td align="right" className={age !== null && age > 90 ? 'font-semibold text-red-600' : undefined}>
                        {age ?? '—'}
                      </Td>
                      <Td align="right">{inr(it.mrp)}</Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}

export default function StockItemsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} cols={8} />}>
      <ItemsInner />
    </Suspense>
  );
}
