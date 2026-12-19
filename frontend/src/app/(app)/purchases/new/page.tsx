'use client';

import { useRouter } from 'next/navigation';
import { Copy, PackagePlus, Plus, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import LocationSelect from '@/components/LocationSelect';
import RoleGate from '@/components/RoleGate';
import { startProgress } from '@/components/TopProgress';
import { Button, Card, CardHeader, cn, Field, Input, PageHeader, Select, Skeleton, Textarea } from '@/components/ui';
import NewVendorModal from '@/components/ops/NewVendorModal';
import { BackLink } from '@/components/ops/shared';
import type { PurchaseDetail } from '@/components/ops/types';
import { round2, slabSort, toastErr, useUnsavedWarning } from '@/components/ops/utils';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi, useMeta } from '@/lib/hooks';
import { inr, num, todayIST } from '@/lib/format';
import type { Vendor } from '@/lib/types';

interface Line {
  key: number;
  cat: 'S' | 'C';
  slabId: number | '';
  qty: string;
  cost: string;
  design: string;
  color: string;
  desc: string;
}
let k = 1;

export default function NewPurchasePage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <NewPurchase />
    </RoleGate>
  );
}

function NewPurchase() {
  const router = useRouter();
  const { user } = useAuth();
  const { activeSlabs, locations, meta } = useMeta();
  const { data: vendors, mutate: mutateVendors } = useApi<Vendor[]>('/vendors');
  const vendorsLoading = !vendors;
  const [vendorId, setVendorId] = useState<number | ''>('');
  const [vendorOpen, setVendorOpen] = useState(false);
  const [invNo, setInvNo] = useState('');
  const [invDate, setInvDate] = useState(todayIST());
  const [notes, setNotes] = useState('');
  const [locId, setLocId] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const slabsByCat = useMemo(() => {
    const m: Record<string, typeof activeSlabs> = { S: [], C: [] };
    activeSlabs.forEach((s) => (m[s.category_code] ??= []).push(s));
    Object.values(m).forEach((arr) => arr.sort(slabSort));
    return m;
  }, [activeSlabs]);

  const defaultSlab = (cat: 'S' | 'C') => slabsByCat[cat]?.find((s) => s.is_highlight)?.id ?? slabsByCat[cat]?.[0]?.id ?? '';
  const newLine = (cat: 'S' | 'C' = 'S'): Line => ({ key: k++, cat, slabId: defaultSlab(cat), qty: '', cost: '', design: '', color: '', desc: '' });

  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    if (activeSlabs.length && lines.length === 0) setLines([newLine('S')]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlabs.length]);

  useEffect(() => {
    if (locId !== '' || user?.role !== 'ADMIN') return;
    const wh = user.location_id ?? locations.find((l) => l.type === 'WAREHOUSE')?.id;
    if (wh) setLocId(wh);
  }, [locations, user, locId]);

  const upd = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const slabOf = (id: number | '') => activeSlabs.find((s) => s.id === id);

  const totals = useMemo(() => {
    let pcs = 0, cost = 0, mrp = 0;
    lines.forEach((l) => {
      const q = Number(l.qty) || 0;
      pcs += q;
      cost += q * (Number(l.cost) || 0);
      mrp += q * (slabOf(l.slabId)?.price ?? 0);
    });
    return { pcs, cost: round2(cost), mrp };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, activeSlabs]);

  const dirty = !saved && (lines.some((l) => Number(l.qty) > 0) || !!vendorId);
  useUnsavedWarning(dirty);

  const save = async () => {
    if (busy) return;
    if (!vendorId) return toast.error('Select a vendor');
    const valid = lines.filter((l) => Number(l.qty) > 0);
    if (!valid.length) return toast.error('Add at least one line with quantity');
    for (const [i, l] of valid.entries()) {
      if (!l.slabId) return toast.error(`Line ${i + 1}: choose a price slab`);
      const q = Number(l.qty);
      if (!Number.isInteger(q) || q < 1 || q > 5000) return toast.error(`Line ${i + 1}: quantity must be 1–5000`);
      if (l.cost === '' || Number(l.cost) < 0) return toast.error(`Line ${i + 1}: enter unit cost`);
    }
    setBusy(true);
    try {
      const p = await api.post<PurchaseDetail>('/purchases', {
        vendor_id: vendorId,
        location_id: user?.role === 'ADMIN' && locId ? locId : undefined,
        vendor_invoice_no: invNo.trim() || undefined,
        invoice_date: invDate || undefined,
        notes: notes.trim() || undefined,
        lines: valid.map((l) => ({
          price_slab_id: l.slabId,
          qty: Number(l.qty),
          unit_cost: Number(l.cost),
          design_ref: l.design.trim() || undefined,
          color: l.color.trim() || undefined,
          description: l.desc.trim() || undefined,
        })),
      });
      setSaved(true);
      toast.success(`${p.purchase_no} saved · ${num(p.total_qty)} pieces tagged`);
      startProgress();
      router.push(`/purchases/${p.id}?created=1`);
    } catch (e) {
      toastErr(e);
      setBusy(false);
    }
  };

  const cats = meta?.categories?.length ? meta.categories : [{ id: 0, code: 'S' as const, name: 'Saree' }, { id: 1, code: 'C' as const, name: 'Churidar' }];
  const vendor = vendors?.find((v) => v.id === vendorId);

  return (
    <div className="pb-24">
      <BackLink href="/purchases" label="All purchases" />
      <PageHeader title="New Stock-In" subtitle="Record goods received; each piece gets its own barcode + serial number" />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="h-fit lg:sticky lg:top-20 lg:col-span-1">
          <CardHeader title="Vendor & invoice" />
          <div className="space-y-4">
            <Field label="Vendor" required>
              <div className="flex gap-2">
                <Select value={vendorId} disabled={vendorsLoading} onChange={(e) => setVendorId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">{vendorsLoading ? 'Loading vendors…' : 'Select vendor…'}</option>
                  {(vendors ?? []).filter((v) => v.is_active !== false).map((v) => (
                    <option key={v.id} value={v.id}>{v.name}{v.city ? ` — ${v.city}` : ''}</option>
                  ))}
                </Select>
                <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setVendorOpen(true)}>New</Button>
              </div>
            </Field>
            {vendor && (
              <div className="animate-fade rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                <div className="font-semibold text-slate-800">{vendor.name} <span className="font-mono text-slate-400">({vendor.code})</span></div>
                {[vendor.contact_person, vendor.phone].filter(Boolean).join(' · ')}
                <div>Exchange window: {vendor.exchange_window_days} days</div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vendor invoice no.">
                <Input value={invNo} onChange={(e) => setInvNo(e.target.value)} />
              </Field>
              <Field label="Invoice date">
                <Input type="date" value={invDate} max={todayIST()} onChange={(e) => setInvDate(e.target.value)} />
              </Field>
            </div>
            {user?.role === 'ADMIN' ? (
              <Field label="Receive at">
                <LocationSelect value={locId} onChange={setLocId} types={['WAREHOUSE']} />
              </Field>
            ) : (
              <Field label="Receive at">
                <Input value={user?.location_name ?? 'My warehouse'} disabled />
              </Field>
            )}
            <Field label="Notes">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </div>
        </Card>

        <div className="space-y-3 lg:col-span-2">
          {lines.length === 0 &&
            [0, 1].map((i) => (
              <div key={i} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-7 w-7 rounded-full" />
                  <Skeleton className="h-8 w-44 rounded-full" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: 7 }).map((_, j) => (
                    <Skeleton key={j} className="h-8 w-16 rounded-full" />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  {Array.from({ length: 6 }).map((_, j) => (
                    <Skeleton key={j} className="h-10" />
                  ))}
                </div>
              </div>
            ))}
          {lines.map((l, idx) => {
            const slab = slabOf(l.slabId);
            const q = Number(l.qty) || 0;
            return (
              <Card key={l.key} className={cn('relative animate-fade transition-colors', slab?.is_highlight && 'border-gold-300 bg-gradient-to-br from-gold-50/60 to-white')}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700/[0.08] text-xs font-bold text-brand-800">{idx + 1}</span>
                    <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
                      {cats.map((c) => (
                        <button
                          key={c.code}
                          onClick={() => upd(l.key, { cat: c.code, slabId: defaultSlab(c.code) })}
                          className={cn('rounded-full px-3.5 py-1 text-[13px] font-semibold transition-all duration-200', l.cat === c.code ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgb(40_20_25/0.12)]' : 'text-slate-500 hover:text-slate-800')}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-2 text-[13px] tabular-nums text-slate-500">
                      {q > 0 && slab ? <>{num(q)} × {inr(slab.price)} = <b className="text-slate-800">{inr(q * slab.price)}</b></> : null}
                    </span>
                    <Button size="icon" variant="ghost" title="Duplicate line" onClick={() => setLines((ls) => [...ls.slice(0, idx + 1), { ...l, key: k++, qty: '' }, ...ls.slice(idx + 1)])}>
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" title="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </div>

                <div className="mb-3 flex flex-wrap gap-1.5">
                  {(slabsByCat[l.cat] ?? []).map((s) => (
                    <button
                      key={s.id}
                      onClick={() => upd(l.key, { slabId: s.id })}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tabular-nums transition-all duration-150 active:scale-[0.96]',
                        s.is_highlight
                          ? l.slabId === s.id
                            ? 'border-gold-500 bg-gradient-to-br from-gold-300 to-gold-400 text-gold-900 shadow-[0_2px_10px_rgb(232_181_46/0.35)]'
                            : 'border-gold-300 bg-gold-50 text-gold-800 hover:bg-gold-100'
                          : l.slabId === s.id
                            ? 'border-brand-700 bg-brand-700 text-white shadow-brand'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      {s.is_highlight && <Star className="h-3.5 w-3.5" fill="currentColor" />}₹{s.price.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <Field label="Qty" required className="sm:col-span-1">
                    <Input type="number" min={1} max={5000} value={l.qty} onChange={(e) => upd(l.key, { qty: e.target.value })} className="text-base font-bold tabular-nums" />
                  </Field>
                  <Field label="Unit cost ₹" required className="sm:col-span-1">
                    <Input type="number" min={0} step="0.01" value={l.cost} onChange={(e) => upd(l.key, { cost: e.target.value })} className="tabular-nums" />
                  </Field>
                  <Field label="Design ref" className="sm:col-span-1">
                    <Input value={l.design} onChange={(e) => upd(l.key, { design: e.target.value })} />
                  </Field>
                  <Field label="Colour" className="sm:col-span-1">
                    <Input value={l.color} onChange={(e) => upd(l.key, { color: e.target.value })} />
                  </Field>
                  <Field label="Description" className="col-span-2 sm:col-span-2">
                    <Input value={l.desc} onChange={(e) => upd(l.key, { desc: e.target.value })} placeholder="e.g. Kanjivaram silk, zari border" />
                  </Field>
                </div>
                {slab && Number(l.cost) > slab.price && <p className="mt-3 rounded-lg bg-[#fdf3e1] px-3 py-2 text-xs text-[#6b4300]">Unit cost is higher than the MRP slab — please double-check.</p>}
              </Card>
            );
          })}
          <div className="flex flex-wrap gap-2 rounded-xl border border-dashed border-slate-300 p-3">
            <Button variant="outline" icon={<Plus className="h-4 w-4" />} disabled={!activeSlabs.length} onClick={() => setLines((ls) => [...ls, newLine('S')])}>Add Saree line</Button>
            <Button variant="outline" icon={<Plus className="h-4 w-4" />} disabled={!activeSlabs.length} onClick={() => setLines((ls) => [...ls, newLine('C')])}>Add Churidar line</Button>
          </div>
        </div>
      </div>

      {/* sticky totals bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/90 shadow-[0_-4px_24px_rgb(40_20_25/0.05)] backdrop-blur-xl lg:left-[240px] print:hidden">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-7">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <div><div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Pieces</div><div className="text-[1.4rem] font-extrabold leading-tight tracking-[-0.02em] text-slate-900 tabular-nums">{num(totals.pcs)}</div></div>
            <div><div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Cost</div><div className="text-[1.4rem] font-extrabold leading-tight tracking-[-0.02em] text-slate-900 tabular-nums">{inr(totals.cost)}</div></div>
            <div><div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">MRP value</div><div className="text-[1.4rem] font-extrabold leading-tight tracking-[-0.02em] text-brand-800 tabular-nums">{inr(totals.mrp)}</div></div>
          </div>
          <Button size="lg" onClick={save} loading={busy} disabled={!totals.pcs || !vendorId} icon={<PackagePlus className="h-5 w-5" />}>
            Save & generate {num(totals.pcs)} labels
          </Button>
        </div>
      </div>

      <NewVendorModal
        open={vendorOpen}
        onClose={() => setVendorOpen(false)}
        onCreated={(v) => {
          mutateVendors((list) => [...(list ?? []), v], { revalidate: true });
          setVendorId(v.id);
        }}
      />
    </div>
  );
}
