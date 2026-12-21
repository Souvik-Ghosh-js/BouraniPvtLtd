'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  ScanSearch, Factory, Phone, MapPin, CalendarClock, History, PackagePlus, Truck, ShoppingBag, Undo2, Wrench, XCircle, Repeat, ShieldAlert, RotateCcw, Clock, ArrowRight, Loader2,
} from 'lucide-react';
import { api, errMsg, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, inr, LOCATION_TYPE_LABEL } from '@/lib/format';
import type { ItemSummary } from '@/lib/types';
import type { ItemLookup } from '@/lib/insights';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Modal, PageHeader, Skeleton, SlabChip, StatusBadge, Textarea, cn } from '@/components/ui';
import ScanInput from '@/components/ScanInput';
import Barcode from '@/components/Barcode';
import { DaysLeftBadge, KV, RefLink, SectionLabel, staleCls } from '@/components/insights/common';

const RECENT_KEY = 'bourani_recent_lookups';

const EVENT_META: Record<string, { label: string; icon: typeof Truck; tone: string }> = {
  PURCHASED: { label: 'Received from vendor', icon: PackagePlus, tone: 'bg-emerald-600/10 text-emerald-700' },
  TRANSFERRED: { label: 'Transferred', icon: Truck, tone: 'bg-blue-600/10 text-blue-700' },
  SOLD: { label: 'Sold', icon: ShoppingBag, tone: 'bg-brand-700/10 text-brand-700' },
  RETURNED_BY_CUSTOMER: { label: 'Returned by customer', icon: Undo2, tone: 'bg-amber-600/10 text-amber-700' },
  RETURNED_TO_VENDOR: { label: 'Returned to vendor', icon: Factory, tone: 'bg-violet-600/10 text-violet-700' },
  ADJUSTED: { label: 'Stock adjusted', icon: Wrench, tone: 'bg-amber-600/10 text-amber-800' },
  SALE_CANCELLED: { label: 'Sale cancelled', icon: XCircle, tone: 'bg-red-600/10 text-red-700' },
};

type Recent = Pick<ItemSummary, 'id' | 'serial' | 'barcode' | 'slab_label' | 'mrp' | 'is_highlight' | 'status'>;

