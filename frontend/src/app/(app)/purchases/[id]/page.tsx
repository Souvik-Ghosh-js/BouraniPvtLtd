'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { CheckCircle2, Factory, FileText, Tags } from 'lucide-react';
import { Suspense } from 'react';
import RoleGate from '@/components/RoleGate';
import { Button, Card, CardHeader, ErrorBox, PageHeader, SlabChip, Spinner, StatCell, StatStrip, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { BackLink, DetailSkeleton, InfoRow } from '@/components/ops/shared';
import type { PurchaseDetail } from '@/components/ops/types';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, num } from '@/lib/format';

export default function PurchaseDetailPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <Suspense fallback={<DetailSkeleton />}>
        <Detail />
      </Suspense>
    </RoleGate>
  );
}

function Detail() {
  const { id } = useParams<{ id: string }>();
  const created = useSearchParams().get('created') === '1';
  const { data: p, error, isValidating, mutate } = useApi<PurchaseDetail>(id ? `/purchases/${id}` : null);

  if (error && !p) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (!p) return <DetailSkeleton />;

  const sc = p.status_counts ?? { IN_STOCK: 0, SOLD: 0, RETURNED_TO_VENDOR: 0, DAMAGED: 0 };

  return (
    <div>
      <BackLink href="/purchases" label="All purchases" />
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <span className="font-mono">{p.purchase_no}</span>
            {isValidating && <Spinner className="h-4 w-4" />}
          </span>
        }
        subtitle={`Received ${fmtDateTime(p.created_at)}${p.created_by_name ? ` by ${p.created_by_name}` : ''}${p.location?.name ? ` at ${p.location.name}` : ''}`}
        actions={
          <Link href={`/purchases/${p.id}/labels`}>
            <Button icon={<Tags className="h-4 w-4" />}>Print all labels ({num(p.total_qty)})</Button>
          </Link>
        }
      />

      {created && (
        <div className="mb-5 flex animate-scale flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white ring-4 ring-emerald-100">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold text-emerald-900">Stock-in saved — {num(p.total_qty)} pieces tagged</div>
              <div className="text-[13px] text-emerald-800">Print the barcode labels now and stick them on each piece. The large #serial on the label is the backup when there is no scanner.</div>
            </div>
          </div>
          <Link href={`/purchases/${p.id}/labels`}>
            <Button variant="success" size="lg" icon={<Tags className="h-5 w-5" />}>Print labels now</Button>
          </Link>
        </div>
      )}

      <StatStrip>
        <StatCell label="Pieces received" value={num(p.total_qty)} sub={`MRP ${inr(p.total_mrp)}`} />
        <StatCell label={<><Dot c="bg-emerald-500" />In stock</>} value={num(sc.IN_STOCK)} />
        <StatCell label={<><Dot c="bg-blue-500" />Sold</>} value={num(sc.SOLD)} />
        <StatCell label={<><Dot c="bg-violet-500" />Returned to vendor</>} value={num(sc.RETURNED_TO_VENDOR)} />
        <StatCell label={<><Dot c="bg-red-500" />Damaged</>} value={num(sc.DAMAGED)} />
      </StatStrip>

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
          <div className="flex flex-wrap justify-end gap-6 border-t border-slate-200 bg-[#fcfbfa] px-5 py-3.5 text-[13.5px]">
            <span className="text-slate-500">Pieces <b className="ml-1 tabular-nums text-slate-900">{num(p.total_qty)}</b></span>
            <span className="text-slate-500">Cost <b className="ml-1 tabular-nums text-slate-900">{inr(p.total_cost)}</b></span>
            <span className="text-slate-500">MRP value <b className="ml-1 tabular-nums text-brand-800">{inr(p.total_mrp)}</b></span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Factory className="h-4 w-4 text-brand-700" />Vendor</span>} />
            <div className="text-base font-bold text-slate-900">{p.vendor?.name ?? p.vendor_name}</div>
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
            <CardHeader title={<span className="flex items-center gap-2"><FileText className="h-4 w-4 text-brand-700" />Invoice</span>} />
            <div className="-my-2 divide-y divide-slate-100">
              <InfoRow label="Vendor invoice no.">{p.vendor_invoice_no || '—'}</InfoRow>
              <InfoRow label="Invoice date">{fmtDate(p.invoice_date)}</InfoRow>
              <InfoRow label="Received at">{p.location?.name ?? p.location_name ?? '—'}</InfoRow>
            </div>
            {p.notes && <p className="mt-4 whitespace-pre-line rounded-lg border border-slate-100 bg-slate-50 p-3 text-[13px] text-slate-600">{p.notes}</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Dot({ c }: { c: string }) {
  return <span className={`mr-0.5 inline-block h-1.5 w-1.5 rounded-full ${c}`} />;
}
