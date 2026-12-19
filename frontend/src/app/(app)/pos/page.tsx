'use client';

import {
  Banknote, CheckCircle2, CreditCard, Download, Keyboard, Layers, MessageCircle, Plus, Printer, Receipt, RotateCcw,
  ShoppingCart, Smartphone, Split, Star, Store, TicketPercent, Trash2, User as UserIcon, X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import RoleGate from '@/components/RoleGate';
import ScanInput from '@/components/ScanInput';
import SlabPicker from '@/components/SlabPicker';
import LocationSelect from '@/components/LocationSelect';
import { Badge, Button, Card, cn, EmptyState, Input, Modal, PageHeader, SlabChip, Spinner } from '@/components/ui';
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
      if (Number(cn.balance) <= 0) throw new Error('Credit note has no balance left');
      const amount = round2(Math.min(Number(cn.balance), due));
      setCns((c) => [...c, { code: cn.code, amount, balance: Number(cn.balance), customer: cn.customer_name }]);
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
      if (!phone && cn.customer_phone) setPhone(cn.customer_phone);
      if (!name && cn.customer_name) setName(cn.customer_name);
      setCnCode('');
      toast.success(`Credit note applied: ${inr(amount)}`);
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
      setWaLink(null);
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

  /* ---------------------------------------------------------------- render */
  return (
    <div className="flex flex-col lg:h-[calc(100vh-8rem)]">
      <PageHeader
        title="POS Billing"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Scan, tap a price tile, or add by slab</span>
            <span className="hidden items-center gap-1 text-xs text-slate-400 md:inline-flex">
              <Keyboard className="h-3.5 w-3.5" /> <kbd className="rounded border border-slate-300 bg-white px-1 font-mono">F9</kbd> /
              <kbd className="rounded border border-slate-300 bg-white px-1 font-mono">Ctrl+Enter</kbd> complete sale
            </span>
          </span>
        }
        icon={<ShoppingCart className="h-5 w-5" />}
        actions={
          isStore ? (
            <Badge tone="brand" className="px-3 py-1 text-sm">
              <Store className="h-3.5 w-3.5" /> {user?.location_name || 'My store'}
            </Badge>
          ) : (
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-slate-400" />
              <LocationSelect value={adminLoc} onChange={changeLocation} types={['COMPANY_STORE', 'FRANCHISE', 'WHOLESALE']} allLabel="Select billing store…" className="w-64" />
            </div>
          )
        }
      />

      {!locationId ? (
        <Card>
          <EmptyState
            icon={<Store className="h-6 w-6" />}
            title={isStore ? 'Your account is not linked to a store' : 'Select a store to start billing'}
            description={isStore ? 'Ask the head office admin to assign your store location.' : 'Bills are created against the selected store’s stock.'}
          />
        </Card>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]">
          {/* ------------------------------------------------ LEFT */}
          <div className="flex min-h-0 flex-col gap-4">
            <Card className="space-y-4">
              <ScanInput key={scanKey} onScan={onScan} searchParams={{ location_id: locationId }} disabled={!!done} />
              <p className="-mt-2 text-xs text-slate-500">
                Scanner or keyboard: type the full barcode or the <b>serial no. printed on the tag</b> (e.g. <span className="font-mono">#1234</span>) and press Enter. No scanner / tag missing? Tap a price tile below.
              </p>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quick add · oldest piece first</span>
                  <Button size="sm" variant="outline" icon={<Layers className="h-4 w-4" />} onClick={() => setPickerOpen(true)}>
                    Add by slab qty
                  </Button>
                </div>
                {stockLoading ? (
                  <div className="flex h-16 items-center justify-center">
                    <Spinner />
                  </div>
                ) : tiles.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">No stock at this store.</p>
                ) : (
                  <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pb-1">
                    {tiles.map((t) => {
                      const disabled = t.avail <= 0 || picking !== null;
                      return (
                        <button
                          key={t.price_slab_id}
                          onClick={() => pickOne(t.price_slab_id)}
                          disabled={disabled}
                          title={`${t.slab_label} — ${t.avail} available`}
                          className={cn(
                            'relative flex flex-col items-start justify-center rounded-xl border text-left transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40',
                            t.is_highlight
                              ? 'h-[72px] min-w-[132px] border-2 border-gold-500 bg-gradient-to-br from-gold-200 via-gold-300 to-gold-400 px-4 text-gold-900 shadow-md hover:from-gold-100 hover:to-gold-300'
                              : 'h-[60px] min-w-[96px] border-slate-200 bg-white px-3 text-slate-800 hover:border-brand-300 hover:bg-brand-50',
                          )}
                        >
                          <span className={cn('flex items-center gap-1 font-bold tabular-nums leading-none', t.is_highlight ? 'text-2xl' : 'text-lg')}>
                            {t.is_highlight && <Star className="h-4 w-4" fill="currentColor" />}₹{t.price.toLocaleString('en-IN')}
                          </span>
                          <span className={cn('mt-1 text-[11px] font-medium', t.is_highlight ? 'text-gold-800' : 'text-slate-500')}>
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

            <Card padded={false} className="flex min-h-[280px] flex-1 flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-900">Bill items</h3>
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
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="w-10 px-4 py-2 text-left font-semibold">#</th>
                        <th className="px-4 py-2 text-left font-semibold">Serial</th>
                        <th className="hidden px-4 py-2 text-left font-semibold sm:table-cell">Barcode</th>
                        <th className="px-4 py-2 text-left font-semibold">Slab</th>
                        <th className="px-4 py-2 text-right font-semibold">Price</th>
                        <th className="w-12 px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cart.map((it, i) => (
                        <tr key={it.id} className={cn('transition-colors', i === 0 && 'bg-emerald-50/60')}>
                          <td className="px-4 py-2.5 text-xs tabular-nums text-slate-400">{cart.length - i}</td>
                          <td className="px-4 py-2.5 font-mono text-base font-bold text-slate-900">#{it.serial}</td>
                          <td className="hidden px-4 py-2.5 font-mono text-xs text-slate-500 sm:table-cell">{it.barcode}</td>
                          <td className="px-4 py-2.5">
                            <SlabChip size="sm" label={it.slab_label} price={it.mrp} highlight={it.is_highlight} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{inr(it.mrp)}</td>
                          <td className="px-2 py-2.5 text-right">
                            <button onClick={() => removeItem(it.id)} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Remove #${it.serial}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          </div>

          {/* ------------------------------------------------ RIGHT */}
          <Card padded={false} className="flex min-h-0 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {/* customer */}
              <section>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <UserIcon className="h-3.5 w-3.5" /> Customer
                </h4>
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
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Discount (₹)</h4>
                <Input type="number" min={0} max={gross} step="1" value={discountStr} placeholder="0" onChange={(e) => setDiscountStr(e.target.value)} invalid={discountInvalid} className="tabular-nums" />
                {discountInvalid && <p className="mt-1 text-[11px] text-red-600">Discount must be between ₹0 and the bill amount</p>}
              </section>

              {/* payment */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment</h4>
                  <button onClick={toggleSplit} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold', split ? 'bg-brand-100 text-brand-800' : 'text-brand-700 hover:bg-brand-50')}>
                    <Split className="h-3.5 w-3.5" /> {split ? 'Single payment' : 'Split payment'}
                  </button>
                </div>

                {!split ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      {MODES.map(({ mode: m, label, icon: Icon }) => (
                        <button
                          key={m}
                          onClick={() => setMode(m)}
                          className={cn(
                            'flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl border-2 text-sm font-semibold transition',
                            mode === m ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600 hover:border-slate-300',
                          )}
                        >
                          <Icon className="h-5 w-5" /> {label}
                        </button>
                      ))}
                    </div>
                    {mode === 'CASH' ? (
                      <div className="flex items-center gap-2">
                        <Input type="number" min={0} value={cashReceived} placeholder="Cash received (optional)" onChange={(e) => setCashReceived(e.target.value)} className="tabular-nums" />
                        {cashChange !== null && (
                          <div className={cn('whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold', cashChange >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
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
                      <div key={r.key} className="rounded-lg border border-slate-200 p-2">
                        <div className="flex items-center gap-2">
                          <div className="flex rounded-lg bg-slate-100 p-0.5">
                            {MODES.map(({ mode: m, label }) => (
                              <button key={m} onClick={() => updateRow(r.key, { mode: m })} className={cn('rounded-md px-2 py-1 text-xs font-semibold', r.mode === m ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500')}>
                                {label}
                              </button>
                            ))}
                          </div>
                          <Input type="number" min={0} value={r.amount} placeholder="Amount" onChange={(e) => updateRow(r.key, { amount: e.target.value })} className="h-9 tabular-nums" />
                          <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove payment">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          {r.mode !== 'CASH' && <Input value={r.reference} placeholder={r.mode === 'UPI' ? 'UPI ref / UTR' : 'Card ref'} onChange={(e) => updateRow(r.key, { reference: e.target.value })} className="h-8 text-xs" />}
                          {remaining > 0 && (
                            <button onClick={() => updateRow(r.key, { amount: String(round2((Number(r.amount) || 0) + remaining)) })} className="ml-auto whitespace-nowrap text-xs font-semibold text-brand-700 hover:underline">
                              + fill {inr(remaining, true)}
                            </button>
                          )}
                        </div>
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
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <TicketPercent className="h-3.5 w-3.5" /> Redeem credit note
                </h4>
                <div className="flex gap-2">
                  <Input value={cnCode} placeholder="CN code e.g. CN261219AB12" onChange={(e) => setCnCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && applyCreditNote()} className="font-mono uppercase" />
                  <Button variant="secondary" onClick={applyCreditNote} loading={cnBusy} disabled={!cnCode.trim() || !cart.length}>
                    Apply
                  </Button>
                </div>
                {cns.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {cns.map((c) => (
                      <li key={c.code} className="flex items-center justify-between rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm">
                        <div>
                          <div className="font-mono font-semibold text-violet-900">{c.code}</div>
                          <div className="text-[11px] text-violet-700">
                            Balance {inr(c.balance, true)}
                            {c.customer ? ` · ${c.customer}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-violet-900">− {inr(c.amount, true)}</span>
                          <button onClick={() => setCns((x) => x.filter((y) => y.code !== c.code))} className="rounded p-1 text-violet-400 hover:bg-violet-100 hover:text-violet-700" aria-label="Remove credit note">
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
            <div className="border-t border-slate-200 bg-slate-50/80 p-5">
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Items</span>
                  <span className="font-semibold tabular-nums text-slate-900">{cart.length}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Gross</span>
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
              <div className="mt-3 flex items-end justify-between border-t border-dashed border-slate-300 pt-3">
                <span className="text-sm font-semibold uppercase tracking-wide text-slate-500">Net payable</span>
                <span className="text-4xl font-bold tabular-nums tracking-tight text-brand-800">{inr(net, true)}</span>
              </div>
              {cart.length > 0 && (
                <div
                  className={cn(
                    'mt-3 flex items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold',
                    Math.abs(remaining) < 0.01 ? 'bg-emerald-100 text-emerald-800' : remaining > 0 ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800',
                  )}
                >
                  <span>{Math.abs(remaining) < 0.01 ? 'Fully paid' : remaining > 0 ? 'Remaining due' : 'Overpaid'}</span>
                  <span className="tabular-nums">
                    {Math.abs(remaining) < 0.01 ? (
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
                Complete Sale
                <kbd className="ml-1 rounded bg-white/20 px-1.5 py-0.5 font-mono text-xs">F9</kbd>
              </Button>
            </div>
          </Card>
        </div>
      )}

      <SlabPicker open={pickerOpen} onClose={() => setPickerOpen(false)} locationId={locationId} excludeIds={cartIds} onItems={addItems} title="Add by price slab (no scanner)" />

      {/* success */}
      <Modal open={!!done} onClose={newSale} size="md">
        {done && (
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-slate-900">Sale completed</h2>
            <p className="mt-1 font-mono text-sm text-slate-500">{done.sale.invoice_no}</p>
            <div className="mt-4 text-5xl font-bold tabular-nums tracking-tight text-brand-800">{inr(done.sale.net_amount, true)}</div>
            <p className="mt-1 text-sm text-slate-500">
              {done.sale.items?.length ?? done.sale.total_qty} item(s)
              {done.sale.customer_name ? ` · ${done.sale.customer_name}` : ''}
              {done.sale.customer_phone ? ` · ${done.sale.customer_phone}` : ''}
            </p>
            {done.change > 0 && <div className="mx-auto mt-3 inline-block rounded-lg bg-amber-100 px-4 py-2 text-lg font-semibold text-amber-900">Return change: {inr(done.change, true)}</div>}
            <div className="mt-6 grid grid-cols-3 gap-2">
              <Button variant="outline" size="lg" icon={<Printer className="h-5 w-5" />} onClick={() => window.open(`/print/invoice/${done.sale.id}`, '_blank')}>
                Print
              </Button>
              <Button variant="outline" size="lg" icon={<MessageCircle className="h-5 w-5 text-emerald-600" />} onClick={sendWhatsApp} loading={waBusy}>
                WhatsApp
              </Button>
              <Button variant="outline" size="lg" icon={<Download className="h-5 w-5" />} onClick={() => openAuthedFile(`/sales/${done.sale.id}/pdf`).catch((e) => toast.error(errMsg(e)))}>
                PDF
              </Button>
            </div>
            {waLink && (
              <a href={waLink} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-emerald-700 underline">
                Open WhatsApp chat
              </a>
            )}
            <Button size="xl" className="mt-3 w-full" onClick={newSale} icon={<ShoppingCart className="h-5 w-5" />}>
              New sale <span className="text-xs font-normal opacity-70">(Esc)</span>
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
