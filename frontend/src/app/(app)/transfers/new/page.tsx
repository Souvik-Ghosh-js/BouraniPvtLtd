'use client';

import { useRouter } from 'next/navigation';
import { ArrowRight, Layers, RotateCcw, Truck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import LocationSelect from '@/components/LocationSelect';
import RoleGate from '@/components/RoleGate';
import ScanInput from '@/components/ScanInput';
import SlabPicker from '@/components/SlabPicker';
import { startProgress } from '@/components/TopProgress';
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, SlabChip, Textarea } from '@/components/ui';
import { BackLink, ScannedList, SlabSummaryPanel } from '@/components/ops/shared';
import type { TransferDetail } from '@/components/ops/types';
import { summarizeBySlab, toastErr, useUnsavedWarning } from '@/components/ops/utils';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMeta } from '@/lib/hooks';
import { inr, LOCATION_TYPE_LABEL, num } from '@/lib/format';
import type { ItemSummary } from '@/lib/types';

export default function NewTransferPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <NewTransfer />
    </RoleGate>
  );
}

function NewTransfer() {
  const router = useRouter();
  const { user } = useAuth();
  const { locations } = useMeta();
  const isAdmin = user?.role === 'ADMIN';
  const [fromId, setFromId] = useState<number | ''>('');
  const [toId, setToId] = useState<number | ''>('');
  const [vehicle, setVehicle] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ItemSummary[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (fromId !== '') return;
    const def = user?.location_id ?? locations.find((l) => l.type === 'WAREHOUSE')?.id;
    if (def) setFromId(def);
  }, [user, locations, fromId]);

  useUnsavedWarning(items.length > 0 && !done);

  const summary = useMemo(() => summarizeBySlab(items), [items]);
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const fromLoc = locations.find((l) => l.id === fromId);
  const toLoc = locations.find((l) => l.id === toId);

  const add = (list: ItemSummary[]) => setItems((cur) => [...list.filter((i) => !cur.some((c) => c.id === i.id)).reverse(), ...cur]);

  const onScan = async (code: string) => {
    if (!fromId) {
      toast.error('Choose the “from” location first');
      return false;
    }
    try {
      const item = await api.post<ItemSummary>('/items/scan', { code, purpose: 'TRANSFER', location_id: fromId });
      if (items.some((i) => i.id === item.id)) {
        toast.warning(`#${item.serial} already scanned`);
        return false;
      }
      add([item]);
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };

  const changeFrom = (id: number | '') => {
    if (items.length && !window.confirm('Changing the source location clears the scanned list. Continue?')) return;
    setItems([]);
    setFromId(id);
    if (id === toId) setToId('');
  };

  const dispatch = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const t = await api.post<TransferDetail>('/transfers', {
        from_location_id: fromId,
        to_location_id: toId,
        item_ids: ids,
        vehicle_no: vehicle.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setDone(true);
      toast.success(`Challan ${t.challan_no} created · ${num(t.total_qty)} pcs dispatched`);
      startProgress();
      router.push(`/transfers/${t.id}`);
    } catch (e) {
      toastErr(e);
      setBusy(false);
    }
  };

  return (
    <div>
      <BackLink href="/transfers" label="All challans" />
      <PageHeader title="New Dispatch" subtitle="Scan every piece going out — a delivery challan is generated automatically" />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <div className="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
              <Field label="From">
                {isAdmin ? <LocationSelect value={fromId} onChange={changeFrom} /> : <Input value={fromLoc ? `${fromLoc.name} (${fromLoc.code})` : user?.location_name ?? ''} disabled />}
              </Field>
              <span className="mx-auto mb-1 hidden h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 md:flex">
                <ArrowRight className="h-4 w-4" />
              </span>
              <Field label="To (destination)" required>
                <LocationSelect value={toId} onChange={setToId} excludeId={fromId || null} allLabel="Select destination…" />
              </Field>
            </div>
            {toLoc && (
              <p className="mt-3 animate-fade rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {LOCATION_TYPE_LABEL[toLoc.type]} · {[toLoc.owner_name, toLoc.city, toLoc.phone].filter(Boolean).join(' · ')}
                {toLoc.type === 'WHOLESALE' && (
                  <span className="mt-1 block font-semibold text-amber-800">
                    Wholesale dispatch: items will leave company on-hand inventory and valuation (not added as store stock).
                  </span>
                )}
              </p>
            )}
          </Card>

          <Card className="relative z-20 space-y-3 !overflow-visible">
            <ScanInput onScan={onScan} searchParams={{ location_id: fromId || null }} disabled={!fromId} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Scanner or keyboard: full barcode or the <b>#serial</b> printed on the label. Bulk / no scanner? Use <b>Add by slab qty</b> (oldest stock first).
              </p>
              <Button variant="outline" size="sm" icon={<Layers className="h-4 w-4" />} onClick={() => setPickerOpen(true)} disabled={!fromId}>
                Add by slab qty
              </Button>
            </div>
          </Card>

          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-[14.5px] font-bold text-slate-900">Scanned pieces</h3>
                <Badge tone="brand">{items.length}</Badge>
                <span className="text-xs text-slate-400">latest first</span>
              </div>
              {items.length > 0 && (
                <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => window.confirm('Clear all scanned pieces?') && setItems([])}>
                  Clear
                </Button>
              )}
            </div>
            <ScannedList items={items} onRemove={(id) => setItems((c) => c.filter((x) => x.id !== id))} />
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <SlabSummaryPanel rows={summary} title="Dispatching" emptyText="Scan pieces to build the challan" />
          <Card>
            <CardHeader title="Challan details" />
            <div className="space-y-3">
              <Field label="Vehicle no.">
                <Input value={vehicle} onChange={(e) => setVehicle(e.target.value.toUpperCase())} placeholder="e.g. WB 02 AB 1234" className="font-mono uppercase" />
              </Field>
              <Field label="Notes">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Driver name, bundle count…" />
              </Field>
              <Button size="xl" className="w-full" icon={<Truck className="h-5 w-5" />} disabled={!items.length || !toId || !fromId || busy} onClick={() => setConfirmOpen(true)}>
                Dispatch {items.length ? `${num(items.length)} pcs` : ''}
              </Button>
              {!toId && items.length > 0 && <p className="text-center text-xs text-amber-700">Select a destination to dispatch</p>}
            </div>
          </Card>
        </div>
      </div>

      <SlabPicker open={pickerOpen} onClose={() => setPickerOpen(false)} locationId={fromId || null} excludeIds={ids} onItems={add} title="Add pieces by price slab" />

      <Modal
        open={confirmOpen}
        onClose={() => !busy && setConfirmOpen(false)}
        title="Confirm dispatch"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>Back</Button>
            <Button onClick={dispatch} loading={busy} icon={<Truck className="h-4 w-4" />}>Create challan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-900">
            {fromLoc?.name} <ArrowRight className="h-4 w-4 text-slate-400" /> {toLoc?.name}
          </div>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {summary.map((r) => (
              <li key={r.price_slab_id} className={`flex items-center justify-between px-3.5 py-2 text-[13.5px] ${r.is_highlight ? 'bg-gold-50/70' : ''}`}>
                <SlabChip size="sm" label={r.slab_label} price={r.price} highlight={r.is_highlight} />
                <span className="tabular-nums">
                  <b>{r.qty}</b> pcs · {inr(r.amount)}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between text-base font-bold">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Total</span>
            <span className="tabular-nums">
              {num(items.length)} pcs · {inr(summary.reduce((a, r) => a + r.amount, 0))}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {toLoc?.type === 'WHOLESALE'
              ? `These items leave company inventory and valuation immediately upon dispatch to ${toLoc.name}.`
              : `Stock moves immediately from ${fromLoc?.name} to ${toLoc?.name} and credits ${toLoc?.name}’s ledger.`}
          </p>
        </div>
      </Modal>
    </div>
  );
}
