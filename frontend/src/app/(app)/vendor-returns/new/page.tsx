'use client';

import { useRouter } from 'next/navigation';
import { CalendarClock, Factory, ListChecks, Lock, Phone, RotateCcw, Search, Undo2, Unlock } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import RoleGate from '@/components/RoleGate';
import ScanInput from '@/components/ScanInput';
import { startProgress } from '@/components/TopProgress';
import { Badge, Button, Card, CardHeader, cn, EmptyState, Field, Input, Modal, PageHeader, Pagination, Select, Skeleton, SlabChip, Tabs, Textarea } from '@/components/ui';
import { BackLink, ScannedList, SlabSummaryPanel } from '@/components/ops/shared';
import type { ItemLookup, VendorReturnDetail, VendorReturnType } from '@/components/ops/types';
import { summarizeBySlab, toastErr, useDebounced, useUnsavedWarning } from '@/components/ops/utils';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi, useMeta } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';
import type { ItemSummary, Paginated, Vendor } from '@/lib/types';

const DAY = 86400000;
function daysLeftFor(receivedAt: string | null | undefined, windowDays: number | undefined) {
  if (!receivedAt || windowDays === undefined || windowDays === null) return null;
  return Math.floor((new Date(receivedAt).getTime() + windowDays * DAY - Date.now()) / DAY);
}

function DaysLeft({ days, big }: { days: number | null | undefined; big?: boolean }) {
  if (days === null || days === undefined) return null;
  const tone = days < 0 ? 'red' : days <= 7 ? 'amber' : 'green';
  const text = days < 0 ? `Window closed ${Math.abs(days)}d ago` : days === 0 ? 'Last day today' : `${days} day${days === 1 ? '' : 's'} left`;
  return (
    <Badge tone={tone} className={big ? 'px-3 py-1 text-sm' : ''}>
      <CalendarClock className={big ? 'h-4 w-4' : 'h-3 w-3'} /> {text}
    </Badge>
  );
}

export default function NewVendorReturnPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <NewVendorReturn />
    </RoleGate>
  );
}