function LookupInner() {
  const sp = useSearchParams();
  const { user } = useAuth();
  const isHO = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';
  const isAdmin = user?.role === 'ADMIN';

  const [item, setItem] = useState<ItemLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const autoDone = useRef<string | null>(null);

  useEffect(() => {
    try {
      setRecent(JSON.parse(sessionStorage.getItem(RECENT_KEY) || '[]'));
    } catch {
      /* ignore */
    }
  }, []);

  const pushRecent = useCallback((it: ItemLookup) => {
    if (it.cross_branch || !it.id || !it.serial || !it.barcode) return;
    setRecent((prev) => {
      const next = [{ id: it.id!, serial: it.serial!, barcode: it.barcode!, slab_label: it.slab_label, mrp: it.mrp, is_highlight: it.is_highlight, status: it.status as ItemSummary['status'] }, ...prev.filter((p) => p.id !== it.id)].slice(0, 10);
      try {
        sessionStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const lookup = useCallback(async (code: string): Promise<boolean> => {
    const c = code.trim();
    if (!c) return false;
    setLoading(true);
    setNotFound(null);
    try {
      const res = await api.get<ItemLookup>(`/items/lookup/${encodeURIComponent(c)}`);
      setItem(res);
      pushRecent(res);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setNotFound(c);
        setItem(null);
      } else toast.error(errMsg(e));
      return false;
    } finally {
      setLoading(false);
    }
  }, [pushRecent]);

  useEffect(() => {
    const code = sp.get('code');
    if (code && autoDone.current !== code) {
      autoDone.current = code;
      lookup(code);
    }
  }, [sp, lookup]);

  const adjust = async () => {
    if (!item) return;
    if (!reason.trim()) {
      toast.error('Please enter a reason');
      return;
    }
    setSaving(true);
    try {
      const target = item.status === 'DAMAGED' ? 'IN_STOCK' : 'DAMAGED';
      await api.post(`/items/${item.id}/adjust`, { status: target, reason: reason.trim() });
      toast.success(target === 'DAMAGED' ? 'Marked as damaged' : 'Restored to stock');
      setAdjustOpen(false);
      setReason('');
      if (item.barcode) await lookup(item.barcode);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const v = item?.vendor;
  const canExchange = isHO && item?.status === 'IN_STOCK';

  return (
    <div>
      <PageHeader title="Barcode Lookup" subtitle="Scan or type a barcode / serial no. to see the piece, its supplier and full history" />

      <Card className="mb-5">
        <ScanInput onScan={lookup} searchParams={{ status: '' }} keepFocus placeholder="Scan barcode — or type barcode / serial no. (e.g. 1234) and press Enter" />
        <p className="mt-2 text-xs text-slate-500">
          No scanner or label damaged? Type the short serial number printed on the tag (e.g. <span className="font-mono">#1234</span>) — suggestions appear as you type.
        </p>
        {recent.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
            <span className="mr-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              <Clock className="h-3.5 w-3.5" /> Recent
            </span>
            {recent.map((r) => (
              <button
                key={r.id}
                onClick={() => lookup(r.barcode)}
                disabled={loading}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition active:scale-[0.97] disabled:opacity-50',
                  item?.id === r.id ? 'border-brand-700/30 bg-brand-700/[0.06] text-brand-800' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                <span className="font-mono font-semibold">#{r.serial}</span>
                <span className={r.is_highlight ? 'font-semibold text-gold-700' : 'text-slate-500'}>
                  {r.is_highlight && '★ '}
                  {r.slab_label}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {loading && !item ? (
        <LookupSkeleton />
      ) : notFound && !loading ? (
        <Card>
          <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title={`No piece found for “${notFound}”`} description="Check the barcode or serial number and try again." />
        </Card>
      ) : !item ? (
        <Card>
          <EmptyState icon={<ScanSearch className="h-6 w-6" />} title="Scan a piece to begin" description="You'll see its price slab, status, current location, supplier (for exchange) and every movement since it arrived." />
        </Card>
      ) : item.cross_branch ? (
        <Card>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <SlabChip label={item.slab_label} price={item.mrp} highlight={item.is_highlight} />
              <StatusBadge status="AT_OTHER_BRANCH" />
            </div>
            <p className="text-sm text-slate-600">
              This piece belongs to another branch. For customer and supplier privacy, only quantity by price slab is shown across branches.
            </p>
            <div className="flex flex-wrap gap-2">
              {(item.availability_by_branch ?? []).map((b) => (
                <span key={b.location_id} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800">
                  {b.location_name}: <b>{b.qty}</b> pcs
                </span>
              ))}
            </div>
            <Link href="/availability">
              <Button variant="outline">Open branch availability matrix</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className={cn('grid animate-fade gap-5 lg:grid-cols-3', staleCls(loading))}>
          <div className="space-y-5 lg:col-span-2">
            {/* Item card */}
            <Card padded={false} className={cn(item.is_highlight && 'border-gold-300')}>
              <div className={cn('flex flex-wrap items-start justify-between gap-6 p-5', item.is_highlight && 'bg-gradient-to-br from-gold-50 to-white')}>
                <div className="min-w-0">
                  <SectionLabel className="flex items-center gap-2">
                    {item.category_name}
                    {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
                  </SectionLabel>
                  <div className="mt-1.5 font-mono text-[2.4rem] font-bold leading-none tracking-[-0.03em] text-slate-900">#{item.serial}</div>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    <SlabChip label={item.slab_label} price={item.mrp} highlight={item.is_highlight} />
                    <StatusBadge status={item.status} />
                    {item.age_days !== undefined && (
                      <Badge tone={item.age_days > 90 ? 'red' : item.age_days > 45 ? 'amber' : 'gray'}>{item.age_days} days old</Badge>
                    )}
                  </div>
                </div>
                {item.barcode && (
                  <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                    <Barcode value={item.barcode} height={52} width={1.6} fontSize={13} />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 border-t border-slate-200 sm:grid-cols-4">
                <Fact label="Location" value={<span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-slate-400" />{item.location_name}</span>} />
                <Fact label="MRP" value={inr(item.mrp)} highlight={item.is_highlight} />
                <Fact label="Received" value={fmtDate(item.received_at)} />
                <Fact label="Last moved" value={fmtDateTime(item.last_moved_at)} />
              </div>
              <div className="grid gap-x-8 border-t border-slate-200 px-5 py-2 sm:grid-cols-2">
                <KV label="Barcode">
                  <span className="font-mono text-[13px]">{item.barcode}</span>
                </KV>
                {item.unit_cost !== null && item.unit_cost !== undefined && <KV label="Unit cost">{inr(item.unit_cost, true)}</KV>}
              </div>
              {(isAdmin || canExchange) && (
                <div className="flex flex-wrap gap-2 border-t border-slate-200 bg-[#f8f7f5] px-5 py-3.5">
                  {canExchange && item.barcode && (
                    <Link href={`/vendor-returns/new?vendor_id=${item.vendor_id}&code=${encodeURIComponent(item.barcode)}`}>
                      <Button variant="gold" icon={<Repeat className="h-4 w-4" />}>
                        Start vendor exchange
                      </Button>
                    </Link>
                  )}
                  {isAdmin && (item.status === 'IN_STOCK' || item.status === 'DAMAGED') && (
                    <Button
                      variant={item.status === 'DAMAGED' ? 'success' : 'outline'}
                      icon={item.status === 'DAMAGED' ? <RotateCcw className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
                      onClick={() => setAdjustOpen(true)}
                      disabled={loading}
                    >
                      {item.status === 'DAMAGED' ? 'Restore to stock' : 'Mark damaged'}
                    </Button>
                  )}
                </div>
              )}
            </Card>

            {/* History timeline */}
            <Card>
              <CardHeader title="History" subtitle={`${item.history.length} event${item.history.length === 1 ? '' : 's'}`} />
              {item.history.length === 0 ? (
                <EmptyState title="No history" />
              ) : (
                <ol className="relative">
                  {item.history.map((h, i) => {
                    const meta = EVENT_META[h.event] ?? { label: h.event, icon: History, tone: 'bg-slate-100 text-slate-600' };
                    const Icon = meta.icon;
                    const last = i === item.history.length - 1;
                    return (
                      <li key={i} className="relative flex gap-4 pb-5 last:pb-0">
                        {!last && <span className="absolute left-[15px] top-9 bottom-0 w-px bg-slate-200" aria-hidden />}
                        <span className={cn('relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white', meta.tone)}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1 pt-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                            <span className="text-[13.5px] font-semibold text-slate-900">{meta.label}</span>
                            <span className="text-xs tabular-nums text-slate-500">{fmtDateTime(h.at)}</span>
                          </div>
                          <div className="mt-0.5 text-[13px] text-slate-600">
                            {h.from_location && h.to_location ? (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                {h.from_location} <ArrowRight className="h-3 w-3 text-slate-400" /> {h.to_location}
                              </span>
                            ) : (
                              h.to_location || h.from_location
                            )}
                            {h.ref_no && (
                              <>
                                {(h.from_location || h.to_location) && <span className="text-slate-300"> · </span>}
                                <RefLink refType={h.ref_type} refId={h.ref_id}>
                                  <span className="font-mono text-xs">{h.ref_no}</span>
                                </RefLink>
                              </>
                            )}
                          </div>
                          {h.note && <div className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs italic text-slate-600">“{h.note}”</div>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          </div>

          {/* Supplier card */}
          <div className="space-y-5">
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Factory className="h-4 w-4 text-brand-700" /> Supplier
                  </span>
                }
                subtitle="Who to contact for exchange"
              />
              {v ? (
                <>
                  <div className="text-[15px] font-bold text-slate-900">{v.name}</div>
                  <div className="text-xs text-slate-500">
                    <span className="font-mono">{v.code}</span>
                    {v.contact_person && ` · ${v.contact_person}`}
                  </div>
                  <div className={cn('mt-4 rounded-xl border p-3.5', (item.exchange_days_left ?? 0) < 0 ? 'border-red-200/70 bg-red-50' : (item.exchange_days_left ?? 99) <= 15 ? 'border-amber-200/70 bg-[#fdf3e1]' : 'border-slate-200 bg-slate-50')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                        <CalendarClock className="h-3.5 w-3.5" /> Exchange by
                      </span>
                      <DaysLeftBadge days={item.exchange_days_left} />
                    </div>
                    <div className="mt-1 text-lg font-bold tracking-[-0.01em] text-slate-900">{fmtDate(item.exchange_deadline)}</div>
                    {item.status !== 'IN_STOCK' && <div className="mt-1 text-xs text-slate-500">Piece is {item.status.replace(/_/g, ' ').toLowerCase()} — exchange not applicable.</div>}
                  </div>
                  <div className="mt-3 divide-y divide-slate-100">
                    {v.phone && (
                      <KV label="Phone">
                        <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                          <Phone className="h-3.5 w-3.5" />
                          {v.phone}
                        </a>
                      </KV>
                    )}
                    <KV label="GSTIN">
                      <span className="font-mono text-xs">{v.gstin || '—'}</span>
                    </KV>
                    {v.city && <KV label="City">{v.city}</KV>}
                    {item.purchase && (
                      <>
                        <KV label="Purchase no.">
                          <Link href={`/purchases/${item.purchase.id}`} className="font-mono text-brand-700 hover:underline">
                            {item.purchase.purchase_no}
                          </Link>
                        </KV>
                        <KV label="Vendor invoice">{item.purchase.vendor_invoice_no || '—'}</KV>
                        <KV label="Received on">{fmtDate(item.purchase.created_at)}</KV>
                      </>
                    )}
                    <KV label="Exchange window">{v.exchange_window_days} days</KV>
                  </div>
                </>
              ) : (
                <div className="space-y-2 text-[13.5px]">
                  <p className="text-slate-500">Supplier details and exchange deadlines are visible to head office and warehouse staff only. Contact head office to arrange an exchange.</p>
                </div>
              )}
            </Card>
            {user?.location_type && item.location_name && user.location_name !== item.location_name && item.status === 'IN_STOCK' && (
              <div className="rounded-xl border border-blue-200/70 bg-blue-50 px-4 py-3.5 text-[13.5px] text-blue-900">
                This piece is in stock at <b>{item.location_name}</b>, not at your {LOCATION_TYPE_LABEL[user.location_type]?.toLowerCase() ?? 'location'}.{' '}
                <Link href="/availability" className="font-semibold underline underline-offset-2">
                  Check branch availability
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title={item?.status === 'DAMAGED' ? 'Restore piece to stock' : 'Mark piece as damaged'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdjustOpen(false)}>
              Cancel
            </Button>
            <Button variant={item?.status === 'DAMAGED' ? 'success' : 'danger'} loading={saving} onClick={adjust}>
              {item?.status === 'DAMAGED' ? 'Restore' : 'Mark damaged'}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">
          Piece <b className="font-mono">#{item?.serial}</b> ({item?.slab_label}) at {item?.location_name}. This is recorded in the stock ledger as an adjustment.
        </p>
        <Field label="Reason" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Torn border, stain on pallu" autoFocus />
        </Field>
      </Modal>
    </div>
  );
}

/** Compact fact cell in the item card's fact row. */
function Fact({ label, value, highlight }: { label: string; value: ReactNode; highlight?: boolean }) {
  return (
    <div className={cn('min-w-0 px-5 py-3.5 shadow-[1px_0_0_#f2f0ed,0_1px_0_#f2f0ed]', highlight && 'bg-gold-50/70')}>
      <SectionLabel>{label}</SectionLabel>
      <div className={cn('mt-1 truncate text-[13.5px] font-semibold', highlight ? 'text-gold-800' : 'text-slate-900')}>{value}</div>
    </div>
  );
}

/** Placeholder shaped like the lookup result (item card + timeline | supplier card). */
function LookupSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-3" role="status" aria-label="Looking up">
      <div className="space-y-5 lg:col-span-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-start justify-between gap-6 p-5">
            <div className="space-y-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-10 w-36" />
              <div className="flex gap-2">
                <Skeleton className="h-6 w-16 rounded-full" />
                <Skeleton className="h-6 w-20 rounded-full" />
                <Skeleton className="h-6 w-24 rounded-full" />
              </div>
            </div>
            <Skeleton className="h-20 w-48" />
          </div>
          <div className="grid grid-cols-2 border-t border-slate-200 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2 px-5 py-3.5">
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <Skeleton className="mb-5 h-4 w-24" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex gap-4 pb-5 last:pb-0">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2 pt-1">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
    </div>
  );
}

export default function LookupPage() {
  return (
    <Suspense fallback={<LookupSkeleton />}>
      <LookupInner />
    </Suspense>
  );
}
