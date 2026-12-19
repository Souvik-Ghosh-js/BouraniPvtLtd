'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowLeft, Phone, MapPin, Download } from 'lucide-react';
import { useApi, LIVE_REFRESH } from '@/lib/hooks';
import { fmtDateTime, inr, monthStartIST, num, todayIST, LOCATION_TYPE_LABEL } from '@/lib/format';
import { api, errMsg } from '@/lib/api';
import { downloadCsv, MOVEMENT_LABEL, type LedgerDetail } from '@/lib/insights';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, PageHeader, Pagination, Select, Skeleton, SlabChip, StatCell, StatStrip, Table, TableSkeleton, TBody, Td, Th, THead, Tr, cn } from '@/components/ui';
import DateRange from '@/components/DateRange';
import SlabStockTable from '@/components/insights/SlabStockTable';
import { CardTableSkeleton, MovementBadge, RefLink, StatStripSkeleton, TitleWithSpinner, staleCls } from '@/components/insights/common';
import { toast } from 'sonner';

export default function LedgerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [from, setFrom] = useState(monthStartIST());
  const [to, setTo] = useState(todayIST());
  const [movement, setMovement] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  useEffect(() => setPage(1), [from, to, movement]);

  const params = { from, to, movement: movement || undefined };
  const { data, error, isLoading, isValidating, mutate } = useApi<LedgerDetail>(id ? `/ledger/locations/${id}` : null, { ...params, page, pageSize: 50 }, { keepPreviousData: true, refreshInterval: LIVE_REFRESH });

  const loc = data?.location;
  const slabs = data?.slabs ?? [];
  const showCost = slabs.some((s) => s.stock_value_cost !== null && s.stock_value_cost !== undefined);
  const inStock = slabs.reduce((a, s) => a + Number(s.in_stock || 0), 0);
  const received = slabs.reduce((a, s) => a + Number(s.received || 0), 0);
  const sold = slabs.reduce((a, s) => a + Number(s.sold || 0), 0);
  const dispatched = slabs.reduce((a, s) => a + Number(s.dispatched || 0), 0);
  const mrp = slabs.reduce((a, s) => a + Number(s.stock_value_mrp || 0), 0);
  // keepPreviousData: when the filters/page change we still hold the previous page — fade it instead of blanking
  const stale = isLoading && !!data;
  const refreshing = isValidating && !!data;
  const wrongLoc = !!loc && String(loc.id) !== String(id);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = await api.get<LedgerDetail>(`/ledger/locations/${id}`, { ...params, page: 1, pageSize: 200 });
      downloadCsv(
        `ledger-${loc?.code ?? id}-${from}-to-${to}`,
        ['Date', 'Movement', 'Slab', 'Qty', 'Amount', 'Reference', 'Counterparty', 'User'],
        all.movements.data.map((m) => [fmtDateTime(m.created_at), MOVEMENT_LABEL[m.movement] ?? m.movement, m.slab_label, m.qty, m.amount, m.ref_no, m.counterparty, m.created_by_name]),
      );
      if (all.movements.total > all.movements.data.length) toast.message(`Exported first ${all.movements.data.length} of ${all.movements.total} rows — narrow the date range for the rest.`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <Link href="/ledger" className="mb-3 inline-flex items-center gap-1 rounded-full text-[13px] font-medium text-slate-500 transition hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> All locations
      </Link>

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data || !loc || wrongLoc ? (
        <div className="space-y-5">
          <div className="mb-7 space-y-2.5">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-80" />
          </div>
          <StatStripSkeleton cells={4} />
          <CardTableSkeleton rows={6} cols={8} />
          <CardTableSkeleton rows={8} cols={7} />
        </div>
      ) : (
        <div className="animate-fade space-y-5">
          <PageHeader
            title={loc.name}
            subtitle={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Badge tone="brand">{LOCATION_TYPE_LABEL[loc.type] ?? loc.type}</Badge>
                <span className="font-mono text-xs">{loc.code}</span>
                {loc.owner_name && <span>Owner: {loc.owner_name}</span>}
                {loc.phone && (
                  <a href={`tel:${loc.phone}`} className="inline-flex items-center gap-1 hover:text-brand-700">
                    <Phone className="h-3.5 w-3.5" /> {loc.phone}
                  </a>
                )}
                {loc.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" /> {loc.city}
                  </span>
                )}
              </span>
            }
          />

          <StatStrip className="mb-0">
            <StatCell label="Received" value={num(received)} sub="Stock-in + transfers in" />
            {loc.type === 'WAREHOUSE' ? <StatCell label="Dispatched" value={num(dispatched)} sub="Transfers out" /> : <StatCell label="Sold" value={num(sold)} sub="Net of returns" />}
            <StatCell label="In stock" value={num(inStock)} sub="Live piece count" />
            <StatCell label="Stock value" value={inr(mrp)} sub="At MRP" />
          </StatStrip>

          <SlabStockTable title="Sarees" rows={slabs.filter((s) => s.category_code === 'S')} locationId={loc.id} showCost={showCost} />
          <SlabStockTable title="Churidars" rows={slabs.filter((s) => s.category_code === 'C')} locationId={loc.id} showCost={showCost} />

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader
                title={<TitleWithSpinner refreshing={refreshing}>Movement history</TitleWithSpinner>}
                subtitle="Every stock movement at this location"
                actions={
                  <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={exportCsv} loading={exporting}>
                    Export CSV
                  </Button>
                }
              />
              <div className="mb-4 flex flex-wrap items-center gap-2.5">
                <DateRange
                  from={from}
                  to={to}
                  onChange={(f, t) => {
                    setFrom(f);
                    setTo(t);
                  }}
                />
                <Select value={movement} onChange={(e) => setMovement(e.target.value)} className="w-48">
                  <option value="">All movements</option>
                  {Object.entries(MOVEMENT_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            {!data.movements.data.length ? (
              stale ? <TableSkeleton rows={6} cols={8} /> : <EmptyState title="No movements in this period" description="Try a wider date range or a different movement type." />
            ) : (
              <>
                <Table className={staleCls(stale)}>
                  <THead>
                    <tr>
                      <Th>Date</Th>
                      <Th>Movement</Th>
                      <Th>Slab</Th>
                      <Th align="right">Qty</Th>
                      <Th align="right">Amount</Th>
                      <Th>Reference</Th>
                      <Th>Counterparty</Th>
                      <Th>By</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {data.movements.data.map((m) => (
                      <Tr key={m.id}>
                        <Td className="text-xs text-slate-500">{fmtDateTime(m.created_at)}</Td>
                        <Td>
                          <MovementBadge movement={m.movement} qty={m.qty} />
                        </Td>
                        <Td>
                          <SlabChip size="sm" label={m.slab_label} price={m.price} highlight={m.is_highlight} />
                        </Td>
                        <Td align="right" className={cn('font-semibold', m.qty > 0 ? 'text-emerald-700' : m.qty < 0 ? 'text-red-600' : 'text-slate-700')}>
                          {m.qty > 0 ? `+${num(m.qty)}` : m.qty < 0 ? `−${num(Math.abs(m.qty))}` : '0'}
                        </Td>
                        <Td align="right">{inr(m.amount)}</Td>
                        <Td className="font-mono text-xs">
                          {m.ref_no ? (
                            <RefLink refType={m.ref_type} refId={m.ref_id}>
                              {m.ref_no}
                            </RefLink>
                          ) : (
                            '—'
                          )}
                        </Td>
                        <Td>{m.counterparty || '—'}</Td>
                        <Td className="text-xs text-slate-500">{m.created_by_name || '—'}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
                <Pagination page={data.movements.page} pageSize={data.movements.pageSize} total={data.movements.total} onChange={setPage} />
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
