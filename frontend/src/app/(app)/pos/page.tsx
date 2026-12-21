'use client';

import {
  BadgePercent, Banknote, Check, CheckCircle2, CreditCard, Download, Keyboard, Layers, MessageCircle, Plus, Printer, Receipt, RotateCcw,
  ShoppingCart, Smartphone, Split, Star, Store, TicketPercent, Trash2, User as UserIcon, Wallet, X, Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import RoleGate from '@/components/RoleGate';
import ScanInput from '@/components/ScanInput';
import SlabPicker from '@/components/SlabPicker';
import LocationSelect from '@/components/LocationSelect';
import { Badge, Button, Card, cn, EmptyState, Input, Modal, Skeleton, SlabChip, Spinner, Td, Th } from '@/components/ui';
import { SectionLabel } from '@/components/ops/shared';
import type { SaleDetail, StockSummary } from '@/components/ops/types';
import { round2, slabSort, summarizeBySlab, toastErr } from '@/components/ops/utils';
import { api, errMsg, openAuthedFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { inr, PAYMENT_LABEL } from '@/lib/format';
import { beepError, beepOk } from '@/lib/sound';
import type { CreditNote, ItemSummary, PaymentMode } from '@/lib/types';

type TenderMode = Exclude<PaymentMode, 'CREDIT_NOTE'>;
interface PayRow { key: number; mode: TenderMode; amount: string; reference: string }
interface CnRow { code: string; amount: number; balance: number; customer?: string | null }

const MODES: { mode: TenderMode; label: string; icon: typeof Banknote }[] = [
  { mode: 'CASH', label: 'Cash', icon: Banknote },
  { mode: 'UPI', label: 'UPI', icon: Smartphone },
  { mode: 'CARD', label: 'Card', icon: CreditCard },
];

const POS_LOC_KEY = 'bourani_pos_location';
let rowKey = 1;

export default function PosPage() {
  return (
    <RoleGate roles={['ADMIN', 'STORE']}>
      <Pos />
    </RoleGate>
  );
}

function Pos() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const [adminLoc, setAdminLoc] = useState<number | ''>('');
  const locationId = isStore ? (user?.location_id ?? null) : adminLoc || null;

  useEffect(() => {
    if (isStore) return;
    const saved = window.localStorage.getItem(POS_LOC_KEY);
    if (saved) setAdminLoc(Number(saved));
  }, [isStore]);

  const { data: stock, mutate: mutateStock, isLoading: stockLoading } = useApi<StockSummary>(locationId ? '/stock/summary' : null, { location_id: locationId });

  /* ---------------------------------------------------------------- state */
  const [cart, setCart] = useState<ItemSummary[]>([]);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [discountStr, setDiscountStr] = useState('');
  const [mode, setMode] = useState<TenderMode>('CASH');
  const [simpleRef, setSimpleRef] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState<PayRow[]>([]);
  const [cns, setCns] = useState<CnRow[]>([]);
  const [cnCode, setCnCode] = useState('');
  const [cnBusy, setCnBusy] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sale: SaleDetail; change: number } | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [waLink, setWaLink] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  /* ---------------------------------------------------------------- derived */
  const gross = useMemo(() => round2(cart.reduce((a, c) => a + Number(c.mrp), 0)), [cart]);
  const discountRaw = Number(discountStr) || 0;
  const discount = Math.min(Math.max(0, discountRaw), gross);
  const discountInvalid = discountRaw < 0 || discountRaw > gross;
  const net = round2(gross - discount);
  const cnTotal = round2(cns.reduce((a, c) => a + c.amount, 0));
  const dueAfterCn = round2(net - cnTotal);

  const payments = useMemo(() => {
    const list: { mode: PaymentMode; amount: number; reference?: string; credit_note_code?: string }[] = cns.map((c) => ({ mode: 'CREDIT_NOTE', amount: c.amount, credit_note_code: c.code }));
    if (split) {
      rows.forEach((r) => {
        const amt = round2(Number(r.amount) || 0);
        if (amt > 0) list.push({ mode: r.mode, amount: amt, reference: r.reference.trim() || undefined });
      });
    } else if (dueAfterCn > 0) {
      list.push({ mode, amount: dueAfterCn, reference: simpleRef.trim() || undefined });
    }
    return list;
  }, [cns, split, rows, dueAfterCn, mode, simpleRef]);

  const paid = round2(payments.reduce((a, p) => a + p.amount, 0));
  const remaining = round2(net - paid);
  const phoneValid = phone === '' || /^\d{10}$/.test(phone);
  const cashChange = !split && mode === 'CASH' && Number(cashReceived) > 0 ? round2(Number(cashReceived) - dueAfterCn) : null;
  const canComplete = !!locationId && cart.length > 0 && Math.abs(remaining) < 0.01 && phoneValid && !discountInvalid && !busy;
  const cartIds = useMemo(() => cart.map((c) => c.id), [cart]);
  const cartBySlab = useMemo(() => summarizeBySlab(cart), [cart]);

  const tiles = useMemo(() => {
    const inCart: Record<number, number> = {};
    cart.forEach((c) => (inCart[c.price_slab_id] = (inCart[c.price_slab_id] || 0) + 1));
    return (stock?.slabs ?? [])
      .filter((s) => s.in_stock > 0 || s.is_highlight)
      .map((s) => ({ ...s, avail: s.in_stock - (inCart[s.price_slab_id] || 0) }))
      .sort(slabSort);
  }, [stock, cart]);

  /* ---------------------------------------------------------------- cart ops */
  const addItems = (items: ItemSummary[]) => setCart((c) => [...items.filter((i) => !c.some((x) => x.id === i.id)).reverse(), ...c]);
  const removeItem = (id: number) => setCart((c) => c.filter((x) => x.id !== id));

  const onScan = async (code: string) => {
    if (!locationId) {
      toast.error('Select a store first');
      return false;
    }
    try {
      const item = await api.post<ItemSummary>('/items/scan', { code, purpose: 'SALE', location_id: locationId });
      if (cart.some((c) => c.id === item.id)) {
        toast.warning(`#${item.serial} is already in this bill`);
        return false;
      }
      addItems([item]);
      return true;
    } catch (e) {
      toastErr(e);
      return false;
    }
  };

  const pickOne = async (slabId: number) => {
    if (!locationId || picking) return;
    setPicking(slabId);
    try {
      const items = await api.post<ItemSummary[]>('/items/pick', { location_id: locationId, price_slab_id: slabId, qty: 1, exclude_ids: cartIds });
      if (items[0]) {
        addItems(items);
        beepOk();
        toast.success(`Added #${items[0].serial} · ${items[0].slab_label}`, { duration: 1500 });
      }
    } catch (e) {
      beepError();
      toastErr(e);
    } finally {
      setPicking(null);
    }
  };

  const changeLocation = (id: number | '') => {
    if (cart.length && !window.confirm('Changing the store will clear the current bill. Continue?')) return;
    resetSale();
    setAdminLoc(id);
    if (id) window.localStorage.setItem(POS_LOC_KEY, String(id));
  };

  /* ---------------------------------------------------------------- payments */
  const toggleSplit = () => {
    if (!split) {
      setRows([{ key: rowKey++, mode, amount: dueAfterCn > 0 ? String(dueAfterCn) : '', reference: simpleRef }]);
      setSplit(true);
    } else {
      setRows([]);
      setSplit(false);
    }
  };
  const updateRow = (key: number, patch: Partial<PayRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const used = new Set(rows.map((r) => r.mode));
    const next = MODES.find((m) => !used.has(m.mode))?.mode ?? 'CASH';
    setRows((rs) => [...rs, { key: rowKey++, mode: next, amount: remaining > 0 ? String(remaining) : '', reference: '' }]);
  };

  const applyCreditNote = async () => {
    const code = cnCode.trim().toUpperCase();
    if (!code) return;
    if (cns.some((c) => c.code === code)) return toast.warning('This credit note is already applied');
    const due = split ? remaining : dueAfterCn;
    if (due <= 0) return toast.warning('Nothing left to pay');
    setCnBusy(true);
    try {
      const cn = await api.get<CreditNote>(`/credit-notes/${encodeURIComponent(code)}`);
      if (cn.status !== 'ACTIVE') throw new Error(`Credit note is ${cn.status.toLowerCase()}`);
      if (cn.same_store === false && cn.cross_store_allowed === false) {
        throw new Error('This credit note can only be redeemed at its issuing store');
      }
      if (Number(cn.balance) <= 0) throw new Error('Credit note has no balance left');
      if (cn.customer_verification_required && !phone) {
        toast.info('Enter the customer’s 10-digit mobile number to verify and redeem this credit note');
      }
      const amount = round2(Math.min(Number(cn.balance), due));
      setCns((c) => [...c, { code: cn.code, amount, balance: Number(cn.balance), customer: cn.customer_name ?? null }]);
      if (split) {
        // reduce the last tender row so totals still match
        setRows((rs) => {
          let left = amount;
          return [...rs].reverse().map((r) => {
            const a = Number(r.amount) || 0;
            if (left <= 0 || a <= 0) return r;
            const cut = Math.min(a, left);
            left = round2(left - cut);
            return { ...r, amount: String(round2(a - cut) || '') };
          }).reverse();
        });
      }
      setCnCode('');
      toast.success(`Credit note applied: ${inr(amount, true)}`);
    } catch (e) {
      toastErr(e);
    } finally {
      setCnBusy(false);
    }
  };

  /* ---------------------------------------------------------------- complete */
  const complete = async () => {
    if (done || busy) return;
    if (!canComplete) {
      if (cart.length && Math.abs(remaining) >= 0.01) toast.warning(remaining > 0 ? `${inr(remaining, true)} still due` : `Overpaid by ${inr(-remaining, true)}`);
      return;
    }
    setBusy(true);
    try {
      const sale = await api.post<SaleDetail>('/sales', {
        location_id: locationId,
        item_ids: cartIds,
        customer_name: name.trim() || undefined,
        customer_phone: phone || undefined,
        discount_amount: discount || 0,
        payments,
      });
      setDone({ sale, change: cashChange && cashChange > 0 ? cashChange : 0 });
      setWaLink(sale.whatsapp && !sale.whatsapp.sent && sale.whatsapp.whatsapp_link ? sale.whatsapp.whatsapp_link : null);
      if (sale.whatsapp?.sent) {
        toast.success('Invoice PDF sent automatically to customer’s WhatsApp');
      } else if (sale.whatsapp?.mode === 'fallback_link') {
        toast.warning('Bill saved. WhatsApp Cloud API is not configured yet — use the WhatsApp button to share.');
      } else if (sale.whatsapp?.mode === 'template' && sale.whatsapp.error) {
        toast.error(`Bill saved, but WhatsApp send failed: ${sale.whatsapp.error}`);
      }
      mutateStock();
    } catch (e) {
      toastErr(e);
    } finally {
      setBusy(false);
    }
  };

  const completeRef = useRef(complete);
  useEffect(() => {
    completeRef.current = complete;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F9' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        completeRef.current();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  function resetSale() {
    setCart([]);
    setPhone('');
    setName('');
    setDiscountStr('');
    setMode('CASH');
    setSimpleRef('');
    setCashReceived('');
    setSplit(false);
    setRows([]);
    setCns([]);
    setCnCode('');
  }

  const newSale = () => {
    resetSale();
    setDone(null);
    setWaLink(null);
    setScanKey((k) => k + 1);
  };

  const sendWhatsApp = async () => {
    if (!done) return;
    setWaBusy(true);
    try {
      const r = await api.post<{ sent: boolean; whatsapp_link?: string }>(`/sales/${done.sale.id}/whatsapp`, done.sale.customer_phone ? { phone: done.sale.customer_phone } : {});
      if (r.sent) toast.success('Invoice sent on WhatsApp');
      else if (r.whatsapp_link) {
        const w = window.open(r.whatsapp_link, '_blank');
        if (!w) setWaLink(r.whatsapp_link);
      }
    } catch (e) {
      toastErr(e);
    } finally {
      setWaBusy(false);
    }
  };

  const openPdf = async (saleId: number) => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await openAuthedFile(`/sales/${saleId}/pdf`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPdfBusy(false);
    }
  };

  const settled = Math.abs(remaining) < 0.01;

  /* ---------------------------------------------------------------- render */
  return (
    <div className={cn('flex flex-col lg:h-[calc(100dvh-7rem)] lg:pb-0', locationId && 'pb-24')}>
      {/* header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.35rem,2.4vw,1.7rem)] font-extrabold tracking-[-0.02em] text-slate-900">POS Billing</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            <span>Scan, tap a price tile, or add by slab</span>
            <span className="hidden items-center gap-1 text-xs text-slate-400 md:inline-flex">
              <Keyboard className="h-3.5 w-3.5" /> <Kbd>F9</Kbd> / <Kbd>Ctrl+Enter</Kbd> complete sale
            </span>
          </p>
        </div>
        {isStore ? (
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-[13px] font-semibold text-slate-700 shadow-card">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <Store className="h-3.5 w-3.5 text-slate-400" /> {user?.location_name || 'My store'}
          </span>
        ) : (
          <div className="flex items-center gap-2">
            <Store className="h-4 w-4 text-slate-400" />
            <LocationSelect value={adminLoc} onChange={changeLocation} types={['COMPANY_STORE', 'FRANCHISE', 'WHOLESALE']} allLabel="Select billing store…" className="w-64" />
          </div>
        )}
      </div>

      {!locationId ? (
        <Card>
          <EmptyState
            icon={<Store className="h-6 w-6" />}
            title={isStore ? 'Your account is not linked to a store' : 'Select a store to start billing'}
            description={isStore ? 'Ask the head office admin to assign your store location.' : 'Bills are created against the selected store’s stock.'}
          />
        </Card>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
          {/* ------------------------------------------------ LEFT */}
          <div className="flex min-h-0 flex-col gap-4">
            <Card className="relative z-20 space-y-4 !overflow-visible">
              <ScanInput key={scanKey} onScan={onScan} searchParams={{ location_id: locationId }} disabled={!!done} />
              <p className="-mt-1.5 text-xs leading-relaxed text-slate-500">
                Scanner or keyboard: type the full barcode or the <b className="font-semibold text-slate-700">serial no. printed on the tag</b> (e.g. <span className="font-mono">#1234</span>) and press Enter. No scanner / tag missing? Tap a price tile below.
              </p>
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <SectionLabel icon={<Zap />}>Quick add · oldest piece first</SectionLabel>
                  <Button size="sm" variant="secondary" icon={<Layers className="h-3.5 w-3.5" />} onClick={() => setPickerOpen(true)}>
                    Add by slab qty
                  </Button>
                </div>
                {stockLoading ? (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(108px,1fr))] gap-2">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <Skeleton key={i} className={cn('h-[62px] rounded-xl', i === 0 && 'col-span-2')} />
                    ))}
                  </div>
                ) : tiles.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[13px] text-slate-500">No stock at this store.</p>
                ) : (
                  <div className="grid max-h-[148px] grid-cols-[repeat(auto-fill,minmax(108px,1fr))] gap-2 overflow-y-auto p-0.5">
                    {tiles.map((t) => {
                      const disabled = t.avail <= 0 || picking !== null;
                      const low = t.avail > 0 && t.avail <= 3;
                      return (
                        <button
                          key={t.price_slab_id}
                          onClick={() => pickOne(t.price_slab_id)}
                          disabled={disabled}
                          title={`${t.slab_label} — ${t.avail} available`}
                          className={cn(
                            'relative flex h-[62px] flex-col items-start justify-center rounded-xl border px-3 text-left transition-all duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0',
                            t.is_highlight
                              ? 'col-span-2 border-gold-400 bg-gradient-to-br from-gold-100 via-gold-200 to-gold-300 px-4 text-gold-900 shadow-[0_2px_10px_rgb(232_181_46/0.28)] hover:-translate-y-px hover:shadow-[0_6px_18px_rgb(232_181_46/0.38)]'
                              : 'border-slate-200 bg-white text-slate-800 hover:-translate-y-px hover:border-brand-300 hover:shadow-lift',
                            picking === t.price_slab_id && 'opacity-100',
                          )}
                        >
                          <span className={cn('flex items-center gap-1 font-extrabold leading-none tracking-[-0.02em] tabular-nums', t.is_highlight ? 'text-[1.4rem]' : 'text-[1.05rem]')}>
                            {t.is_highlight && <Star className="h-4 w-4" fill="currentColor" />}₹{t.price.toLocaleString('en-IN')}
                          </span>
                          <span className={cn('mt-1 truncate text-[11px] font-medium', t.is_highlight ? 'text-gold-800' : low ? 'text-amber-700' : 'text-slate-500')}>
                            {t.category_name} · {t.avail} left
                          </span>
                          {picking === t.price_slab_id && <Spinner className="absolute right-2 top-2 h-4 w-4" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>

            <Card padded={false} className="flex min-h-[280px] flex-1 flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-[14.5px] font-bold text-slate-900">Bill items</h3>
                  <Badge tone="brand">{cart.length}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {cartBySlab.map((s) => (
                    <SlabChip key={s.price_slab_id} size="sm" price={s.price} highlight={s.is_highlight} label={`${s.slab_label} × ${s.qty}`} />
                  ))}
                  {cart.length > 0 && (
                    <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => window.confirm('Clear all items from this bill?') && resetSale()}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {cart.length === 0 ? (
                  <EmptyState icon={<ShoppingCart className="h-6 w-6" />} title="Bill is empty" description="Scan a tag, type the serial number, or tap a price tile to add pieces." />
                ) : (
                  <table className="min-w-full border-collapse text-sm">
                    <thead className="sticky top-0 z-10 bg-[#f8f7f5]">
                      <tr>
                        <Th className="w-12">#</Th>
                        <Th>Serial</Th>
                        <Th className="hidden sm:table-cell">Barcode</Th>
                        <Th>Slab</Th>
                        <Th align="right">Price</Th>
                        <Th className="w-12" />
                      </tr>
                    </thead>
                    <tbody className="[&>tr:last-child>td]:border-b-0">
                      {cart.map((it, i) => (
                        <tr key={it.id} className={cn('animate-fade transition-colors hover:bg-slate-50/70', i === 0 && 'bg-emerald-50/60 hover:bg-emerald-50/60')}>
                          <Td className="text-xs text-slate-400 tabular-nums">{cart.length - i}</Td>
                          <Td className="font-mono text-[15px] font-bold text-slate-900">#{it.serial}</Td>
                          <Td className="hidden font-mono text-xs text-slate-500 sm:table-cell">{it.barcode}</Td>
                          <Td>
                            <SlabChip size="sm" label={it.slab_label} price={it.mrp} highlight={it.is_highlight} />
                          </Td>
                          <Td align="right" className="font-semibold text-slate-900">{inr(it.mrp)}</Td>
                          <Td align="right" className="px-2">
                            <button onClick={() => removeItem(it.id)} className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label={`Remove #${it.serial}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          </div>

          {/* ------------------------------------------------ RIGHT: bill panel */}
          <Card padded={false} className="flex min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-slate-900">
                <Receipt className="h-4 w-4 text-brand-700" /> Bill
              </h3>
              <span className="text-xs text-slate-500">
                {cart.length} item{cart.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {/* customer */}
              <section>
                <SectionLabel icon={<UserIcon />} className="mb-2">Customer</SectionLabel>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Input
                      value={phone}
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="Mobile (10 digits)"
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      invalid={!phoneValid}
                      className="font-mono tracking-wide"
                    />
                    {!phoneValid && <p className="mt-1 text-[11px] text-red-600">Enter all 10 digits</p>}
                  </div>
                  <Input value={name} placeholder="Name (optional)" onChange={(e) => setName(e.target.value)} />
                </div>
              </section>

              {/* discount */}
              <section>
                <SectionLabel icon={<BadgePercent />} className="mb-2">Discount (₹)</SectionLabel>
                <Input type="number" min={0} max={gross} step="1" value={discountStr} placeholder="0" onChange={(e) => setDiscountStr(e.target.value)} invalid={discountInvalid} className="tabular-nums" />
                {discountInvalid && <p className="mt-1 text-[11px] text-red-600">Discount must be between ₹0 and the bill amount</p>}
              </section>

              {/* payment */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <SectionLabel icon={<Wallet />}>Payment</SectionLabel>
                  <button
                    onClick={toggleSplit}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors',
                      split ? 'bg-brand-700/10 text-brand-800' : 'text-brand-700 hover:bg-brand-700/[0.06]',
                    )}
                  >
                    <Split className="h-3.5 w-3.5" /> {split ? 'Single payment' : 'Split payment'}
                  </button>
                </div>

                {!split ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      {MODES.map(({ mode: m, label, icon: Icon }) => (
                        <button
                          key={m}
                          onClick={() => setMode(m)}
                          aria-pressed={mode === m}
                          className={cn(
                            'flex h-11 items-center justify-center gap-2 rounded-full border-[1.5px] text-[13.5px] font-semibold transition-all duration-150 active:scale-[0.97]',
                            mode === m ? 'border-brand-700 bg-brand-700 text-white shadow-brand' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                          )}
                        >
                          <Icon className="h-4 w-4" /> {label}
                        </button>
                      ))}
                    </div>
                    {mode === 'CASH' ? (
                      <div className="flex items-center gap-2">
                        <Input type="number" min={0} value={cashReceived} placeholder="Cash received (optional)" onChange={(e) => setCashReceived(e.target.value)} className="tabular-nums" />
                        {cashChange !== null && (
                          <div className={cn('animate-fade whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-semibold tabular-nums', cashChange >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
                            {cashChange >= 0 ? `Return ${inr(cashChange, true)}` : `Short ${inr(-cashChange, true)}`}
                          </div>
                        )}
                      </div>
                    ) : (
                      <Input value={simpleRef} placeholder={mode === 'UPI' ? 'UPI ref / UTR (optional)' : 'Card last 4 / approval code (optional)'} onChange={(e) => setSimpleRef(e.target.value)} />
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {rows.map((r) => (
                      <div key={r.key} className="animate-fade rounded-xl border border-slate-200 p-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex shrink-0 rounded-full bg-slate-100 p-0.5">
                            {MODES.map(({ mode: m, label }) => (
                              <button
                                key={m}
                                onClick={() => updateRow(r.key, { mode: m })}
                                className={cn('rounded-full px-2.5 py-1 text-xs font-semibold transition-all', r.mode === m ? 'bg-white text-brand-800 shadow-[0_1px_3px_rgb(40_20_25/0.12)]' : 'text-slate-500 hover:text-slate-800')}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <Input type="number" min={0} value={r.amount} placeholder="Amount" onChange={(e) => updateRow(r.key, { amount: e.target.value })} className="h-9 tabular-nums" />
                          <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Remove payment">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        {(r.mode !== 'CASH' || remaining > 0) && (
                          <div className="mt-2 flex items-center gap-2">
                            {r.mode !== 'CASH' && <Input value={r.reference} placeholder={r.mode === 'UPI' ? 'UPI ref / UTR' : 'Card ref'} onChange={(e) => updateRow(r.key, { reference: e.target.value })} className="h-8 text-xs" />}
                            {remaining > 0 && (
                              <button onClick={() => updateRow(r.key, { amount: String(round2((Number(r.amount) || 0) + remaining)) })} className="ml-auto whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-700/[0.06]">
                                + fill {inr(remaining, true)}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={addRow} className="w-full">
                      Add payment row
                    </Button>
                  </div>
                )}
              </section>

              {/* credit note */}
              <section>
                <SectionLabel icon={<TicketPercent />} className="mb-2">Redeem credit note</SectionLabel>
                <div className="flex gap-2">
                  <Input value={cnCode} placeholder="CN code e.g. CN261219…" onChange={(e) => setCnCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && !cnBusy && applyCreditNote()} className="font-mono uppercase" />
                  <Button variant="secondary" onClick={applyCreditNote} loading={cnBusy} disabled={!cnCode.trim() || !cart.length} className="h-10">
                    Apply
                  </Button>
                </div>
                {cns.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {cns.map((c) => (
                      <li key={c.code} className="flex animate-fade items-center justify-between rounded-xl border border-violet-200/70 bg-violet-50 px-3 py-2 text-sm">
                        <div>
                          <div className="font-mono font-semibold text-violet-900">{c.code}</div>
                          <div className="text-[11px] text-violet-700">
                            Balance {inr(c.balance, true)}
                            {c.customer ? ` · ${c.customer}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-violet-900">− {inr(c.amount, true)}</span>
                          <button onClick={() => setCns((x) => x.filter((y) => y.code !== c.code))} className="rounded-lg p-1 text-violet-400 transition-colors hover:bg-violet-100 hover:text-violet-700" aria-label="Remove credit note">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* totals + complete */}
            <div className="border-t border-slate-200 bg-[#fcfbfa] p-5">
              <div className="space-y-1 text-[13.5px]">
                <div className="flex justify-between text-slate-600">
                  <span>Gross ({cart.length} pcs)</span>
                  <span className="tabular-nums">{inr(gross, true)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="tabular-nums">− {inr(discount, true)}</span>
                  </div>
                )}
                {cnTotal > 0 && (
                  <div className="flex justify-between text-violet-700">
                    <span>Credit note</span>
                    <span className="tabular-nums">− {inr(cnTotal, true)}</span>
                  </div>
                )}
              </div>
              <div className="mt-3 flex items-end justify-between gap-3 border-t border-dashed border-slate-300 pt-3">
                <span className="pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Net payable</span>
                <span key={net} className="animate-scale text-[2.5rem] font-extrabold leading-none tracking-[-0.03em] text-brand-800 tabular-nums">
                  {inr(net, true)}
                </span>
              </div>
              {cart.length > 0 && (
                <div
                  className={cn(
                    'mt-3 flex animate-fade items-center justify-between rounded-full px-4 py-2 text-[13px] font-semibold',
                    settled ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200' : remaining > 0 ? 'bg-[#fdf3e1] text-[#6b4300] ring-1 ring-amber-200' : 'bg-red-50 text-red-800 ring-1 ring-red-200',
                  )}
                >
                  <span>{settled ? 'Fully paid' : remaining > 0 ? 'Remaining due' : 'Overpaid'}</span>
                  <span className="tabular-nums">
                    {settled ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-4 w-4" />
                        {payments.map((p) => PAYMENT_LABEL[p.mode]).filter((v, i, a) => a.indexOf(v) === i).join(' + ') || '—'}
                      </span>
                    ) : (
                      inr(Math.abs(remaining), true)
                    )}
                  </span>
                </div>
              )}
              <Button size="xl" variant="success" className="mt-3 w-full" onClick={complete} disabled={!canComplete} loading={busy} icon={<Receipt className="h-5 w-5" />}>
                {busy ? 'Completing…' : 'Complete sale'}
                <kbd className="ml-1 rounded-md bg-white/20 px-1.5 py-0.5 font-mono text-xs">F9</kbd>
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* mobile / tablet quick bar */}
      {locationId && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/90 px-4 py-3 shadow-[0_-4px_24px_rgb(40_20_25/0.06)] backdrop-blur-xl lg:hidden print:hidden">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Net · {cart.length} pcs{!settled && cart.length > 0 ? ` · ${remaining > 0 ? 'due' : 'over'} ${inr(Math.abs(remaining), true)}` : ''}
              </div>
              <div className="text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em] text-brand-800 tabular-nums">{inr(net, true)}</div>
            </div>
            <Button size="lg" variant="success" onClick={complete} disabled={!canComplete} loading={busy} icon={<Receipt className="h-4 w-4" />}>
              Complete sale
            </Button>
          </div>
        </div>
      )}

      <SlabPicker open={pickerOpen} onClose={() => setPickerOpen(false)} locationId={locationId} excludeIds={cartIds} onItems={addItems} title="Add by price slab (no scanner)" />

      {/* success */}
      <Modal open={!!done} onClose={newSale} size="md">
        {done && (
          <div className="py-2 text-center">
            <div className="mx-auto flex h-16 w-16 animate-scale items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_8px_24px_rgb(16_185_129/0.35)] ring-8 ring-emerald-50">
              <Check className="h-8 w-8" strokeWidth={3} />
            </div>
            <h2 className="mt-5 text-lg font-extrabold tracking-[-0.01em] text-slate-900">Sale completed</h2>
            <span className="mt-1.5 inline-flex rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-600">{done.sale.invoice_no}</span>
            <div className="mt-4 text-[3rem] font-extrabold leading-none tracking-[-0.03em] text-slate-900 tabular-nums">{inr(done.sale.net_amount, true)}</div>
            <p className="mt-2 text-[13px] text-slate-500">
              {done.sale.items?.length ?? done.sale.total_qty} item(s)
              {done.sale.customer_name ? ` · ${done.sale.customer_name}` : ''}
              {done.sale.customer_phone ? ` · ${done.sale.customer_phone}` : ''}
            </p>
            {done.change > 0 && (
              <div className="mx-auto mt-4 flex max-w-xs animate-fade items-center justify-between gap-4 rounded-xl bg-[#fdf3e1] px-4 py-3 text-[#6b4300]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em]">Return change</span>
                <span className="text-xl font-extrabold tabular-nums">{inr(done.change, true)}</span>
              </div>
            )}
            {done.sale.whatsapp && (
              <div
                className={cn(
                  'mx-auto mt-4 max-w-sm rounded-xl border px-3.5 py-2.5 text-left text-xs',
                  done.sale.whatsapp.sent
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : done.sale.whatsapp.mode === 'skipped'
                      ? 'border-slate-200 bg-slate-50 text-slate-600'
                      : 'border-amber-200 bg-[#fdf3e1] text-amber-900',
                )}
              >
                {done.sale.whatsapp.sent ? (
                  <span><b>WhatsApp PDF sent automatically</b> using template <span className="font-mono">{done.sale.whatsapp.template_name}</span>.</span>
                ) : done.sale.whatsapp.mode === 'skipped' ? (
                  <span>No 10-digit mobile entered — WhatsApp PDF not sent.</span>
                ) : done.sale.whatsapp.mode === 'fallback_link' ? (
                  <span><b>Automatic WhatsApp not configured on server.</b> {done.sale.whatsapp.error}</span>
                ) : (
                  <span><b>WhatsApp auto-send failed:</b> {done.sale.whatsapp.error}</span>
                )}
              </div>
            )}
            <div className="mt-5 grid grid-cols-3 gap-2">
              <Button variant="outline" size="lg" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${done.sale.id}`, '_blank')}>
                Print
              </Button>
              <Button variant="outline" size="lg" icon={<MessageCircle className="h-4 w-4 text-emerald-600" />} onClick={sendWhatsApp} loading={waBusy}>
                WhatsApp
              </Button>
              <Button variant="outline" size="lg" icon={<Download className="h-4 w-4" />} onClick={() => openPdf(done.sale.id)} loading={pdfBusy}>
                PDF
              </Button>
            </div>
            {waLink && (
              <a href={waLink} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-emerald-700 underline">
                Open WhatsApp chat
              </a>
            )}
            <Button size="xl" className="mt-3 w-full" onClick={newSale} icon={<ShoppingCart className="h-5 w-5" />}>
              New sale <kbd className="ml-1 rounded-md bg-white/20 px-1.5 py-0.5 font-mono text-xs font-normal">Esc</kbd>
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-px font-mono text-[10.5px] font-semibold text-slate-500">{children}</kbd>;
}
