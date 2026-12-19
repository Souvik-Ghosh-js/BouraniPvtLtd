'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Pencil, Phone, Mail, PackagePlus } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import VendorFormModal from '@/components/admin/VendorFormModal';
import { CardTableSkeleton, KV, StatStripSkeleton } from '@/components/insights/common';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, PageHeader, Skeleton, StatCell, StatStrip, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate, inr, num } from '@/lib/format';
import type { Vendor } from '@/lib/types';

interface VendorDetail extends Vendor {
  stats: { total_purchased: number; in_stock: number; sold: number; returned: number; stock_cost_value: number };
  purchases: { id: number; purchase_no: string; vendor_invoice_no?: string | null; total_qty: number; total_cost: number; created_at: string }[];
}

export default function VendorDetailPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <VendorDetailInner />
    </RoleGate>
  );
}

function VendorDetailInner() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const { data: v, error, mutate } = useApi<VendorDetail>(id ? `/vendors/${id}` : null);

  const back = (
    <Link href="/vendors" className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-slate-500 transition hover:text-brand-700">
      <ArrowLeft className="h-4 w-4" /> All vendors
    </Link>
  );

  if (error && !v)
    return (
      <div>
        {back}
        <ErrorBox error={error} onRetry={() => mutate()} />
      </div>
    );
  // keepPreviousData may hand us the previously viewed vendor while this one loads
  if (!v || String(v.id) !== String(id))
    return (
      <div>
        {back}
        <div className="mb-7 space-y-2.5">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-56" />
        </div>
        <StatStripSkeleton cells={5} />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <Skeleton className="mb-4 h-4 w-32" />
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex justify-between gap-4">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3.5 w-32" />
              </div>
            ))}
          </div>
          <div className="lg:col-span-2">
            <CardTableSkeleton rows={8} cols={5} />
          </div>
        </div>
      </div>
    );

  const s = v.stats ?? { total_purchased: 0, in_stock: 0, sold: 0, returned: 0, stock_cost_value: 0 };

  return (
    <div>
      {back}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {v.name}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-500">{v.code}</span>
            {!v.is_active && <Badge>Inactive</Badge>}
          </span>
        }
        subtitle={`Exchange window: ${v.exchange_window_days} days from stock-in`}
        actions={
          <>
            {hasRole('ADMIN', 'WAREHOUSE') && (
              <Link href="/purchases/new">
                <Button variant="outline" icon={<PackagePlus className="h-4 w-4" />}>
                  New stock-in
                </Button>
              </Link>
            )}
            <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEditOpen(true)}>
              Edit vendor
            </Button>
          </>
        }
      />

      <StatStrip>
        <StatCell label="Total purchased" value={num(s.total_purchased)} sub="pieces received" />
        <StatCell label="In stock" value={num(s.in_stock)} sub="unsold, across network" />
        <StatCell label="Sold" value={num(s.sold)} sub={s.total_purchased ? `${Math.round((s.sold / s.total_purchased) * 100)}% sell-through` : undefined} />
        <StatCell label="Returned to vendor" value={num(s.returned)} sub="exchanged / sent back" />
        <StatCell label="Stock cost value" value={inr(s.stock_cost_value)} sub="at purchase cost" />
      </StatStrip>

      <div className="grid animate-fade grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader title="Vendor details" />
          <div className="divide-y divide-slate-100">
            <KV label="Contact person">{v.contact_person || '—'}</KV>
            <KV label="Phone">
              {v.phone ? (
                <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                  <Phone className="h-3.5 w-3.5" /> {v.phone}
                </a>
              ) : (
                '—'
              )}
            </KV>
            <KV label="Email">
              {v.email ? (
                <a href={`mailto:${v.email}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                  <Mail className="h-3.5 w-3.5" /> {v.email}
                </a>
              ) : (
                '—'
              )}
            </KV>
            <KV label="GSTIN">
              <span className="font-mono">{v.gstin || '—'}</span>
            </KV>
            <KV label="City">{v.city || '—'}</KV>
            <KV label="Address">
              <span className="whitespace-pre-line">{v.address || '—'}</span>
            </KV>
            <KV label="Exchange window">{v.exchange_window_days} days</KV>
            {v.notes && (
              <div className="pt-3 text-[13.5px]">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Notes</div>
                <p className="whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{v.notes}</p>
              </div>
            )}
          </div>
        </Card>

        <Card padded={false} className="lg:col-span-2">
          <div className="px-5 pt-5">
            <CardHeader title="Recent purchases" subtitle="Last 20 stock-in entries from this vendor" />
          </div>
          {!v.purchases?.length ? (
            <EmptyState title="No purchases yet" description="Stock-in entries from this vendor will appear here." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>Purchase no</Th>
                  <Th>Vendor invoice</Th>
                  <Th>Date</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Cost</Th>
                </tr>
              </THead>
              <TBody>
                {v.purchases.map((p) => (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`/purchases/${p.id}`} className="font-mono text-[13px] font-semibold text-brand-700 hover:underline">
                        {p.purchase_no}
                      </Link>
                    </Td>
                    <Td>{p.vendor_invoice_no || <span className="text-slate-400">—</span>}</Td>
                    <Td>{fmtDate(p.created_at)}</Td>
                    <Td align="right">{num(p.total_qty)}</Td>
                    <Td align="right" className="font-semibold text-slate-900">
                      {inr(p.total_cost)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>

      <VendorFormModal open={editOpen} vendor={v} onClose={() => setEditOpen(false)} onSaved={() => mutate()} />
    </div>
  );
}
