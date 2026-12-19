'use client';

import { useParams } from 'next/navigation';
import { Ban, Download, MessageCircle, Printer, Receipt, Undo2, TicketPercent, Store, User as UserIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, CardHeader, cn, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SlabChip, StatusBadge, Table, TBody, Td, Textarea, Th, THead, Tr } from '@/components/ui';
import { BackLink, CopyButton, InfoRow } from '@/components/ops/shared';
import type { ReturnResult, SaleDetail } from '@/components/ops/types';
import { api, errMsg, openAuthedFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr, PAYMENT_LABEL } from '@/lib/format';

export default function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const { data: sale, error, isLoading, mutate } = useApi<SaleDetail>(id ? `/sales/${id}` : null);
  const [retOpen, setRetOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [waBusy, setWaBusy] = useState(false);

  if (error) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (isLoading || !sale) return <LoadingBlock />;

  const cancelled = sale.status === 'CANCELLED';
  const returnable = sale.items.filter((i) => !i.returned);

  const whatsapp = async () => {
    setWaBusy(true);
    try {
      const r = await api.post<{ sent: boolean; whatsapp_link?: string }>(`/sales/${sale.id}/whatsapp`, sale.customer_phone ? { phone: sale.customer_phone } : {});
      if (r.sent) toast.success('Invoice sent on WhatsApp');
      else if (r.whatsapp_link) window.open(r.whatsapp_link, '_blank');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setWaBusy(false);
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
          </span>
        }
        subtitle={`${fmtDateTime(sale.created_at)} · billed by ${sale.created_by_name ?? '—'}`}
        icon={<Receipt className="h-5 w-5" />}
        actions={
          <>
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${sale.id}`, '_blank')}>
              Print
            </Button>
            <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => openAuthedFile(`/sales/${sale.id}/pdf`).catch((e) => toast.error(errMsg(e)))}>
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
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <b>This invoice was cancelled</b>
          {sale.cancelled_at && <> on {fmtDateTime(sale.cancelled_at)}</>}
          {sale.cancel_reason && <> — {sale.cancel_reason}</>}. Items were returned to stock.
        </div>
      )}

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
            <div className="space-y-1 border-t border-slate-100 px-5 py-4 text-sm">
              <div className="flex justify-between text-slate-600"><span>Gross</span><span className="tabular-nums">{inr(sale.gross_amount, true)}</span></div>
              {Number(sale.discount_amount) > 0 && (
                <div className="flex justify-between text-emerald-700"><span>Discount</span><span className="tabular-nums">− {inr(sale.discount_amount, true)}</span></div>
              )}
              <div className="flex items-end justify-between pt-2">
                <span className="font-semibold text-slate-700">Net amount</span>
                <span className="text-2xl font-bold tabular-nums text-brand-800">{inr(sale.net_amount, true)}</span>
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
            <CardHeader title={<span className="flex items-center gap-2"><UserIcon className="h-4 w-4 text-brand-600" />Customer</span>} />
            <InfoRow label="Name">{sale.customer_name || 'Walk-in'}</InfoRow>
            <InfoRow label="Phone">{sale.customer_phone ? <span className="font-mono">{sale.customer_phone}</span> : '—'}</InfoRow>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Store className="h-4 w-4 text-brand-600" />Store</span>} />
            <InfoRow label="Location">{sale.location?.name ?? sale.location_name}</InfoRow>
            {sale.location?.city && <InfoRow label="City">{sale.location.city}</InfoRow>}
            {sale.location?.phone && <InfoRow label="Phone">{sale.location.phone}</InfoRow>}
          </Card>
          <Card>
            <CardHeader title="Payments" />
            {sale.payments.length === 0 ? (
              <p className="text-sm text-slate-500">No payments recorded</p>
            ) : (
              <ul className="space-y-2">
                {sale.payments.map((p, i) => (
                  <li key={i} className="flex items-start justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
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
              <p className="whitespace-pre-line text-sm text-slate-600">{sale.notes}</p>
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
  const selTotal = items.filter((i) => sel.includes(i.id)).reduce((a, i) => a + Number(i.price), 0);
  const ratio = Number(sale.gross_amount) > 0 ? Number(sale.net_amount) / Number(sale.gross_amount) : 1;

  const close = () => {
    setSel([]);
    setReason('');
    setResult(null);
    onClose();
  };

  const submit = async () => {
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
            <Button variant="outline" onClick={close}>Cancel</Button>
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
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-violet-100 text-violet-600">
              <TicketPercent className="h-7 w-7" />
            </div>
            <p className="mt-3 text-sm text-slate-500">Give this code to the customer. It can be redeemed at billing.</p>
            <div className="mx-auto mt-4 inline-block rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50 px-8 py-5">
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
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {items.map((it) => {
              const on = sel.includes(it.id);
              return (
                <li key={it.id}>
                  <label className={cn('flex cursor-pointer items-center gap-3 px-4 py-2.5', on && 'bg-brand-50')}>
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
            <div className="rounded-lg bg-violet-50 px-4 py-3 text-sm text-violet-900">
              Estimated credit note: <b className="tabular-nums">{inr(Math.round(selTotal * ratio))}</b>
              {ratio < 1 && <span className="text-xs text-violet-700"> (bill discount applied proportionally)</span>}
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
          <Button variant="outline" onClick={onClose}>Keep invoice</Button>
          <Button variant="danger" onClick={submit} loading={busy} disabled={!reason.trim() || confirmText.trim().toUpperCase() !== 'CANCEL'}>
            Cancel invoice
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          Cancelling <b className="font-mono">{sale.invoice_no}</b> ({inr(sale.net_amount, true)}) returns all its items to stock at {sale.location_name} and restores any credit notes used. This cannot be undone.
        </p>
        <Field label="Reason" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Why is this bill being cancelled?" />
        </Field>
        <Field label='Type "CANCEL" to confirm'>
          <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20" />
        </Field>
      </div>
    </Modal>
  );
}