function NewVendorReturn() {
  const router = useRouter();
  const { user } = useAuth();
  const isWarehouse = user?.role === 'WAREHOUSE';
  const scanLoc = isWarehouse ? (user?.location_id ?? undefined) : undefined;
  const { data: vendors } = useApi<Vendor[]>('/vendors');
  const [type, setType] = useState<VendorReturnType>('EXCHANGE');
  const [vendorId, setVendorId] = useState<number | ''>('');
  const [first, setFirst] = useState<ItemLookup | null>(null);
  const [items, setItems] = useState<ItemSummary[]>([]);
  const [notes, setNotes] = useState('');
  const [pickOpen, setPickOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useUnsavedWarning(items.length > 0 && !done);

  const vendor: Vendor | null = useMemo(() => first?.vendor ?? vendors?.find((v) => v.id === vendorId) ?? null, [first, vendors, vendorId]);
  const summary = useMemo(() => summarizeBySlab(items), [items]);
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const locked = vendorId !== '';

  const add = (list: ItemSummary[]) => setItems((cur) => [...list.filter((i) => !cur.some((c) => c.id === i.id)).reverse(), ...cur]);

  const onScan = async (code: string) => {
    try {
      const item = await api.post<ItemSummary>('/items/scan', { code, purpose: 'VENDOR_RETURN', location_id: scanLoc });
      if (items.some((i) => i.id === item.id)) {
        toast.warning(`#${item.serial} already added`);
        return false;
      }
      if (vendorId && item.vendor_id !== vendorId) {
        toast.error(`#${item.serial} is from ${item.vendor_name}`, {
          description: `This return is locked to ${vendor?.name ?? 'another vendor'}. Create a separate return for ${item.vendor_name}.`,
          duration: 7000,
        });
        return false;
      }
      if (!vendorId || !first) {
        try {
          const info = await api.get<ItemLookup>(`/items/lookup/${encodeURIComponent(item.barcode)}`);
          setFirst(info);
        } catch {
          /* vendor card falls back to vendor list */
        }
        if (!vendorId && item.vendor_id) {
          setVendorId(item.vendor_id);
          toast.success(`Vendor locked: ${item.vendor_name}`);
        }
      }
      add([item]);
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };

  // Deep links from Barcode Lookup / Alerts: ?code=<barcode> pre-scans the piece, ?vendor_id= pre-selects the vendor.
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !user) return;
    prefilled.current = true;
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get('code');
    const vid = Number(sp.get('vendor_id'));
    if (code) onScan(code);
    else if (vid) setVendorId(vid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const unlock = () => {
    if (items.length && !window.confirm('Changing vendor clears the scanned list. Continue?')) return;
    setItems([]);
    setFirst(null);
    setVendorId('');
  };

  const pickVendor = (id: number | '') => {
    setFirst(null);
    setVendorId(id);
  };

  const submit = async () => {
    if (!vendorId || !items.length || busy) return;
    setBusy(true);
    try {
      const vr = await api.post<VendorReturnDetail>('/vendor-returns', { vendor_id: vendorId, type, item_ids: ids, notes: notes.trim() || undefined });
      setDone(true);
      toast.success(`${vr.return_no} created`);
      startProgress();
      router.push(`/vendor-returns/${vr.id}`);
    } catch (e) {
      toastErr(e);
      setBusy(false);
    }
  };

  const firstDays = first?.exchange_days_left ?? daysLeftFor(first?.received_at, vendor?.exchange_window_days);

  return (
    <div>
      <BackLink href="/vendor-returns" label="All vendor returns" />
      <PageHeader title="New vendor return / exchange" subtitle="Scan the pieces going back — the vendor is detected from the first piece" />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Type">
                <Tabs<VendorReturnType>
                  value={type}
                  onChange={setType}
                  tabs={[
                    { value: 'EXCHANGE', label: 'Exchange' },
                    { value: 'RETURN', label: 'Return (debit)' },
                  ]}
                />
              </Field>
              <Field label="Vendor" className="min-w-[260px] flex-1">
                {locked ? (
                  <div className="flex h-10 animate-fade items-center justify-between rounded-lg border-[1.5px] border-emerald-200 bg-emerald-50 px-3 text-sm">
                    <span className="flex items-center gap-2 font-semibold text-emerald-900">
                      <Lock className="h-4 w-4" /> {vendor?.name ?? first?.vendor_name ?? 'Vendor'}
                    </span>
                    <button onClick={unlock} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">
                      <Unlock className="h-3.5 w-3.5" /> Change
                    </button>
                  </div>
                ) : (
                  <Select value={vendorId} disabled={!vendors} onChange={(e) => pickVendor(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">{vendors ? 'Auto-detect from first scan (or pick)…' : 'Loading vendors…'}</option>
                    {(vendors ?? []).map((v) => (
                      <option key={v.id} value={v.id}>{v.name}{v.in_stock !== undefined ? ` — ${v.in_stock} in stock` : ''}</option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
          </Card>

          {vendor || first ? (
            <div className="animate-fade overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-700/[0.08] text-brand-700">
                    <Factory className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Returning to vendor</div>
                    <div className="text-xl font-extrabold tracking-[-0.015em] text-slate-900">{vendor?.name ?? first?.vendor_name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
                      {vendor?.phone && (
                        <a href={`tel:${vendor.phone}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                          <Phone className="h-3.5 w-3.5" /> {vendor.phone}
                        </a>
                      )}
                      {vendor?.contact_person && <span>{vendor.contact_person}</span>}
                      {vendor?.city && <span>{vendor.city}</span>}
                      {vendor && <span>Exchange window: {vendor.exchange_window_days} days</span>}
                    </div>
                  </div>
                </div>
                {first && <DaysLeft days={firstDays} big />}
              </div>
              {first && (
                <div className="grid grid-cols-2 border-t border-slate-200 bg-[#fcfbfa] text-[13.5px] sm:grid-cols-4">
                  {[
                    ['Purchase no.', first.purchase?.purchase_no ?? first.purchase_no],
                    ['Received', fmtDate(first.received_at ?? first.purchase?.created_at)],
                    ['Exchange deadline', fmtDate(first.exchange_deadline)],
                    ['Vendor invoice', first.purchase?.vendor_invoice_no || '—'],
                  ].map(([l, v]) => (
                    <div key={l} className="px-[18px] py-3 shadow-[1px_0_0_#f2f0ed,0_1px_0_#f2f0ed]">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{l}</div>
                      <div className="font-semibold text-slate-900">{v || '—'}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          <Card className="relative z-20 space-y-3 !overflow-visible">
            <ScanInput onScan={onScan} searchParams={{ location_id: scanLoc ?? null }} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Scan or type the barcode / <b>#serial</b>. Pieces from a different vendor are rejected — one note per vendor.
              </p>
              <Button size="sm" variant="outline" icon={<ListChecks className="h-4 w-4" />} disabled={!vendorId} onClick={() => setPickOpen(true)} title={vendorId ? '' : 'Pick or scan a vendor first'}>
                Pick from vendor’s stock
              </Button>
            </div>
          </Card>

          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-[14.5px] font-bold text-slate-900">Pieces</h3>
                <Badge tone="brand">{items.length}</Badge>
              </div>
              {items.length > 0 && (
                <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => window.confirm('Clear all pieces?') && setItems([])}>
                  Clear
                </Button>
              )}
            </div>
            <ScannedList
              items={items}
              onRemove={(id) => setItems((c) => c.filter((x) => x.id !== id))}
              extra={(it) => (
                <span className="hidden items-center gap-2 md:flex">
                  <span className="text-xs text-slate-500">{it.purchase_no} · {it.location_name}</span>
                  <DaysLeft days={daysLeftFor(it.received_at, vendor?.exchange_window_days)} />
                </span>
              )}
            />
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <SlabSummaryPanel rows={summary} title={type === 'EXCHANGE' ? 'For exchange' : 'For return'} emptyText="Scan pieces to add them" />
          <Card>
            <CardHeader title="Finish" />
            <div className="space-y-3">
              <Field label="Notes">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Reason: defect / slow-moving / exchange for new designs…" />
              </Field>
              <Button size="xl" className="w-full" icon={<Undo2 className="h-5 w-5" />} disabled={!items.length || !vendorId} loading={busy} onClick={submit}>
                Create {type === 'EXCHANGE' ? 'exchange' : 'return'} note
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {vendorId && (
        <VendorStockPicker
          open={pickOpen}
          onClose={() => setPickOpen(false)}
          vendorId={vendorId}
          locationId={scanLoc}
          excludeIds={ids}
          onItems={(list) => {
            add(list);
            toast.success(`${list.length} piece(s) added`);
          }}
        />
      )}
    </div>
  );
}

/** No-scanner backup: tick pieces from the vendor's in-stock list. */
function VendorStockPicker({
  open,
  onClose,
  vendorId,
  locationId,
  excludeIds,
  onItems,
}: {
  open: boolean;
  onClose: () => void;
  vendorId: number;
  locationId?: number;
  excludeIds: number[];
  onItems: (items: ItemSummary[]) => void;
}) {
  const { activeSlabs } = useMeta();
  const [slab, setSlab] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Record<number, ItemSummary>>({});
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [slab, dq]);

  const { data, isLoading } = useApi<Paginated<ItemSummary>>(open ? '/stock/items' : null, {
    vendor_id: vendorId,
    status: 'IN_STOCK',
    location_id: locationId,
    price_slab_id: slab,
    q: dq.trim(),
    page,
    pageSize: 50,
  });
  const rows = (data?.data ?? []).filter((r) => !excludeIds.includes(r.id));
  const count = Object.keys(sel).length;

  const close = () => {
    setSel({});
    onClose();
  };
  const toggle = (it: ItemSummary) =>
    setSel((s) => {
      const n = { ...s };
      if (n[it.id]) delete n[it.id];
      else n[it.id] = it;
      return n;
    });

  return (
    <Modal
      open={open}
      onClose={close}
      size="xl"
      title="Pick from vendor’s stock"
      footer={
        <>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button
            disabled={!count}
            onClick={() => {
              onItems(Object.values(sel));
              close();
            }}
          >
            Add {count || ''} piece(s)
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Select value={slab} onChange={(e) => setSlab(e.target.value)} className="w-48">
          <option value="">All slabs</option>
          {activeSlabs.map((s) => (
            <option key={s.id} value={s.id}>{s.is_highlight ? '★ ' : ''}{s.label}</option>
          ))}
        </Select>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Serial or barcode" className="pl-9" />
        </div>
        {rows.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => setSel((s) => { const n = { ...s }; rows.forEach((r) => (n[r.id] = r)); return n; })}
          >
            Select page
          </Button>
        )}
      </div>
      {isLoading && !data ? (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200" role="status" aria-label="Loading">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="hidden h-3 w-28 sm:block" />
              <Skeleton className="h-3 w-20" />
              <Skeleton className="ml-auto h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
      ) : !rows.length ? (
        <EmptyState title="No in-stock pieces from this vendor" />
      ) : (
        <ul className={cn('max-h-[420px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 transition-opacity duration-200', isLoading && 'opacity-60')}>
          {rows.map((r) => {
            const on = !!sel[r.id];
            return (
              <li key={r.id}>
                <label className={cn('flex cursor-pointer items-center gap-3 px-4 py-2 text-[13.5px] transition-colors hover:bg-slate-50', on && 'bg-brand-50 hover:bg-brand-50')}>
                  <input type="checkbox" checked={on} onChange={() => toggle(r)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
                  <span className="font-mono font-bold">#{r.serial}</span>
                  <span className="hidden font-mono text-xs text-slate-500 sm:inline">{r.barcode}</span>
                  <span className="text-xs text-slate-500">{r.location_name}</span>
                  <span className="text-xs text-slate-400">{fmtDate(r.received_at)}</span>
                  <span className="ml-auto"><SlabChip size="sm" label={r.slab_label} price={r.mrp} highlight={r.is_highlight} /></span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </Modal>
  );
}
