'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { CheckCircle2, Factory, PackagePlus, Tags } from 'lucide-react';
import { Suspense } from 'react';
import RoleGate from '@/components/RoleGate';
import { Button, Card, CardHeader, ErrorBox, LoadingBlock, PageHeader, SlabChip, StatCard, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { BackLink, InfoRow } from '@/components/ops/shared';
import type { PurchaseDetail } from '@/components/ops/types';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, num } from '@/lib/format';

export default function PurchaseDetailPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <Suspense fallback={<LoadingBlock />}>
        <Detail />
      </Suspense>
    </RoleGate>
  );
}

function Detail() {
  const { id } = useParams<{ id: string }>();
  const created = useSearchParams().get('created') === '1';
  const { data: p, error, isLoading, mutate } = useApi<PurchaseDetail>(id ? `/purchases/${id}` : null);

  if (error) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (isLoading || !p) return <LoadingBlock />;

  const sc = p.status_counts ?? { IN_STOCK: 0, SOLD: 0, RETURNED_TO_VENDOR: 0, DAMAGED: 0 };

  return (
    <div>
      <BackLink href="/purchases" label="All purchases" />
      <PageHeader
        title={<span className="font-mono">{p.purchase_no}</span>}
        subtitle={`Received ${fmtDateTime(p.created_at)}${p.created_by_name ? ` by ${p.created_by_name}` : ''}${p.location?.name ? ` at ${p.location.name}` : ''}`}
        icon={<PackagePlus className="h-5 w-5" />}
        actions={
          <Link href={`/purchases/${p.id}/labels`}>
            <Button icon={<Tags className="h-4 w-4" />}>Print all labels ({num(p.total_qty)})</Button>
          </Link>
        }
      />

      {created && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <div>
              <div className="font-semibold text-emerald-900">Stock-in saved — {num(p.total_qty)} pieces tagged</div>
              <div className="text-sm text-emerald-800">Print the barcode labels now and stick them on each piece. The large #serial on the label is the backup when there is no scanner.</div>
            </div>
          </div>
          <Link href={`/purchases/${p.id}/labels`}>
            <Button variant="success" size="lg" icon={<Tags className="h-5 w-5" />}>Print labels now</Button>
          </Link>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="In stock" value={num(sc.IN_STOCK)} tone="green" />
        <StatCard label="Sold" value={num(sc.SOLD)} tone="blue" />
        <StatCard label="Returned to vendor" value={num(sc.RETURNED_TO_VENDOR)} tone="slate" />
        <StatCard label="Damaged" value={num(sc.DAMAGED)} tone="brand" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card padded={false} className="lg:col-span-2">
          <div className="px-5 pt-5">
            <CardHeader title="Lines" subtitle={`${p.lines.length} line(s) · ${num(p.total_qty)} pieces`} />
          </div>
          <Table>
            <THead>
              <tr>
                <Th>Slab</Th>
                <Th align="right">Qty</Th>
                <Th align="right">Unit cost</Th>
                <Th align="right">Cost</Th>
                <Th>Serial range</Th>
                <Th>Design / colour</Th>
                <Th />
              </tr>
            </THead>
            <TBody>
              {p.lines.map((l) => (
                <Tr key={l.id} className={l.is_highlight ? 'bg-gold-50/50' : ''}>
                  <Td><SlabChip size="sm" label={l.slab_label} price={l.price} highlight={l.is_highlight} /></Td>
                  <Td align="right" className="font-semibold">{num(l.qty)}</Td>
                  <Td align="right">{inr(l.unit_cost, true)}</Td>
                  <Td align="right">{l.unit_cost == null ? '—' : inr(l.qty * l.unit_cost)}</Td>
                  <Td className="font-mono text-xs">
                    #{l.first_serial}
                    {l.last_serial !== l.first_serial && <> – #{l.last_serial}</>}
                  </Td>
                  <Td className="text-xs text-slate-500">
                    {[l.design_ref, l.color].filter(Boolean).join(' · ') || '—'}
                    {l.description && <div className="max-w-[220px] truncate">{l.description}</div>}
                  </Td>
                  <Td align="right">
                    <Link href={`/purchases/${p.id}/labels?line_id=${l.id}`}>
                      <Button size="sm" variant="outline" icon={<Tags className="h-3.5 w-3.5" />}>Labels</Button>
                    </Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <div className="flex flex-wrap justify-end gap-6 border-t border-slate-100 px-5 py-4 text-sm">
            <span className="text-slate-500">Pieces <b className="ml-1 tabular-nums text-slate-900">{num(p.total_qty)}</b></span>
            <span className="text-slate-500">Cost <b className="ml-1 tabular-nums text-slate-900">{inr(p.total_cost)}</b></span>
            <span className="text-slate-500">MRP value <b className="ml-1 tabular-nums text-brand-800">{inr(p.total_mrp)}</b></span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Factory className="h-4 w-4 text-brand-600" />Vendor</span>} />
            <div className="text-lg font-semibold text-slate-900">{p.vendor?.name ?? p.vendor_name}</div>
            {p.vendor?.code && <div className="font-mono text-xs text-slate-500">{p.vendor.code}</div>}
            <div className="mt-3 divide-y divide-slate-100">
              <InfoRow label="Contact">{p.vendor?.contact_person || '—'}</InfoRow>
              <InfoRow label="Phone">{p.vendor?.phone || '—'}</InfoRow>
              <InfoRow label="City">{p.vendor?.city || '—'}</InfoRow>
              <InfoRow label="GSTIN">{p.vendor?.gstin || '—'}</InfoRow>
              <InfoRow label="Exchange window">{p.vendor ? `${p.vendor.exchange_window_days} days` : '—'}</InfoRow>
            </div>
          </Card>
          <Card>
            <CardHeader title="Invoice" />
            <div className="divide-y divide-slate-100">
              <InfoRow label="Vendor invoice no.">{p.vendor_invoice_no || '—'}</InfoRow>
              <InfoRow label="Invoice date">{fmtDate(p.invoice_date)}</InfoRow>
              <InfoRow label="Received at">{p.location?.name ?? p.location_name ?? '—'}</InfoRow>
            </div>
            {p.notes && <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{p.notes}</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
