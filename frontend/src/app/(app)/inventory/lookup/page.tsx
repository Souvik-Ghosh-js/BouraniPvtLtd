'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  ScanSearch, Factory, Phone, MapPin, CalendarClock, History, PackagePlus, Truck, ShoppingBag, Undo2, Wrench, XCircle, Repeat, ShieldAlert, RotateCcw, Clock,
} from 'lucide-react';
import { api, errMsg, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, inr, LOCATION_TYPE_LABEL } from '@/lib/format';
import type { ItemSummary } from '@/lib/types';
import type { ItemLookup } from '@/lib/insights';
import { Badge, Button, Card, CardHeader, EmptyState, Field, LoadingBlock, Modal, PageHeader, SlabChip, StatusBadge, Textarea, cn } from '@/components/ui';
import ScanInput from '@/components/ScanInput';
import Barcode from '@/components/Barcode';
import { DaysLeftBadge, KV, RefLink } from '@/components/insights/common';

const RECENT_KEY = 'bourani_recent_lookups';

const EVENT_META: Record<string, { label: string; icon: typeof Truck; tone: string }> = {
  PURCHASED: { label: 'Received from vendor', icon: PackagePlus, tone: 'bg-emerald-100 text-emerald-700' },
  TRANSFERRED: { label: 'Transferred', icon: Truck, tone: 'bg-sky-100 text-sky-700' },
  SOLD: { label: 'Sold', icon: ShoppingBag, tone: 'bg-brand-100 text-brand-700' },
  RETURNED_BY_CUSTOMER: { label: 'Returned by customer', icon: Undo2, tone: 'bg-amber-100 text-amber-700' },
  RETURNED_TO_VENDOR: { label: 'Returned to vendor', icon: Factory, tone: 'bg-violet-100 text-violet-700' },
  ADJUSTED: { label: 'Stock adjusted', icon: Wrench, tone: 'bg-amber-100 text-amber-800' },
  SALE_CANCELLED: { label: 'Sale cancelled', icon: XCircle, tone: 'bg-red-100 text-red-700' },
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
    setRecent((prev) => {
      const next = [{ id: it.id, serial: it.serial, barcode: it.barcode, slab_label: it.slab_label, mrp: it.mrp, is_highlight: it.is_highlight, status: it.status }, ...prev.filter((p) => p.id !== it.id)].slice(0, 10);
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
      await lookup(item.barcode);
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
      <PageHeader icon={<ScanSearch className="h-5 w-5" />} title="Barcode Lookup" subtitle="Scan or type a barcode / serial no. to see the piece, its supplier and full history" />

      <Card className="mb-6">
        <ScanInput onScan={lookup} searchParams={{ status: '' }} keepFocus placeholder="Scan barcode — or type barcode / serial no. (e.g. 1234) and press Enter" />
        <p className="mt-2 text-xs text-slate-500">
          No scanner or label damaged? Type the short serial number printed on the tag (e.g. <span className="font-mono">#1234</span>) — suggestions appear as you type.
        </p>
        {recent.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
              <Clock className="h-3.5 w-3.5" /> Recent:
            </span>
            {recent.map((r) => (
              <button
                key={r.id}
                onClick={() => lookup(r.barcode)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition hover:border-brand-300 hover:bg-brand-50',
                  item?.id === r.id ? 'border-brand-300 bg-brand-50' : 'border-slate-200 bg-white',
                )}
              >
                <span className="font-mono font-semibold">#{r.serial}</span>
                <span className={r.is_highlight ? 'text-gold-700' : 'text-slate-500'}>{r.slab_label}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {loading ? (
        <LoadingBlock label="Looking up…" />
      ) : notFound ? (
        <Card>
          <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title={`No piece found for “${notFound}”`} description="Check the barcode or serial number and try again." />
        </Card>
      ) : !item ? (
        <Card>
          <EmptyState icon={<ScanSearch className="h-6 w-6" />} title="Scan a piece to begin" description="You'll see its price slab, status, current location, supplier (for exchange) and every movement since it arrived." />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Item card */}
            <Card className={cn(item.is_highlight && 'border-gold-300 bg-gradient-to-br from-gold-50 to-white')}>
              <div className="flex flex-wrap items-start justify-between gap-6">
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{item.category_name}</div>
                  <div className="mt-1 font-mono text-4xl font-bold tracking-tight text-slate-900">#{item.serial}</div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <SlabChip label={item.slab_label} price={item.mrp} highlight={item.is_highlight} />
                    <StatusBadge status={item.status} />
                    <Badge tone={item.age_days > 90 ? 'red' : item.age_days > 45 ? 'amber' : 'gray'}>{item.age_days} days old</Badge>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                  <Barcode value={item.barcode} height={56} width={1.6} fontSize={13} />
                </div>
              </div>
              <div className="mt-5 grid gap-x-8 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <KV label="Current location">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {item.location_name}
                  </span>
                </KV>
                <KV label="MRP">{inr(item.mrp)}</KV>
                <KV label="Received">{fmtDate(item.received_at)}</KV>
                <KV label="Last moved">{fmtDateTime(item.last_moved_at)}</KV>
                {item.unit_cost !== null && item.unit_cost !== undefined && <KV label="Unit cost">{inr(item.unit_cost, true)}</KV>}
                <KV label="Barcode">
                  <span className="font-mono">{item.barcode}</span>
                </KV>
              </div>
              {(isAdmin || canExchange) && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  {canExchange && (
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
                    >
                      {item.status === 'DAMAGED' ? 'Restore to stock' : 'Mark damaged'}
                    </Button>
                  )}
                </div>
              )}
            </Card>

            {/* History */}
            <Card>
              <CardHeader title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-slate-400" /> History</span>} subtitle={`${item.history.length} event(s)`} />
              {item.history.length === 0 ? (
                <EmptyState title="No history" />
              ) : (
                <ol className="relative ml-4 border-l border-slate-200">
                  {item.history.map((h, i) => {
                    const meta = EVENT_META[h.event] ?? { label: h.event, icon: History, tone: 'bg-slate-100 text-slate-600' };
                    const Icon = meta.icon;
                    return (
                      <li key={i} className="mb-5 ml-6 last:mb-0">
                        <span className={cn('absolute -left-4 flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-white', meta.tone)}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-slate-900">{meta.label}</span>
                          <span className="text-xs text-slate-500">{fmtDateTime(h.at)}</span>
                        </div>
                        <div className="mt-0.5 text-sm text-slate-600">
                          {h.from_location && h.to_location ? (
                            <>
                              {h.from_location} → {h.to_location}
                            </>
                          ) : (
                            h.to_location || h.from_location
                          )}
                          {h.ref_no && (
                            <>
                              {(h.from_location || h.to_location) && ' · '}
                              <RefLink refType={h.ref_type} refId={h.ref_id}>
                                <span className="font-mono">{h.ref_no}</span>
                              </RefLink>
                            </>
                          )}
                        </div>
                        {h.note && <div className="mt-1 text-xs italic text-slate-500">“{h.note}”</div>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          </div>

          {/* Vendor card */}
          <div className="space-y-6">
            <Card className="border-brand-200">
              <CardHeader title={<span className="flex items-center gap-2"><Factory className="h-4 w-4 text-brand-700" /> Supplier</span>} subtitle="Who to contact for exchange" />
              {v ? (
                <>
                  <div className="text-lg font-semibold text-slate-900">{v.name}</div>
                  <div className="text-xs text-slate-500">
                    {v.code}
                    {v.contact_person && ` · ${v.contact_person}`}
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
                  <div className={cn('mt-4 rounded-lg p-3', (item.exchange_days_left ?? 0) < 0 ? 'bg-red-50' : (item.exchange_days_left ?? 99) <= 15 ? 'bg-amber-50' : 'bg-slate-50')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm text-slate-600">
                        <CalendarClock className="h-4 w-4" /> Exchange by
                      </span>
                      <DaysLeftBadge days={item.exchange_days_left} />
                    </div>
                    <div className="mt-1 text-lg font-semibold text-slate-900">{fmtDate(item.exchange_deadline)}</div>
                    {item.status !== 'IN_STOCK' && <div className="mt-1 text-xs text-slate-500">Piece is {item.status.replace(/_/g, ' ').toLowerCase()} — exchange not applicable.</div>}
                  </div>
                </>
              ) : (
                <div className="space-y-2 text-sm">
                  {item.vendor_name && <div className="text-lg font-semibold text-slate-900">{item.vendor_name}</div>}
                  <p className="text-slate-500">Full supplier details and exchange deadlines are visible to head office / warehouse staff. Contact head office to arrange an exchange.</p>
                  {item.exchange_deadline && (
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                      <span>Exchange by {fmtDate(item.exchange_deadline)}</span>
                      <DaysLeftBadge days={item.exchange_days_left} />
                    </div>
                  )}
                </div>
              )}
            </Card>
            {user?.location_type && item.location_name && user.location_name !== item.location_name && item.status === 'IN_STOCK' && (
              <Card className="bg-sky-50/60">
                <p className="text-sm text-sky-900">
                  This piece is in stock at <b>{item.location_name}</b>, not at your {LOCATION_TYPE_LABEL[user.location_type]?.toLowerCase() ?? 'location'}.{' '}
                  <Link href="/availability" className="font-medium underline">
                    Check branch availability
                  </Link>
                </p>
              </Card>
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

export default function LookupPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <LookupInner />
    </Suspense>
  );
}
