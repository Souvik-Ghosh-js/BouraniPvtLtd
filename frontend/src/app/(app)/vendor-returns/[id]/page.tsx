'use client';

import { useParams } from 'next/navigation';
import { Printer } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { Button, ErrorBox, PageHeader, Spinner, StatCell, StatStrip, StatusBadge } from '@/components/ui';
import { BackLink, DocHeader, DocSkeleton, Signatures } from '@/components/ops/shared';
import type { VendorReturnDetail } from '@/components/ops/types';
import { useApi, useMeta } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, num } from '@/lib/format';

const PRINT_CSS = `@media print { @page { size: A4; margin: 10mm; } .doc-sheet { box-shadow: none !important; border: 0 !important; padding: 0 !important; max-width: none !important; } }`;

export default function VendorReturnDetailPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <Detail />
    </RoleGate>
  );
}

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { slabs } = useMeta();
  const { data: vr, error, isValidating, mutate } = useApi<VendorReturnDetail>(id ? `/vendor-returns/${id}` : null);

  if (error && !vr) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (!vr) return <DocSkeleton />;

  const items = [...(vr.items ?? [])].sort((a, b) => a.serial - b.serial);
  const bySlab = items.reduce<Record<string, { qty: number; cost: number }>>((acc, it) => {
    const r = (acc[it.slab_label] ??= { qty: 0, cost: 0 });
    r.qty += 1;
    r.cost += Number(it.unit_cost) || 0;
    return acc;
  }, {});
  const v = vr.vendor;

  return (
    <div>
      <style>{PRINT_CSS}</style>
      <div className="no-print">
        <BackLink href="/vendor-returns" label="All vendor returns" />
        <PageHeader
          title={
            <span className="flex items-center gap-3">
              <span className="font-mono">{vr.return_no}</span>
              <StatusBadge status={vr.type} />
              {isValidating && <Spinner className="h-4 w-4" />}
            </span>
          }
          subtitle={`${vr.vendor_name} · ${num(vr.total_qty)} pcs · ${fmtDateTime(vr.created_at)}`}
          actions={
            <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Print return note
            </Button>
          }
        />
        <StatStrip>
          <StatCell label="Pieces" value={num(vr.total_qty)} />
          <StatCell label="Cost value" value={<span className="text-brand-800">{inr(vr.total_cost, true)}</span>} />
          {Object.entries(bySlab).map(([label, r]) => (
            <StatCell key={label} label={label} value={`× ${num(r.qty)}`} sub={inr(r.cost, true)} highlight={slabs.some((x) => x.label === label && x.is_highlight)} />
          ))}
        </StatStrip>
      </div>

      <div className="doc-sheet mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white p-8 text-slate-900 shadow-card">
        <DocHeader title={vr.type === 'EXCHANGE' ? 'Goods Exchange Note' : 'Goods Return Note'} docNo={vr.return_no} date={fmtDateTime(vr.created_at)} />

        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Vendor</div>
            <div className="font-semibold">{v?.name ?? vr.vendor_name} {v?.code && <span className="font-mono text-xs text-slate-500">({v.code})</span>}</div>
            {v?.contact_person && <div className="text-xs text-slate-600">{v.contact_person}</div>}
            {(v?.address || v?.city) && <div className="text-xs text-slate-600">{[v?.address, v?.city].filter(Boolean).join(', ')}</div>}
            {v?.phone && <div className="text-xs text-slate-600">Ph: {v.phone}</div>}
            {v?.gstin && <div className="text-xs text-slate-600">GSTIN: {v.gstin}</div>}
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Details</div>
            <div className="flex justify-between"><span className="text-slate-500">Type</span><b>{vr.type === 'EXCHANGE' ? 'Exchange' : 'Return'}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Dispatched from</span><b>{vr.location_name || '—'}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Prepared by</span><b>{vr.created_by_name || '—'}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Pieces</span><b>{num(vr.total_qty)}</b></div>
          </div>
        </div>

        <h3 className="mb-2 mt-5 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Summary</h3>
        <div className="flex flex-wrap gap-2 text-sm">
          {Object.entries(bySlab).map(([label, r]) => (
            <span key={label} className="rounded border border-slate-300 px-2 py-1">
              {label}: <b>{r.qty}</b>
            </span>
          ))}
        </div>

        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-slate-900 text-left text-xs uppercase tracking-wide">
              <th className="py-1.5 pr-2">#</th>
              <th className="py-1.5 pr-2">Serial</th>
              <th className="py-1.5 pr-2">Barcode</th>
              <th className="py-1.5 pr-2">Slab</th>
              <th className="py-1.5 pr-2">Purchase</th>
              <th className="py-1.5 pr-2">Received</th>
              <th className="py-1.5 text-right">Cost</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={it.item_id} className="border-b border-slate-200">
                <td className="py-1 pr-2 text-slate-500">{i + 1}</td>
                <td className="py-1 pr-2 font-mono font-bold">#{it.serial}</td>
                <td className="py-1 pr-2 font-mono text-xs">{it.barcode}</td>
                <td className="py-1 pr-2">{it.slab_label}</td>
                <td className="py-1 pr-2 font-mono text-xs">{it.purchase_no}</td>
                <td className="py-1 pr-2 text-xs">{fmtDate(it.received_at)}</td>
                <td className="py-1 text-right tabular-nums">{inr(it.unit_cost, true)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-900 font-bold">
              <td colSpan={6} className="py-2">Total ({num(vr.total_qty)} pcs)</td>
              <td className="py-2 text-right tabular-nums">{inr(vr.total_cost, true)}</td>
            </tr>
          </tfoot>
        </table>

        {vr.notes && (
          <div className="mt-4 rounded border border-slate-300 p-2 text-xs">
            <b>Notes:</b> {vr.notes}
          </div>
        )}

        <p className="mt-6 text-[11px] text-slate-500">
          {vr.type === 'EXCHANGE' ? 'The above goods are sent for exchange against fresh stock of equivalent value.' : 'The above goods are returned; please issue a debit/credit note for the cost value.'}
        </p>
        <Signatures labels={['Prepared by', 'Vendor / Carrier', 'Authorised signatory']} />
      </div>
    </div>
  );
}
