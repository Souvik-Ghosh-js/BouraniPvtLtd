'use client';

import { useParams } from 'next/navigation';
import { Ban, Download, MessageCircle, Printer, Undo2, TicketPercent, Store, User as UserIcon, Wallet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, CardHeader, cn, ErrorBox, Field, Input, Modal, PageHeader, SlabChip, Spinner, StatCell, StatStrip, StatusBadge, Table, TBody, Td, Textarea, Th, THead, Tr } from '@/components/ui';
import { BackLink, CopyButton, DetailSkeleton, InfoRow } from '@/components/ops/shared';
import type { ReturnResult, SaleDetail } from '@/components/ops/types';
import { api, errMsg, openAuthedFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, PAYMENT_LABEL } from '@/lib/format';

export default function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const { data: sale, error, isValidating, mutate } = useApi<SaleDetail>(id ? `/sales/${id}` : null);
  const [retOpen, setRetOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  if (error && !sale) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (!sale) return <DetailSkeleton />;

  const cancelled = sale.status === 'CANCELLED';
  const returnable = sale.items.filter((i) => !i.returned);
  const returnedCount = sale.items.length - returnable.length;
  const paidVia = Array.from(new Set(sale.payments.map((p) => PAYMENT_LABEL[p.mode] ?? p.mode))).join(' + ');

  const whatsapp = async () => {
    if (waBusy) return;
    setWaBusy(true);
    try {
      const r = await api.post<{ sent: boolean; error?: string; whatsapp_link?: string }>(`/sales/${sale.id}/whatsapp`, sale.customer_phone ? { phone: sale.customer_phone } : {});
      if (r.sent) {
        toast.success('Invoice sent on WhatsApp');
        mutate();
      } else {
        if (r.error) toast.warning(r.error);
        if (r.whatsapp_link) window.open(r.whatsapp_link, '_blank');
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setWaBusy(false);
    }
  };

  const pdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await openAuthedFile(`/sales/${sale.id}/pdf`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div>
      <BackLink href="/sales" label="All invoices" />
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{sale.invoice_no}</span>
            <StatusBadge status={sale.status} />
            {isValidating && <Spinner className="h-4 w-4" />}
          </span>
        }
        subtitle={`${fmtDateTime(sale.created_at)} · billed by ${sale.created_by_name ?? '—'}`}
        actions={
          <>
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${sale.id}`, '_blank')}>
              Print
            </Button>
            <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={pdf} loading={pdfBusy}>
              PDF
            </Button>
            <Button variant="outline" icon={<MessageCircle className="h-4 w-4 text-emerald-600" />} onClick={whatsapp} loading={waBusy}>
              WhatsApp
            </Button>
            {!cancelled && returnable.length > 0 && (
              <Button variant="gold" icon={<Undo2 className="h-4 w-4" />} onClick={() => setRetOpen(true)}>
                Return items
              </Button>
            )}
            {!cancelled && hasRole('ADMIN') && !sale.returns?.length && (
              <Button variant="danger" icon={<Ban className="h-4 w-4" />} onClick={() => setCancelOpen(true)}>
                Cancel
              </Button>
            )}
          </>
        }
      />

      {cancelled && (
        <div className="mb-4 flex animate-fade items-start gap-2.5 rounded-xl border border-red-200/70 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>This invoice was cancelled</b>
            {sale.cancelled_at && <> on {fmtDateTime(sale.cancelled_at)}</>}
            {sale.cancel_reason && <> — {sale.cancel_reason}</>}. Items were returned to stock.
          </span>
        </div>
      )}

      <StatStrip>
        <StatCell label="Net amount" value={<span className="text-brand-800">{inr(sale.net_amount, true)}</span>} sub={Number(sale.discount_amount) > 0 ? `Gross ${inr(sale.gross_amount, true)}` : undefined} />
        <StatCell label="Pieces" value={sale.items.length} sub={returnedCount ? `${returnedCount} returned` : undefined} />
        <StatCell label="Discount" value={Number(sale.discount_amount) > 0 ? <span className="text-emerald-700">{inr(sale.discount_amount, true)}</span> : '—'} />
        <StatCell label="Paid via" value={<span className="text-[1.1rem]">{paidVia || '—'}</span>} />
      </StatStrip>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Items" subtitle={`${sale.items.length} piece(s)`} />
            </div>
            <Table>
              <THead>
                <tr>
                  <Th>Serial</Th>
                  <Th>Barcode</Th>
                  <Th>Slab</Th>
                  <Th align="right">Price</Th>
                  <Th />
                </tr>
              </THead>
              <TBody>
                {sale.items.map((it) => (
                  <Tr key={it.id} className={it.returned ? 'bg-slate-50' : ''}>
                    <Td className={cn('font-mono font-bold', it.returned ? 'text-slate-400 line-through' : 'text-slate-900')}>#{it.serial}</Td>
                    <Td className="font-mono text-xs text-slate-500">{it.barcode}</Td>
                    <Td><SlabChip size="sm" label={it.slab_label} price={it.price} highlight={it.is_highlight} /></Td>
                    <Td align="right" className="font-medium">{inr(it.price)}</Td>
                    <Td align="right">{it.returned && <Badge tone="amber">Returned</Badge>}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            <div className="space-y-1.5 border-t border-slate-200 bg-[#fcfbfa] px-5 py-4 text-[13.5px]">
              <div className="flex justify-between text-slate-600"><span>Gross</span><span className="tabular-nums">{inr(sale.gross_amount, true)}</span></div>
              {Number(sale.discount_amount) > 0 && (
                <div className="flex justify-between text-emerald-700"><span>Discount</span><span className="tabular-nums">− {inr(sale.discount_amount, true)}</span></div>
              )}
              <div className="flex items-end justify-between border-t border-dashed border-slate-200 pt-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Net amount</span>
                <span className="text-2xl font-extrabold tracking-[-0.02em] text-brand-800 tabular-nums">{inr(sale.net_amount, true)}</span>
              </div>
            </div>
          </Card>

          {sale.returns?.length > 0 && (
            <Card padded={false}>
              <div className="px-5 pt-5">
                <CardHeader title="Returns" subtitle="Credit notes issued against this invoice" />
              </div>
              <Table>
                <THead>
                  <tr>
                    <Th>Return no.</Th>
                    <Th>Date</Th>
                    <Th>Credit note</Th>
                    <Th align="right">Amount</Th>
                  </tr>
                </THead>
                <TBody>
                  {sale.returns.map((r) => (
                    <Tr key={r.id}>
                      <Td className="font-mono">{r.return_no}</Td>
                      <Td className="text-slate-500">{fmtDateTime(r.created_at)}</Td>
                      <Td className="font-mono font-semibold text-violet-700">{r.credit_note_code}</Td>
                      <Td align="right" className="font-semibold">{inr(r.total_amount)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><UserIcon className="h-4 w-4 text-brand-700" />Customer</span>} />
            <div className="-my-2 divide-y divide-slate-100">
              <InfoRow label="Name">{sale.customer_name || 'Walk-in'}</InfoRow>
              <InfoRow label="Phone">{sale.customer_phone ? <span className="font-mono">{sale.customer_phone}</span> : '—'}</InfoRow>
              <InfoRow label="WhatsApp PDF">{sale.whatsapp_sent_at ? fmtDateTime(sale.whatsapp_sent_at) : <span className="text-slate-400">Not sent</span>}</InfoRow>
            </div>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Store className="h-4 w-4 text-brand-700" />Store</span>} />
            <div className="-my-2 divide-y divide-slate-100">
              <InfoRow label="Location">{sale.location?.name ?? sale.location_name}</InfoRow>
              {sale.location?.city && <InfoRow label="City">{sale.location.city}</InfoRow>}
              {sale.location?.phone && <InfoRow label="Phone">{sale.location.phone}</InfoRow>}
            </div>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-brand-700" />Payments</span>} />
            {sale.payments.length === 0 ? (
              <p className="text-[13px] text-slate-500">No payments recorded</p>
            ) : (
              <ul className="space-y-2">
                {sale.payments.map((p, i) => (
                  <li key={i} className="flex items-start justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[13.5px]">
                    <div>
                      <div className="font-semibold text-slate-900">{PAYMENT_LABEL[p.mode] ?? p.mode}</div>
                      {(p.reference || p.credit_note_code) && <div className="font-mono text-xs text-slate-500">{p.credit_note_code || p.reference}</div>}
                    </div>
                    <span className="font-semibold tabular-nums">{inr(p.amount, true)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {sale.notes && (
            <Card>
              <CardHeader title="Notes" />
              <p className="whitespace-pre-line text-[13.5px] text-slate-600">{sale.notes}</p>
            </Card>
          )}
        </div>
      </div>

      <ReturnModal open={retOpen} onClose={() => setRetOpen(false)} sale={sale} onDone={() => mutate()} />
      <CancelModal open={cancelOpen} onClose={() => setCancelOpen(false)} sale={sale} onDone={() => mutate()} />
    </div>
  );
}

function ReturnModal({ open, onClose, sale, onDone }: { open: boolean; onClose: () => void; sale: SaleDetail; onDone: () => void }) {
  const [sel, setSel] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReturnResult | null>(null);
  const items = sale.items.filter((i) => !i.returned);
  // Mirror backend largest-remainder paise allocation so estimate matches issued credit note to the paisa.
  const paidById = (() => {
    const netPaise = Math.round(Number(sale.net_amount || 0) * 100);
    const grossPaise = sale.items.reduce((a, it) => a + Math.round(Number(it.price || 0) * 100), 0);
    const m = new Map<number, number>();
    if (!sale.items.length || grossPaise <= 0 || netPaise <= 0) {
      sale.items.forEach((it) => m.set(it.id, 0));
      return m;
    }
    const alloc = sale.items.map((it) => {
      const exact = (Math.round(Number(it.price || 0) * 100) * netPaise) / grossPaise;
      const base = Math.floor(exact);
      return { id: it.id, base, rem: exact - base };
    });
    let left = netPaise - alloc.reduce((a, x) => a + x.base, 0);
    [...alloc].sort((a, b) => b.rem - a.rem || a.id - b.id).forEach((x) => {
      if (left > 0) {
        x.base += 1;
        left -= 1;
      }
    });
    alloc.forEach((x) => m.set(x.id, x.base));
    return m;
  })();
  const selPaid = items.filter((i) => sel.includes(i.id)).reduce((a, i) => a + (paidById.get(i.id) ?? 0), 0) / 100;
  const ratio = Number(sale.gross_amount) > 0 ? Number(sale.net_amount) / Number(sale.gross_amount) : 1;

  const close = () => {
    setSel([]);
    setReason('');
    setResult(null);
    onClose();
  };

  const submit = async () => {
    if (busy || !sel.length) return;
    setBusy(true);
    try {
      const r = await api.post<ReturnResult>(`/sales/${sale.id}/returns`, { sale_item_ids: sel, reason: reason.trim() || undefined });
      setResult(r);
      onDone();
      toast.success(r.credit_note ? 'Return recorded, credit note issued' : 'Return recorded');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={result ? (result.credit_note ? 'Credit note issued' : 'Return recorded') : 'Return items'}
      footer={
        result ? (
          <Button onClick={close}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="gold" onClick={submit} loading={busy} disabled={!sel.length} icon={<Undo2 className="h-4 w-4" />}>
              Return {sel.length || ''} item(s)
            </Button>
          </>
        )
      }
    >
      {result ? (
        result.credit_note ? (
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 animate-scale items-center justify-center rounded-full bg-violet-100 text-violet-600 ring-8 ring-violet-50">
              <TicketPercent className="h-7 w-7" />
            </div>
            <p className="mt-3 text-sm text-slate-500">Give this code to the customer. It can be redeemed at billing.</p>
            <div className="mx-auto mt-4 inline-block rounded-xl border-2 border-dashed border-violet-300 bg-violet-50/70 px-8 py-5">
              <div className="font-mono text-3xl font-bold tracking-[0.12em] text-violet-900">{result.credit_note.code}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{inr(result.credit_note.amount, true)}</div>
              {result.credit_note.expires_at && <div className="mt-1 text-xs text-slate-500">Valid till {fmtDate(result.credit_note.expires_at)}</div>}
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <CopyButton text={result.credit_note.code} label="Copy code" size="md" />
            </div>
            <p className="mt-3 text-xs text-slate-500">Return no. {result.return.return_no}</p>
          </div>
        ) : (
          <div className="py-4 text-center">
            <p className="text-sm font-semibold text-slate-800">Return recorded — items are back in stock.</p>
            <p className="mt-1 text-sm text-slate-500">The return value is ₹0, so no credit note was issued.</p>
            <p className="mt-3 text-xs text-slate-500">Return no. {result.return.return_no}</p>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Select the pieces being returned</span>
            <button className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setSel(sel.length === items.length ? [] : items.map((i) => i.id))}>
              {sel.length === items.length ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {items.map((it) => {
              const on = sel.includes(it.id);
              return (
                <li key={it.id}>
                  <label className={cn('flex cursor-pointer items-center gap-3 px-4 py-2.5 text-[13.5px] transition-colors hover:bg-slate-50', on && 'bg-brand-50 hover:bg-brand-50')}>
                    <input type="checkbox" checked={on} onChange={() => setSel((s) => (on ? s.filter((x) => x !== it.id) : [...s, it.id]))} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                    <span className="font-mono font-bold">#{it.serial}</span>
                    <span className="font-mono text-xs text-slate-500">{it.barcode}</span>
                    <span className="ml-auto"><SlabChip size="sm" label={it.slab_label} price={it.price} highlight={it.is_highlight} /></span>
                    <span className="w-20 text-right font-medium tabular-nums">{inr(it.price)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. size issue, colour mismatch, defect" rows={2} />
          </Field>
          {sel.length > 0 && (
            <div className="animate-fade rounded-xl border border-violet-200/70 bg-violet-50 px-4 py-3 text-[13.5px] text-violet-900">
              Credit note amount (exact paid): <b className="tabular-nums">{inr(selPaid, true)}</b>
              {ratio < 1 && <span className="text-xs text-violet-700"> (bill discount allocated proportionally in paise)</span>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function CancelModal({ open, onClose, sale, onDone }: { open: boolean; onClose: () => void; sale: SaleDetail; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`/sales/${sale.id}/cancel`, { reason: reason.trim() });
      toast.success('Invoice cancelled; items back in stock');
      onDone();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cancel invoice"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Keep invoice</Button>
          <Button variant="danger" onClick={submit} loading={busy} disabled={!reason.trim() || confirmText.trim().toUpperCase() !== 'CANCEL'}>
            Cancel invoice
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-xl border border-red-200/70 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">
          Cancelling <b className="font-mono">{sale.invoice_no}</b> ({inr(sale.net_amount, true)}) returns all its items to stock at {sale.location_name} and restores any credit notes used. This cannot be undone.
        </p>
        <Field label="Reason" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Why is this bill being cancelled?" />
        </Field>
        <Field label='Type "CANCEL" to confirm'>
          <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="CANCEL" className="font-mono uppercase focus:border-red-500 focus:ring-red-500/10" />
        </Field>
      </div>
    </Modal>
  );
}
