'use client';

import { useParams } from 'next/navigation';
import { ArrowRight, Printer } from 'lucide-react';
import Barcode from '@/components/Barcode';
import { Button, ErrorBox, PageHeader, Spinner, StatCell, StatStrip } from '@/components/ui';
import { AddressBlock, BackLink, DocHeader, DocSkeleton, HighlightStar, Signatures } from '@/components/ops/shared';
import type { TransferDetail } from '@/components/ops/types';
import { slabSort } from '@/components/ops/utils';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, inr, num } from '@/lib/format';

const PRINT_CSS = `@media print { @page { size: A4; margin: 10mm; } .doc-sheet { box-shadow: none !important; border: 0 !important; padding: 0 !important; max-width: none !important; } }`;

export default function TransferDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: t, error, isValidating, mutate } = useApi<TransferDetail>(id ? `/transfers/${id}` : null);

  if (error && !t) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (!t) return <DocSkeleton />;

  const slabs = [...(t.slab_summary ?? [])].sort(slabSort);
  const items = [...(t.items ?? [])].sort((a, b) => a.serial - b.serial);

  return (
    <div>
      <style>{PRINT_CSS}</style>
      <div className="no-print">
        <BackLink href="/transfers" label="All challans" />
        <PageHeader
          title={
            <span className="flex items-center gap-3">
              <span className="font-mono">{t.challan_no}</span>
              {isValidating && <Spinner className="h-4 w-4" />}
            </span>
          }
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <b className="font-semibold text-slate-700">{t.from_location_name}</b>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <b className="font-semibold text-slate-700">{t.to_location_name}</b>
              <span className="text-slate-400">·</span> {fmtDateTime(t.created_at)}
            </span>
          }
          actions={
            <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Print challan
            </Button>
          }
        />
        <StatStrip>
          <StatCell label="Pieces" value={num(t.total_qty)} />
          <StatCell label="MRP value" value={<span className="text-brand-800">{inr(t.total_mrp)}</span>} />
          {slabs.map((s) => (
            <StatCell key={s.price_slab_id} label={s.slab_label} value={`× ${num(s.qty)}`} sub={inr(s.amount)} highlight={s.is_highlight} />
          ))}
        </StatStrip>
      </div>

      <div className="doc-sheet mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white p-8 text-slate-900 shadow-card">
        <DocHeader
          title="Delivery Challan"
          docNo={t.challan_no}
          date={fmtDateTime(t.created_at)}
          right={<div className="mt-2 flex justify-end"><Barcode value={t.challan_no} height={28} width={1.1} fontSize={9} displayValue={false} /></div>}
        />

        <div className="mt-4 grid grid-cols-2 gap-4">
          <AddressBlock title="From (consignor)" loc={t.from_location ?? { name: t.from_location_name }} />
          <AddressBlock title="To (consignee)" loc={t.to_location ?? { name: t.to_location_name }} />
        </div>

        <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
          <span><span className="text-slate-500">Vehicle no:</span> <b className="font-mono">{t.vehicle_no || '—'}</b></span>
          <span><span className="text-slate-500">Prepared by:</span> <b>{t.created_by_name || '—'}</b></span>
          <span><span className="text-slate-500">Total pieces:</span> <b>{num(t.total_qty)}</b></span>
        </div>

        <h3 className="mb-2 mt-5 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Slab summary</h3>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-slate-900 text-left text-xs uppercase tracking-wide">
              <th className="py-1.5 pr-2">#</th>
              <th className="py-1.5 pr-2">Price slab</th>
              <th className="py-1.5 pr-2 text-right">MRP</th>
              <th className="py-1.5 pr-2 text-right">Qty</th>
              <th className="py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {slabs.map((s, i) => (
              <tr key={s.price_slab_id} className={s.is_highlight ? 'border-b border-slate-200 bg-gold-50 font-semibold' : 'border-b border-slate-200'}>
                <td className="py-1.5 pr-2 text-slate-500">{i + 1}</td>
                <td className="py-1.5 pr-2"><HighlightStar on={s.is_highlight} /> {s.slab_label}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{inr(s.price)}</td>
                <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">{num(s.qty)}</td>
                <td className="py-1.5 text-right tabular-nums">{inr(s.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-900 font-bold">
              <td colSpan={3} className="py-2">Total</td>
              <td className="py-2 pr-2 text-right tabular-nums">{num(t.total_qty)}</td>
              <td className="py-2 text-right tabular-nums">{inr(t.total_mrp)}</td>
            </tr>
          </tfoot>
        </table>

        <h3 className="mb-2 mt-6 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Piece list ({num(items.length)})</h3>
        <div className="grid grid-cols-2 gap-x-4 border-t border-slate-300 text-[10.5px] leading-tight sm:grid-cols-4">
          {items.map((it) => (
            <div key={it.item_id} className="flex justify-between gap-1 border-b border-slate-100 py-[3px] font-mono">
              <span className="font-bold">#{it.serial}</span>
              <span className="text-slate-500">{it.barcode}</span>
              <span>{Number(it.mrp).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>

        {t.notes && (
          <div className="mt-4 rounded border border-slate-300 p-2 text-xs">
            <b>Notes:</b> {t.notes}
          </div>
        )}

        <p className="mt-6 text-[11px] text-slate-500">
          {t.is_wholesale
            ? 'Wholesale buyer dispatch — goods have exited company on-hand inventory.'
            : 'Received the above goods in good condition. Any shortage must be reported within 24 hours of receipt.'}
        </p>
        <Signatures labels={['Dispatched by', 'Driver / Transporter', 'Received by (sign & stamp)']} />
      </div>
    </div>
  );
}
