'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PackageCheck, Plus, Printer, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import RoleGate from '@/components/RoleGate';
import { Button, Card, CardHeader, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, StatCell, StatStrip, StatusBadge, Table, TBody, Td, Textarea, Th, THead, Tr } from '@/components/ui';
import { BackLink, DocHeader, DocSkeleton, Signatures } from '@/components/ops/shared';
import type { VendorReturnDetail } from '@/components/ops/types';
import { api, errMsg } from '@/lib/api';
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
  const [receiveOpen, setReceiveOpen] = useState(false);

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
  const isExchangePending = vr.type === 'EXCHANGE' && vr.exchange_status !== 'RECEIVED';

  return (
    <div>
      <style>{PRINT_CSS}</style>
      <div className="no-print">
        <BackLink href="/vendor-returns" label="All vendor returns" />
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              <span className="font-mono">{vr.return_no}</span>
              <StatusBadge status={vr.type} />
              {vr.type === 'EXCHANGE' && <StatusBadge status={vr.exchange_status || 'PENDING'} />}
              {isValidating && <Spinner className="h-4 w-4" />}
            </span>
          }
          subtitle={`${vr.vendor_name} · ${num(vr.total_qty)} pcs · ${fmtDateTime(vr.created_at)}`}
          actions={
            <>
              {isExchangePending && (
                <Button variant="gold" icon={<PackageCheck className="h-4 w-4" />} onClick={() => setReceiveOpen(true)}>
                  Receive replacement stock
                </Button>
              )}
              <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                Print return note
              </Button>
            </>
          }
        />
        <StatStrip>
          <StatCell label="Sent back" value={`${num(vr.total_qty)} pcs`} />
          <StatCell label="Cost value" value={<span className="text-brand-800">{inr(vr.total_cost, true)}</span>} />
          {vr.type === 'EXCHANGE' && (
            <StatCell
              label="Replacement received"
              value={vr.replacement_purchase ? `${num(vr.replacement_purchase.total_qty)} pcs` : 'Pending'}
              sub={vr.replacement_purchase ? vr.replacement_purchase.purchase_no : 'Awaiting vendor delivery'}
            />
          )}
          {Object.entries(bySlab).map(([label, r]) => (
            <StatCell key={label} label={label} value={`× ${num(r.qty)}`} sub={inr(r.cost, true)} highlight={slabs.some((x) => x.label === label && x.is_highlight)} />
          ))}
        </StatStrip>

        {vr.replacement_purchase && (
          <Card padded={false} className="mb-5">
            <div className="px-5 pt-5">
              <CardHeader
                title="Replacement goods received"
                subtitle={`${vr.replacement_purchase.purchase_no} · received ${fmtDateTime(vr.received_at ?? vr.replacement_purchase.created_at)}${vr.received_by_name ? ` by ${vr.received_by_name}` : ''}`}
                actions={
                  <div className="flex gap-2">
                    <Link href={`/purchases/${vr.replacement_purchase.id}/labels`}>
                      <Button size="sm" variant="outline">Print labels</Button>
                    </Link>
                    <Link href={`/purchases/${vr.replacement_purchase.id}`}>
                      <Button size="sm" variant="secondary">View purchase</Button>
                    </Link>
                  </div>
                }
              />
            </div>
            <Table>
              <THead>
                <tr>
                  <Th>Slab</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Unit cost</Th>
                  <Th>Serial range</Th>
                </tr>
              </THead>
              <TBody>
                {vr.replacement_purchase.lines.map((l) => (
                  <Tr key={l.id}>
                    <Td className="font-semibold text-slate-900">{l.slab_label}</Td>
                    <Td align="right">{num(l.qty)}</Td>
                    <Td align="right">{inr(l.unit_cost, true)}</Td>
                    <Td className="font-mono text-xs text-slate-500">
                      #{l.first_serial} – #{l.last_serial}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>
        )}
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
            {vr.type === 'EXCHANGE' && (
              <div className="flex justify-between">
                <span className="text-slate-500">Exchange status</span>
                <b>{vr.exchange_status === 'RECEIVED' ? 'Replacement Received' : 'Pending Replacement'}</b>
              </div>
            )}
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
          {vr.type === 'EXCHANGE'
            ? vr.replacement_purchase
              ? `Replacement stock received under ${vr.replacement_purchase.purchase_no} (${num(vr.replacement_purchase.total_qty)} pcs).`
              : 'The above goods are sent for exchange against fresh stock of equivalent value.'
            : 'The above goods are returned; please issue a debit/credit note for the cost value.'}
        </p>
        <Signatures labels={['Prepared by', 'Vendor / Carrier', 'Authorised signatory']} />
      </div>

      <ReceiveExchangeModal open={receiveOpen} onClose={() => setReceiveOpen(false)} vr={vr} onDone={() => mutate()} />
    </div>
  );
}

interface ReplLine {
  key: number;
  price_slab_id: number | '';
  qty: string;
  unit_cost: string;
  design_ref: string;
  color: string;
}

let lineSeq = 1;

function ReceiveExchangeModal({ open, onClose, vr, onDone }: { open: boolean; onClose: () => void; vr: VendorReturnDetail; onDone: () => void }) {
  const { activeSlabs } = useMeta();
  const [invoiceNo, setInvoiceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<ReplLine[]>([
    { key: lineSeq++, price_slab_id: '', qty: String(vr.total_qty || 1), unit_cost: '', design_ref: '', color: '' },
  ]);
  const [busy, setBusy] = useState(false);

  const updateLine = (key: number, patch: Partial<ReplLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = () => setLines((ls) => [...ls, { key: lineSeq++, price_slab_id: '', qty: '1', unit_cost: '', design_ref: '', color: '' }]);
  const removeLine = (key: number) => setLines((ls) => ls.filter((l) => l.key !== key));

  const submit = async () => {
    const clean = lines.map((l) => ({
      price_slab_id: Number(l.price_slab_id),
      qty: Number(l.qty),
      unit_cost: Number(l.unit_cost || 0),
      design_ref: l.design_ref.trim() || undefined,
      color: l.color.trim() || undefined,
    }));
    if (clean.some((l) => !l.price_slab_id || !Number.isInteger(l.qty) || l.qty < 1)) {
      return toast.error('Select a price slab and valid quantity (1+) for every row');
    }
    setBusy(true);
    try {
      await api.post(`/vendor-returns/${vr.id}/receive`, {
        vendor_invoice_no: invoiceNo.trim() || undefined,
        notes: notes.trim() || undefined,
        lines: clean,
      });
      toast.success('Replacement stock received and added to inventory');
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
      onClose={() => !busy && onClose()}
      size="lg"
      title={`Receive replacement stock — ${vr.return_no}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="success" loading={busy} icon={<PackageCheck className="h-4 w-4" />} onClick={submit}>
            Record replacement stock-in
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Vendor: <b>{vr.vendor_name}</b> · Sent back: <b>{num(vr.total_qty)} pcs</b>. New barcodes linked to this vendor and selected price slabs will be generated automatically.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Vendor challan / invoice no.">
            <Input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder={`e.g. EX-${vr.return_no}`} />
          </Field>
          <Field label="Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional remarks" />
          </Field>
        </div>
        <div className="space-y-2">
          {lines.map((l) => (
            <div key={l.key} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <Field label="Price slab" className="col-span-5">
                <Select value={l.price_slab_id} onChange={(e) => updateLine(l.key, { price_slab_id: e.target.value ? Number(e.target.value) : '' })}>
                  <option value="">Select slab…</option>
                  {activeSlabs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.is_highlight ? '★ ' : ''}{s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Qty" className="col-span-2">
                <Input type="number" min={1} value={l.qty} onChange={(e) => updateLine(l.key, { qty: e.target.value })} />
              </Field>
              <Field label="Unit cost" className="col-span-3">
                <Input type="number" min={0} step="0.01" value={l.unit_cost} onChange={(e) => updateLine(l.key, { unit_cost: e.target.value })} placeholder="0" />
              </Field>
              <div className="col-span-2 flex justify-end pb-1">
                {lines.length > 1 && (
                  <button type="button" onClick={() => removeLine(l.key)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Field label="Design ref (optional)" className="col-span-6">
                <Input value={l.design_ref} onChange={(e) => updateLine(l.key, { design_ref: e.target.value })} className="h-8 text-xs" />
              </Field>
              <Field label="Color (optional)" className="col-span-6">
                <Input value={l.color} onChange={(e) => updateLine(l.key, { color: e.target.value })} className="h-8 text-xs" />
              </Field>
            </div>
          ))}
          <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={addLine}>
            Add another slab row
          </Button>
        </div>
        <Field label="Additional notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Condition / batch notes" />
        </Field>
      </div>
    </Modal>
  );
}
