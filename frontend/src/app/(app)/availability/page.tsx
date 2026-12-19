'use client';

import { Fragment, useMemo, useState } from 'react';
import { Network, Star } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi, LIVE_REFRESH } from '@/lib/hooks';
import { num, LOCATION_TYPE_LABEL } from '@/lib/format';
import { sortWithinCategory, type Availability } from '@/lib/insights';
import { Card, EmptyState, ErrorBox, LoadingBlock, PageHeader, Select, Table, THead, Th, TBody, Tr, Td, Toggle, cn } from '@/components/ui';

const TYPE_ORDER: Record<string, number> = { WAREHOUSE: 0, COMPANY_STORE: 1, FRANCHISE: 2, WHOLESALE: 3 };

/** Heat shading for a cell relative to the row max (single maroon hue, light→dark). */
function heat(qty: number, max: number) {
  if (qty <= 0 || max <= 0) return '';
  const r = qty / max;
  if (r > 0.75) return 'bg-brand-200 text-brand-950 font-semibold';
  if (r > 0.5) return 'bg-brand-100 text-brand-900 font-semibold';
  if (r > 0.25) return 'bg-brand-50 text-brand-900';
  return 'bg-brand-50/50 text-slate-800';
}

export default function AvailabilityPage() {
  const { user } = useAuth();
  const myLoc = user?.location_id ?? null;
  const [category, setCategory] = useState<'' | 'S' | 'C'>('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const { data, error, isLoading, mutate } = useApi<Availability>('/stock/availability', undefined, { refreshInterval: LIVE_REFRESH });

  const locations = useMemo(
    () => {
      // warehouse(s) first, then the user's own location, then other stores by type
      const rank = (l: { id: number; type: string }) => (l.type === 'WAREHOUSE' ? 0 : l.id === myLoc ? 1 : 2 + (TYPE_ORDER[l.type] ?? 9));
      return [...(data?.locations ?? [])].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    },
    [data, myLoc],
  );
  const myIsStore = !!myLoc && locations.some((l) => l.id === myLoc && l.type !== 'WAREHOUSE');

  const groups = useMemo(() => {
    const slabs = (data?.slabs ?? []).filter((s) => (!category || s.category_code === category) && (!onlyMissing || !myLoc || Number(s.by_location[String(myLoc)] || 0) === 0));
    return (['S', 'C'] as const)
      .map((c) => ({ code: c, name: c === 'S' ? 'Sarees' : 'Churidars', rows: sortWithinCategory(slabs.filter((s) => s.category_code === c)) }))
      .filter((g) => g.rows.length);
  }, [data, category, onlyMissing, myLoc]);

  const colTotals = useMemo(() => {
    const t: Record<number, number> = {};
    groups.forEach((g) => g.rows.forEach((r) => locations.forEach((l) => (t[l.id] = (t[l.id] ?? 0) + Number(r.by_location[String(l.id)] || 0)))));
    return t;
  }, [groups, locations]);

  return (
    <div>
      <PageHeader
        icon={<Network className="h-5 w-5" />}
        title="Branch Availability"
        subtitle="Out of stock here? See which branch or the warehouse has the price slab right now."
        actions={
          <>
            <Select value={category} onChange={(e) => setCategory(e.target.value as '' | 'S' | 'C')} className="w-40">
              <option value="">All categories</option>
              <option value="S">Sarees</option>
              <option value="C">Churidars</option>
            </Select>
            {myLoc && <Toggle checked={onlyMissing} onChange={setOnlyMissing} label="Only slabs out of stock at my location" />}
          </>
        }
      />

      <Card padded={false}>
        {error ? (
          <div className="p-5">
            <ErrorBox error={error} onRetry={() => mutate()} />
          </div>
        ) : isLoading || !data ? (
          <LoadingBlock />
        ) : !groups.length ? (
          <EmptyState title={onlyMissing ? 'Nothing is out of stock at your location' : 'No slabs to show'} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th className="sticky left-0 z-10 bg-slate-50">Price slab</Th>
                {locations.map((l) => (
                  <Th key={l.id} align="center" className={cn(l.id === myLoc && 'bg-brand-50 text-brand-800')}>
                    <div className="normal-case tracking-normal">
                      <div className="text-xs font-semibold text-slate-800">{l.name}</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        {l.id === myLoc ? 'Your location' : LOCATION_TYPE_LABEL[l.type] ?? l.type}
                      </div>
                    </div>
                  </Th>
                ))}
                <Th align="right">Total</Th>
              </tr>
            </THead>
            <TBody>
              {groups.map((g) => (
                <Fragment key={g.code}>
                  <tr className="bg-slate-50/70">
                    <td colSpan={locations.length + 2} className="sticky left-0 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {g.name}
                    </td>
                  </tr>
                  {g.rows.map((r) => {
                    const max = Math.max(0, ...locations.map((l) => Number(r.by_location[String(l.id)] || 0)));
                    return (
                      <Tr key={r.price_slab_id} className={cn(r.is_highlight && 'bg-gold-50/70')}>
                        <Td className={cn('sticky left-0 z-10', r.is_highlight ? 'bg-gold-50' : 'bg-white')}>
                          <span className={cn('inline-flex items-center gap-1 font-semibold tabular-nums', r.is_highlight ? 'text-gold-800' : 'text-slate-900')}>
                            {r.is_highlight && <Star className="h-3.5 w-3.5 text-gold-500" fill="currentColor" />}₹{Number(r.price).toLocaleString('en-IN')}
                          </span>
                        </Td>
                        {locations.map((l) => {
                          const q = Number(r.by_location[String(l.id)] || 0);
                          const isStoreCol = l.type !== 'WAREHOUSE';
                          return (
                            <Td key={l.id} align="center" className={cn('tabular-nums', l.id === myLoc && 'ring-1 ring-inset ring-brand-200', heat(q, max))}>
                              {q > 0 ? num(q) : <span className={isStoreCol ? 'text-red-400' : 'text-slate-300'}>—</span>}
                            </Td>
                          );
                        })}
                        <Td align="right" className="font-bold text-slate-900">
                          {num(r.total)}
                        </Td>
                      </Tr>
                    );
                  })}
                </Fragment>
              ))}
              <tr className="bg-slate-50 font-semibold">
                <Td className="sticky left-0 z-10 bg-slate-50 font-semibold text-slate-900">Total pieces</Td>
                {locations.map((l) => (
                  <Td key={l.id} align="center" className="font-semibold text-slate-900">
                    {num(colTotals[l.id] ?? 0)}
                  </Td>
                ))}
                <Td align="right" className="font-bold text-slate-900">
                  {num(Object.values(colTotals).reduce((a, b) => a + b, 0))}
                </Td>
              </tr>
            </TBody>
          </Table>
        )}
      </Card>
      {data && (
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded bg-brand-50/50 ring-1 ring-slate-200" /> few
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded bg-brand-200" /> most in row
          </span>
          <span>
            <span className="text-red-400">—</span> out of stock at a store
          </span>
          {myIsStore && <span>Your location column is outlined.</span>}
        </div>
      )}
    </div>
  );
}
