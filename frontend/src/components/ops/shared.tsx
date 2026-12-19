'use client';

import Link from 'next/link';
import { ArrowLeft, Check, Copy, Hash, Package, Star, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useMeta } from '@/lib/hooks';
import { inr, num } from '@/lib/format';
import type { ItemSummary, Location } from '@/lib/types';
import { Button, cn, SlabChip } from '@/components/ui';
import { copyText } from './utils';
import type { SlabSummaryRow } from './types';

/* ------------------------------------------------------------ Back link */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="no-print mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
      <ArrowLeft className="h-4 w-4" /> {label}
    </Link>
  );
}

/* ------------------------------------------------------------ Filter bar */
export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-card', className)}>{children}</div>;
}

/* ------------------------------------------------------------ Copy button */
export function CopyButton({ text, label = 'Copy', size = 'sm' }: { text: string; label?: string; size?: 'sm' | 'md' }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant="outline"
      icon={done ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          toast.success('Copied');
          setTimeout(() => setDone(false), 1500);
        } else toast.error('Could not copy');
      }}
    >
      {done ? 'Copied' : label}
    </Button>
  );
}

/* ------------------------------------------------------------ Info row */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children ?? '—'}</span>
    </div>
  );
}

/* ------------------------------------------------------------ Slab summary (live scan panels) */
export function SlabSummaryPanel({ rows, title = 'Slab summary', emptyText = 'Nothing added yet' }: { rows: SlabSummaryRow[]; title?: string; emptyText?: string }) {
  const totalQty = rows.reduce((a, r) => a + r.qty, 0);
  const totalAmt = rows.reduce((a, r) => a + r.amount, 0);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
      <div className="bg-gradient-to-br from-brand-800 to-brand-950 px-5 py-4 text-white">
        <div className="text-xs font-medium uppercase tracking-[0.16em] text-brand-200">{title}</div>
        <div className="mt-1 flex items-end justify-between gap-3">
          <div>
            <span className="text-5xl font-bold tabular-nums leading-none">{num(totalQty)}</span>
            <span className="ml-2 text-sm text-brand-200">pcs</span>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wide text-brand-200">MRP value</div>
            <div className="text-xl font-semibold tabular-nums text-gold-300">{inr(totalAmt)}</div>
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-sm text-slate-400">{emptyText}</div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.price_slab_id} className={cn('flex items-center justify-between gap-3 px-5 py-2.5', r.is_highlight && 'bg-gold-50/70')}>
              <SlabChip label={r.slab_label} price={r.price} highlight={r.is_highlight} />
              <div className="flex items-baseline gap-4 tabular-nums">
                <span className={cn('text-lg font-bold', r.is_highlight ? 'text-gold-800' : 'text-slate-900')}>× {r.qty}</span>
                <span className="w-24 text-right text-sm text-slate-500">{inr(r.amount)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Scanned items list */
export function ScannedList({
  items,
  onRemove,
  extra,
  emptyText = 'Scan a barcode or type the serial number printed on the tag.',
  maxHeight = 'max-h-[460px]',
}: {
  items: ItemSummary[];
  onRemove?: (id: number) => void;
  extra?: (item: ItemSummary) => ReactNode;
  emptyText?: string;
  maxHeight?: string;
}) {
  if (!items.length) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-500">
          <Package className="h-6 w-6" />
        </div>
        <p className="text-sm text-slate-500">{emptyText}</p>
      </div>
    );
  }
  return (
    <ul className={cn('divide-y divide-slate-100 overflow-y-auto', maxHeight)}>
      {items.map((it, i) => (
        <li key={it.id} className={cn('flex items-center gap-3 px-4 py-2.5', i === 0 && 'animate-[pulse_1s_ease-out_1] bg-emerald-50/50')}>
          <span className="w-8 text-right text-xs tabular-nums text-slate-400">{items.length - i}</span>
          <span className="inline-flex items-center gap-0.5 font-mono text-base font-bold text-slate-900">
            <Hash className="h-3.5 w-3.5 text-slate-400" />
            {it.serial}
          </span>
          <span className="hidden font-mono text-xs text-slate-500 sm:inline">{it.barcode}</span>
          <div className="ml-auto flex items-center gap-3">
            {extra?.(it)}
            <SlabChip size="sm" label={it.slab_label} price={it.mrp} highlight={it.is_highlight} />
            {onRemove && (
              <button onClick={() => onRemove(it.id)} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Remove #${it.serial}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ Printable document header */
export function DocHeader({ title, docNo, date, right }: { title: string; docNo?: ReactNode; date?: ReactNode; right?: ReactNode }) {
  const { settings } = useMeta();
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-4">
      <div>
        <div className="font-display text-2xl font-bold tracking-wide text-slate-900">{settings?.company_name || 'Bourani Pvt. Ltd.'}</div>
        {settings?.company_address && <div className="mt-1 max-w-md whitespace-pre-line text-xs text-slate-600">{settings.company_address}</div>}
        <div className="mt-0.5 text-xs text-slate-600">
          {settings?.company_phone && <>Ph: {settings.company_phone}</>}
          {settings?.company_gstin && <> · GSTIN: {settings.company_gstin}</>}
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg font-bold uppercase tracking-[0.14em] text-slate-900">{title}</div>
        {docNo && <div className="mt-1 font-mono text-sm font-semibold">{docNo}</div>}
        {date && <div className="text-xs text-slate-600">{date}</div>}
        {right}
      </div>
    </div>
  );
}

export function AddressBlock({ title, loc }: { title: string; loc?: Partial<Location> | null }) {
  return (
    <div className="rounded-lg border border-slate-300 p-3 text-sm">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</div>
      {loc ? (
        <>
          <div className="font-semibold text-slate-900">
            {loc.name} {loc.code && <span className="font-mono text-xs text-slate-500">({loc.code})</span>}
          </div>
          {loc.owner_name && <div className="text-xs text-slate-600">{loc.owner_name}</div>}
          {(loc.address || loc.city) && <div className="whitespace-pre-line text-xs text-slate-600">{[loc.address, loc.city].filter(Boolean).join(', ')}</div>}
          {loc.phone && <div className="text-xs text-slate-600">Ph: {loc.phone}</div>}
          {loc.gstin && <div className="text-xs text-slate-600">GSTIN: {loc.gstin}</div>}
        </>
      ) : (
        <div className="text-slate-400">—</div>
      )}
    </div>
  );
}

export function Signatures({ labels }: { labels: string[] }) {
  return (
    <div className={cn('mt-14 grid gap-8 text-center text-xs text-slate-600', labels.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {labels.map((l) => (
        <div key={l}>
          <div className="mx-auto mb-1 h-px w-4/5 bg-slate-400" />
          {l}
        </div>
      ))}
    </div>
  );
}

/** Small ★ marker used in dense print tables */
export function HighlightStar({ on }: { on?: boolean }) {
  if (!on) return null;
  return <Star className="inline h-3 w-3 text-gold-600" fill="currentColor" />;
}
