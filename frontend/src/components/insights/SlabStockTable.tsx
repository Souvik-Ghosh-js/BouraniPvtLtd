'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Card, CardHeader, SlabChip, Table, THead, Th, TBody, Tr, Td, EmptyState, cn } from '@/components/ui';
import { inr, num } from '@/lib/format';
import { qs } from '@/lib/api';
import { sortWithinCategory, type StockSlabRow } from '@/lib/insights';
import { Refreshing } from './common';

/**
 * Price-slab stock table for one category. ₹650 (highlight) rows are tinted gold and listed first.
 * Used by /inventory and /ledger/[id].
 */
export default function SlabStockTable({
  title,
  rows,
  locationId,
  showCost,
  viewPieces = true,
  refreshing,
}: {
  refreshing?: boolean;
  title: string;
  rows: StockSlabRow[];
  locationId?: number | '' | null;
  showCost?: boolean;
  viewPieces?: boolean;
}) {
  const sorted = sortWithinCategory(rows);
  const t = sorted.reduce(
    (a, r) => ({
      received: a.received + Number(r.received || 0),
      dispatched: a.dispatched + Number(r.dispatched || 0),
      sold: a.sold + Number(r.sold || 0),
      rc: a.rc + Number(r.returned_by_customer || 0),
      rv: a.rv + Number(r.returned_to_vendor || 0),
      in_stock: a.in_stock + Number(r.in_stock || 0),
      mrp: a.mrp + Number(r.stock_value_mrp || 0),
      cost: a.cost + Number(r.stock_value_cost || 0),
    }),
    { received: 0, dispatched: 0, sold: 0, rc: 0, rv: 0, in_stock: 0, mrp: 0, cost: 0 },
  );

  return (
    <Card padded={false}>
      <div className="px-5 pt-5">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              {title}
              <Refreshing show={refreshing} />
            </span>
          }
          subtitle={`${num(t.in_stock)} pieces in stock · ${inr(t.mrp)} at MRP`}
        />
      </div>
      {sorted.length === 0 ? (
        <EmptyState title="No slabs" />
      ) : (
        <Table className={cn('transition-opacity duration-200', refreshing && 'opacity-60')}>
          <THead>
            <tr>
              <Th>Price slab</Th>
              <Th align="right">Received</Th>
              <Th align="right">Dispatched</Th>
              <Th align="right">Sold</Th>
              <Th align="right">Cust. return</Th>
              <Th align="right">Vendor return</Th>
              <Th align="right">In stock</Th>
              <Th align="right">MRP value</Th>
              {showCost && <Th align="right">Cost value</Th>}
              {viewPieces && <Th align="right" className="no-print"></Th>}
            </tr>
          </THead>
          <TBody>
            {sorted.map((r) => (
              <Tr key={r.price_slab_id} className={cn('group', r.is_highlight && 'bg-gold-50/70 hover:bg-gold-50')}>
                <Td>
                  <SlabChip label={`₹${Number(r.price).toLocaleString('en-IN')}`} price={r.price} highlight={r.is_highlight} />
                </Td>
                <Td align="right">{num(r.received)}</Td>
                <Td align="right">{num(r.dispatched)}</Td>
                <Td align="right">{num(r.sold)}</Td>
                <Td align="right">{num(r.returned_by_customer)}</Td>
                <Td align="right">{num(r.returned_to_vendor)}</Td>
                <Td align="right" className={cn('text-[14.5px] font-bold', r.in_stock > 0 ? 'text-slate-900' : 'text-red-600')}>
                  {num(r.in_stock)}
                </Td>
                <Td align="right">{inr(r.stock_value_mrp)}</Td>
                {showCost && <Td align="right">{inr(r.stock_value_cost)}</Td>}
                {viewPieces && (
                  <Td align="right" className="no-print">
                    <Link
                      href={`/inventory/items${qs({ location_id: locationId || undefined, price_slab_id: r.price_slab_id, status: 'IN_STOCK' })}`}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-700/[0.07]"
                    >
                      View pieces <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </Td>
                )}
              </Tr>
            ))}
            <tr className="bg-[#f8f7f5]">
              <Td className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">Total</Td>
              <Td align="right" className="font-semibold">{num(t.received)}</Td>
              <Td align="right" className="font-semibold">{num(t.dispatched)}</Td>
              <Td align="right" className="font-semibold">{num(t.sold)}</Td>
              <Td align="right" className="font-semibold">{num(t.rc)}</Td>
              <Td align="right" className="font-semibold">{num(t.rv)}</Td>
              <Td align="right" className="text-[14.5px] font-bold text-slate-900">{num(t.in_stock)}</Td>
              <Td align="right" className="font-semibold">{inr(t.mrp)}</Td>
              {showCost && <Td align="right" className="font-semibold">{inr(t.cost)}</Td>}
              {viewPieces && <Td className="no-print" />}
            </tr>
          </TBody>
        </Table>
      )}
    </Card>
  );
}
