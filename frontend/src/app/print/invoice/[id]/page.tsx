'use client';

import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import Barcode from '@/components/Barcode';
import type { SaleDetail } from '@/components/ops/types';
import { api, errMsg } from '@/lib/api';
import { fmtDateTime, inr, PAYMENT_LABEL } from '@/lib/format';

const PRINT_CSS = `
@page { size: 80mm auto; margin: 4mm; }
@media print {
  html, body { background: #fff !important; }
  .receipt { box-shadow: none !important; margin: 0 !important; width: 72mm !important; padding: 0 !important; }
}
.receipt { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #000; }
.receipt .dash { border-top: 1px dashed #000; margin: 6px 0; }
`;

const money = (n: number | string) => Number(n).toFixed(2);

export default function PrintInvoicePage() {
  const { id } = useParams<{ id: string }>();
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [error, setError] = useState('');
  const printed = useRef(false);

  useEffect(() => {
    if (!id) return;
    api
      .get<SaleDetail>(`/sales/${id}`)
      .then(setSale)
      .catch((e) => setError(errMsg(e)));
  }, [id]);

  useEffect(() => {
    if (!sale || printed.current) return;
    printed.current = true;
    const t = setTimeout(() => window.print(), 500);
    return () => clearTimeout(t);
  }, [sale]);

  if (error) return <div className="p-6 text-center text-sm text-red-600">{error}</div>;
  if (!sale)
    return (
      <div className="min-h-screen bg-slate-100 py-6" role="status" aria-label="Loading invoice">
        <div className="mx-auto w-[80mm] space-y-2.5 rounded-sm bg-white px-[4mm] py-[5mm] shadow-lift">
          <div className="skeleton mx-auto h-4 w-40" />
          <div className="skeleton mx-auto h-3 w-28" />
          <div className="skeleton mx-auto mb-4 h-3 w-48" />
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex justify-between gap-4">
              <div className="skeleton h-3 w-1/2" />
              <div className="skeleton h-3 w-1/5" />
            </div>
          ))}
          <div className="skeleton mx-auto mt-4 h-10 w-44" />
        </div>
      </div>
    );

  const c = sale.company ?? {};
  const loc = sale.location;

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{PRINT_CSS}</style>
      <div className="no-print mx-auto mb-4 flex w-[80mm] gap-2">
        <button onClick={() => window.print()} className="flex-1 rounded-full bg-brand-700 px-4 py-2 text-[13px] font-semibold text-white shadow-brand transition hover:bg-brand-800 active:scale-[0.97]">
          Print receipt
        </button>
        <button onClick={() => window.close()} className="rounded-full border-[1.5px] border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.97]">
          Close
        </button>
      </div>

      <div className="receipt mx-auto w-[80mm] bg-white px-[4mm] py-[5mm] text-[11px] leading-snug shadow-lift">
        <div className="text-center">
          <div className="text-[16px] font-bold uppercase tracking-wide">{c.company_name || 'Bourani Pvt. Ltd.'}</div>
          {loc?.name && <div className="text-[12px] font-semibold">{loc.name}</div>}
          {loc?.address || loc?.city ? <div>{[loc?.address, loc?.city].filter(Boolean).join(', ')}</div> : c.company_address ? <div className="whitespace-pre-line">{c.company_address}</div> : null}
          {(loc?.phone || c.company_phone) && <div>Ph: {loc?.phone || c.company_phone}</div>}
          {(loc?.gstin || c.company_gstin) && <div>GSTIN: {loc?.gstin || c.company_gstin}</div>}
        </div>

        <div className="dash" />
        <div className="text-center text-[12px] font-bold tracking-widest">{sale.status === 'CANCELLED' ? '*** CANCELLED ***' : 'INVOICE'}</div>
        <div className="dash" />

        <Row l="Bill No" r={<b>{sale.invoice_no}</b>} />
        <Row l="Date" r={fmtDateTime(sale.created_at)} />
        {sale.created_by_name && <Row l="Cashier" r={sale.created_by_name} />}
        {(sale.customer_name || sale.customer_phone) && <Row l="Customer" r={[sale.customer_name, sale.customer_phone].filter(Boolean).join(' · ')} />}

        <div className="dash" />
        <Row l={<b>Item</b>} r={<b>Amount</b>} />
        <div className="dash" />
        {sale.items.map((it) => (
          <div key={it.id} className="mb-1">
            <Row
              l={
                <>
                  {it.is_highlight ? '★ ' : ''}
                  {it.slab_label}
                  {it.returned ? ' (RETURNED)' : ''}
                </>
              }
              r={money(it.price)}
            />
            <div className="text-[10px]">
              #{it.serial} · {it.barcode}
            </div>
          </div>
        ))}
        <div className="dash" />
        <Row l="Items" r={sale.items.length} />
        <Row l="Gross" r={money(sale.gross_amount)} />
        {Number(sale.discount_amount) > 0 && <Row l="Discount" r={`-${money(sale.discount_amount)}`} />}
        <div className="dash" />
        <div className="flex justify-between text-[15px] font-bold">
          <span>NET</span>
          <span className="tabular-nums">{inr(sale.net_amount, true)}</span>
        </div>
        <div className="dash" />
        {sale.payments.map((p, i) => (
          <Row key={i} l={`${PAYMENT_LABEL[p.mode] ?? p.mode}${p.credit_note_code ? ` ${p.credit_note_code}` : p.reference ? ` (${p.reference})` : ''}`} r={money(p.amount)} />
        ))}
        {sale.payments.length > 0 && <div className="dash" />}

        <div className="mt-2 flex justify-center">
          <Barcode value={sale.invoice_no} height={34} width={1.1} fontSize={10} className="max-w-full" />
        </div>
        <div className="mt-2 whitespace-pre-line text-center text-[10px]">{c.invoice_footer || 'Thank you for shopping with us!'}</div>
        <div className="mt-1 text-center text-[10px]">Prices inclusive of all taxes</div>
      </div>
    </div>
  );
}

function Row({ l, r }: { l: React.ReactNode; r: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{l}</span>
      <span className="text-right tabular-nums">{r}</span>
    </div>
  );
}
