'use client';

import { useEffect, useMemo, useState } from 'react';
import { mutate as globalMutate } from 'swr';
import { toast } from 'sonner';
import { Building, SlidersHorizontal, MessageCircle, Tags, Save, Star, CheckCircle2, Link2, Plus } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { Badge, Button, Card, CardHeader, ErrorBox, Field, Input, PageHeader, Select, Skeleton, SlabChip, Table, TableSkeleton, TBody, Td, Textarea, Th, THead, Toggle, Tr, cn } from '@/components/ui';
import { useApi, useMeta } from '@/lib/hooks';
import { api, errMsg } from '@/lib/api';
import type { Settings, Slab } from '@/lib/types';

export default function SettingsPage() {
  return (
    <RoleGate roles={['ADMIN']}>
      <SettingsInner />
    </RoleGate>
  );
}

type SettingsForm = {
  company_name: string;
  company_address: string;
  company_phone: string;
  company_gstin: string;
  invoice_footer: string;
  dead_stock_days: string;
  exchange_alert_days: string;
  credit_note_validity_days: string;
  credit_note_cross_store_allowed: boolean;
};

function toForm(s: Settings): SettingsForm {
  return {
    company_name: s.company_name ?? '',
    company_address: s.company_address ?? '',
    company_phone: s.company_phone ?? '',
    company_gstin: s.company_gstin ?? '',
    invoice_footer: s.invoice_footer ?? '',
    dead_stock_days: String(s.dead_stock_days ?? ''),
    exchange_alert_days: String(s.exchange_alert_days ?? ''),
    credit_note_validity_days: String(s.credit_note_validity_days ?? ''),
    credit_note_cross_store_allowed: s.credit_note_cross_store_allowed !== false,
  };
}

function SettingsInner() {
  const { data, error, mutate } = useApi<Settings>('/settings', undefined, { revalidateOnFocus: false });
  const [f, setF] = useState<SettingsForm | null>(null);
  const [saving, setSaving] = useState<'company' | 'ops' | null>(null);

  useEffect(() => {
    if (data) setF(toForm(data));
  }, [data]);

  const set = (k: keyof SettingsForm, v: string) => setF((p) => (p ? { ...p, [k]: v } : p));

  const save = async (section: 'company' | 'ops') => {
    if (!f) return;
    let body: Partial<Settings>;
    if (section === 'company') {
      if (!f.company_name.trim()) return toast.error('Company name is required');
      body = {
        company_name: f.company_name.trim(),
        company_address: f.company_address.trim(),
        company_phone: f.company_phone.trim(),
        company_gstin: f.company_gstin.trim().toUpperCase(),
        invoice_footer: f.invoice_footer.trim(),
      };
    } else {
      const nums = {
        dead_stock_days: Number(f.dead_stock_days),
        exchange_alert_days: Number(f.exchange_alert_days),
        credit_note_validity_days: Number(f.credit_note_validity_days),
      };
      if (Object.values(nums).some((n) => !Number.isFinite(n) || n < 1 || !Number.isInteger(n))) return toast.error('Day values must be whole numbers of 1 or more');
      body = { ...nums, credit_note_cross_store_allowed: f.credit_note_cross_store_allowed };
    }
    setSaving(section);
    try {
      const updated = await api.put<Settings>('/settings', body);
      mutate(updated, { revalidate: false });
      globalMutate('/meta');
      toast.success('Settings saved');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div>
      <PageHeader title="Settings" subtitle="Company details, operational rules and price slabs" />

      {error && !data ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !f || !data ? (
        <SettingsSkeleton />
      ) : (
        <div className="grid animate-fade grid-cols-1 gap-5 xl:grid-cols-2">
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Building className="h-4 w-4 text-brand-700" /> Company details
                </span>
              }
              subtitle="Printed on invoices, challans and labels"
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Company name" required className="sm:col-span-2">
                <Input value={f.company_name} onChange={(e) => set('company_name', e.target.value)} />
              </Field>
              <Field label="Phone">
                <Input value={f.company_phone} onChange={(e) => set('company_phone', e.target.value)} />
              </Field>
              <Field label="GSTIN">
                <Input value={f.company_gstin} onChange={(e) => set('company_gstin', e.target.value.toUpperCase())} maxLength={15} className="font-mono" />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <Textarea rows={3} value={f.company_address} onChange={(e) => set('company_address', e.target.value)} />
              </Field>
              <Field label="Invoice footer" hint="Terms / thank-you note at the bottom of every invoice" className="sm:col-span-2">
                <Textarea rows={2} value={f.invoice_footer} onChange={(e) => set('invoice_footer', e.target.value)} />
              </Field>
            </div>
            <div className="mt-5 flex justify-end">
              <Button icon={<Save className="h-4 w-4" />} loading={saving === 'company'} onClick={() => save('company')}>
                Save company details
              </Button>
            </div>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-brand-700" /> Operational settings
                  </span>
                }
                subtitle="Thresholds for alerts and credit notes"
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Dead stock after (days)" hint="Pieces received more than this many days ago are flagged">
                  <Input type="number" min={1} value={f.dead_stock_days} onChange={(e) => set('dead_stock_days', e.target.value)} />
                </Field>
                <Field label="Exchange alert (days)" hint="Warn this many days before a vendor exchange window closes">
                  <Input type="number" min={1} value={f.exchange_alert_days} onChange={(e) => set('exchange_alert_days', e.target.value)} />
                </Field>
                <Field label="Credit note validity (days)" hint="Customer credit notes expire after this">
                  <Input type="number" min={1} value={f.credit_note_validity_days} onChange={(e) => set('credit_note_validity_days', e.target.value)} />
                </Field>
              </div>
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <Toggle
                  checked={f.credit_note_cross_store_allowed}
                  onChange={(v) => setF((p) => (p ? { ...p, credit_note_cross_store_allowed: v } : p))}
                  label="Allow cross-store credit note redemption (tracks issuing & honouring store in ledger)"
                />
              </div>
              <div className="mt-5 flex justify-end">
                <Button icon={<Save className="h-4 w-4" />} loading={saving === 'ops'} onClick={() => save('ops')}>
                  Save operational settings
                </Button>
              </div>
            </Card>

            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-brand-700" /> WhatsApp invoices
                  </span>
                }
                subtitle="How invoices are shared with customers"
              />
              {data.whatsapp_enabled ? (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50 p-4">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="text-sm">
                    <Badge tone="green">Cloud API connected</Badge>
                    <p className="mt-1.5 text-emerald-800">
                      Invoices are sent automatically on billing as PDF documents via approved template{' '}
                      <span className="font-mono font-semibold">{data.whatsapp_template_name || 'bourani_invoice_pdf'}</span> (works outside 24h chat window).
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200/70 bg-[#fdf3e1] p-4">
                  <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div className="text-sm">
                    <Badge tone="amber">Cloud API credentials missing</Badge>
                    <p className="mt-1.5 text-amber-900">
                      Approved template <span className="font-mono font-semibold">{data.whatsapp_template_name || 'bourani_invoice_pdf'}</span> is configured, but{' '}
                      <span className="font-mono">WHATSAPP_TOKEN</span> / <span className="font-mono">WHATSAPP_PHONE_NUMBER_ID</span> are empty on the server.
                      Configure them to enable automatic PDF sending upon billing.
                    </p>
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div className="xl:col-span-2">
            <SlabsCard />
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  const card = (fields: number) => (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <Skeleton className="mb-1.5 h-4 w-40" />
      <Skeleton className="mb-6 h-3 w-56" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: fields }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ))}
      </div>
      <div className="mt-5 flex justify-end">
        <Skeleton className="h-9 w-44 rounded-full" />
      </div>
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {card(6)}
      <div className="space-y-5">
        {card(3)}
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Price slabs */

function SlabsCard() {
  const { meta } = useMeta();
  const { data: slabs, error, mutate } = useApi<Slab[]>('/slabs');
  const [busy, setBusy] = useState<string | null>(null);
  const [orders, setOrders] = useState<Record<number, string>>({});
  const [categoryId, setCategoryId] = useState<string>('');
  const [price, setPrice] = useState<string>('');
  const [isHighlight, setIsHighlight] = useState<boolean>(false);
  const [adding, setAdding] = useState<boolean>(false);

  const categories = useMemo(() => meta?.categories ?? [], [meta?.categories]);

  useEffect(() => {
    if (categories.length && !categoryId) {
      setCategoryId(String(categories[0].id));
    }
  }, [categories, categoryId]);

  const refresh = () => {
    mutate();
    globalMutate('/meta');
  };

  const addSlab = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(price);
    if (!categoryId) return toast.error('Select a category');
    if (!Number.isInteger(numericPrice) || numericPrice <= 0) {
      return toast.error('Enter a valid whole-rupee price');
    }

    setAdding(true);
    try {
      await api.post<Slab>('/slabs', {
        category_id: Number(categoryId),
        price: numericPrice,
        is_highlight: isHighlight,
      });
      setPrice('');
      setIsHighlight(false);
      refresh();
      toast.success(`Added ₹${numericPrice} slab`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setAdding(false);
    }
  };

  const update = async (s: Slab, body: Partial<Pick<Slab, 'is_active' | 'is_highlight' | 'sort_order'>>, key: string) => {
    setBusy(key);
    try {
      await api.put<Slab>(`/slabs/${s.id}`, body);
      refresh();
      toast.success(`${s.label} updated`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const saveOrder = (s: Slab) => {
    const raw = orders[s.id];
    if (raw === undefined) return;
    const n = Number(raw);
    if (!Number.isInteger(n)) {
      toast.error('Sort order must be a whole number');
      return;
    }
    if (n !== s.sort_order) update(s, { sort_order: n }, `order-${s.id}`);
    setOrders((o) => {
      const c = { ...o };
      delete c[s.id];
      return c;
    });
  };

  const byCat = categories.map((c) => ({
    cat: c,
    rows: (slabs ?? []).filter((s) => s.category_id === c.id).sort((a, b) => a.sort_order - b.sort_order || a.price - b.price),
  }));

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Tags className="h-4 w-4 text-brand-700" /> Price slabs
          </span>
        }
        subtitle="Every piece is tagged with a fixed MRP slab. Highlighted slabs (★ ₹650 Signature Range) get the gold treatment across the app."
      />

      <form onSubmit={addSlab} className="mb-5 rounded-xl border border-slate-200 bg-[#fbfaf9] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Category">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Price (₹)">
            <Input
              type="number"
              min={1}
              max={99999}
              placeholder="e.g. 1050"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          <div className="pb-1">
            <Toggle checked={isHighlight} onChange={setIsHighlight} label="Highlight slab" />
          </div>
          <div className="flex sm:justify-end">
            <Button type="submit" icon={<Plus className="h-4 w-4" />} loading={adding}>
              Add slab
            </Button>
          </div>
        </div>
      </form>

      {error && !slabs ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !slabs || !meta ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="overflow-hidden rounded-xl border border-slate-200">
              <TableSkeleton rows={5} cols={4} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {byCat.map(({ cat, rows }) => (
            <div key={cat.id} className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
                <span className="text-[13.5px] font-bold text-slate-900">
                  {cat.name} <span className="font-mono text-xs font-normal text-slate-400">({cat.code})</span>
                </span>
                <Badge tone="gray">{rows.filter((r) => r.is_active).length} active</Badge>
              </div>
              <Table>
                <THead>
                  <tr>
                    <Th>Slab</Th>
                    <Th align="center">Active</Th>
                    <Th align="center">Highlight</Th>
                    <Th align="right">Sort order</Th>
                  </tr>
                </THead>
                <TBody>
                  {rows.length === 0 ? (
                    <tr>
                      <Td colSpan={4} className="text-center text-slate-400">
                        No slabs yet
                      </Td>
                    </tr>
                  ) : (
                    rows.map((s) => (
                      <Tr key={s.id} className={cn('transition-opacity', s.is_highlight && 'bg-gold-50/70 hover:bg-gold-50', !s.is_active && 'opacity-60', busy?.endsWith(`-${s.id}`) && 'opacity-50')}>
                        <Td>
                          <SlabChip price={s.price} highlight={s.is_highlight} />
                        </Td>
                        <Td align="center">
                          <div className="inline-flex justify-center">
                            <Toggle
                              checked={Boolean(s.is_active)}
                              disabled={busy === `active-${s.id}`}
                              onChange={(v) => update(s, { is_active: v }, `active-${s.id}`)}
                              label=""
                            />
                          </div>
                        </Td>
                        <Td align="center">
                          <button
                            type="button"
                            disabled={busy === `highlight-${s.id}`}
                            onClick={() => update(s, { is_highlight: !s.is_highlight }, `highlight-${s.id}`)}
                            className={cn(
                              'inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors',
                              s.is_highlight ? 'bg-gold-100 text-gold-600' : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500',
                            )}
                            title={s.is_highlight ? 'Highlighted slab' : 'Toggle highlight'}
                          >
                            <Star className="h-4 w-4" fill={s.is_highlight ? 'currentColor' : 'none'} />
                          </button>
                        </Td>
                        <Td align="right">
                          <Input
                            type="number"
                            value={orders[s.id] ?? String(s.sort_order ?? 0)}
                            onChange={(e) => setOrders((o) => ({ ...o, [s.id]: e.target.value }))}
                            onBlur={() => saveOrder(s)}
                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                            className="ml-auto h-8 w-20 text-right"
                          />
                        </Td>
                      </Tr>
                    ))
                  )}
                </TBody>
              </Table>
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Deactivated slabs are hidden from stock-in and billing but keep their history. Prices can&apos;t be edited once pieces are tagged — add a new slab instead.</p>
    </Card>
  );
}
