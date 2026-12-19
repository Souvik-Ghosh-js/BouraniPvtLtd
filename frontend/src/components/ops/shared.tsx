'use client';

import Link from 'next/link';
import { ArrowLeft, Check, Copy, Hash, Package, Star, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useMeta } from '@/lib/hooks';
import { inr, num } from '@/lib/format';
import type { ItemSummary, Location } from '@/lib/types';
import { Button, cn, ErrorBox, Skeleton, SlabChip, Spinner, TableSkeleton } from '@/components/ui';
import { copyText } from './utils';
import type { SlabSummaryRow } from './types';

/* ------------------------------------------------------------ Back link */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="no-print group mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-brand-700">
      <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> {label}
    </Link>
  );
}

/* ------------------------------------------------------------ Section label */
export function SectionLabel({ children, className, icon }: { children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <h4 className={cn('flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 [&>svg]:h-3.5 [&>svg]:w-3.5', className)}>
      {icon}
      {children}
    </h4>
  );
}

/* ------------------------------------------------------------ Filter bar */
/** White bordered bar with the filters inline. `loading` shows a small spinner while results refresh. */
export function FilterBar({ children, className, loading }: { children: ReactNode; className?: string; loading?: boolean }) {
  return (
    <div className={cn('mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-card', className)}>
      {children}
      <span className={cn('ml-auto flex h-5 w-5 items-center justify-center transition-opacity duration-200', loading ? 'opacity-100' : 'opacity-0')} aria-hidden={!loading}>
        <Spinner className="h-4 w-4" />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------ Async list body */
/**
 * Renders a list card body: shimmer table on first load, error box, empty state, or the content.
 * While new results load over old ones (`refreshing`) the old rows stay visible, dimmed.
 */
export function AsyncList<T>({
  data,
  error,
  refreshing,
  cols,
  rows = 8,
  onRetry,
  isEmpty,
  empty,
  children,
}: {
  data: T | undefined;
  error?: unknown;
  refreshing?: boolean;
  cols: number;
  rows?: number;
  onRetry?: () => void;
  isEmpty: (d: T) => boolean;
  empty: ReactNode;
  children: (d: T) => ReactNode;
}) {
  if (error && !data)
    return (
      <div className="p-4">
        <ErrorBox error={error} onRetry={onRetry} />
      </div>
    );
  if (!data) return <TableSkeleton rows={rows} cols={cols} />;
  return (
    <div className={cn('transition-opacity duration-200', refreshing && 'pointer-events-none opacity-60')} aria-busy={refreshing || undefined}>
      {!!error && (
        <div className="p-4 pb-0">
          <ErrorBox error={error} onRetry={onRetry} />
        </div>
      )}
      {isEmpty(data) ? empty : children(data)}
    </div>
  );
}

/* ------------------------------------------------------------ Page skeletons */
/** Placeholder shaped like a detail page: title, stat strip, main table card + side cards. */
export function DetailSkeleton({ stats = 4, side = true }: { stats?: number; side?: boolean }) {
  return (
    <div className="animate-fade" role="status" aria-label="Loading">
      <Skeleton className="mb-3 h-4 w-28" />
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
      </div>
      {stats > 0 && (
        <div className="mb-5 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4">
          {Array.from({ length: stats }).map((_, i) => (
            <div key={i} className="space-y-2 px-[18px] py-4 shadow-[1px_0_0_#f2f0ed,0_1px_0_#f2f0ed]">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-16" />
            </div>
          ))}
        </div>
      )}
      <div className={cn('grid gap-4', side && 'lg:grid-cols-3')}>
        <div className={cn('overflow-hidden rounded-xl border border-slate-200 bg-white', side && 'lg:col-span-2')}>
          <div className="border-b border-slate-200 px-5 py-4">
            <Skeleton className="h-4 w-32" />
          </div>
          <TableSkeleton rows={6} cols={5} />
        </div>
        {side && (
          <div className="space-y-4">
            {[0, 1].map((k) => (
              <div key={k} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-3.5 w-3/5" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Placeholder shaped like a printable A4 document (challan / return note). */
export function DocSkeleton() {
  return (
    <div className="animate-fade" role="status" aria-label="Loading">
      <Skeleton className="mb-3 h-4 w-28" />
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>
      <div className="mx-auto max-w-[210mm] space-y-5 rounded-xl border border-slate-200 bg-white p-8">
        <div className="flex justify-between border-b border-slate-200 pb-4">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-3 w-64" />
          </div>
          <div className="space-y-2">
            <Skeleton className="ml-auto h-5 w-36" />
            <Skeleton className="ml-auto h-3 w-24" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <div className="space-y-2.5">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-3.5 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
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
    <div className="flex items-start justify-between gap-4 py-2 text-[13.5px]">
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
      <div className="grid grid-cols-2 border-b border-slate-200">
        <div className="px-5 py-4 shadow-[1px_0_0_#f2f0ed]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{title}</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span key={totalQty} className="inline-block animate-scale text-[2.4rem] font-extrabold leading-none tracking-[-0.03em] text-slate-900 tabular-nums">{num(totalQty)}</span>
            <span className="text-sm text-slate-500">pcs</span>
          </div>
        </div>
        <div className="px-5 py-4 text-right">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">MRP value</div>
          <div className="mt-2 text-xl font-bold tracking-[-0.01em] text-brand-800 tabular-nums">{inr(totalAmt)}</div>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-[13px] text-slate-400">{emptyText}</div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.price_slab_id} className={cn('flex items-center justify-between gap-3 px-5 py-2.5', r.is_highlight && 'bg-gold-50/70')}>
              <SlabChip label={r.slab_label} price={r.price} highlight={r.is_highlight} />
              <div className="flex items-baseline gap-4 tabular-nums">
                <span className={cn('text-base font-bold', r.is_highlight ? 'text-gold-800' : 'text-slate-900')}>× {r.qty}</span>
                <span className="w-24 text-right text-[13px] text-slate-500">{inr(r.amount)}</span>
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
      <div className="flex animate-fade flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <Package className="h-6 w-6" />
        </div>
        <p className="max-w-sm text-[13px] text-slate-500">{emptyText}</p>
      </div>
    );
  }
  return (
    <ul className={cn('divide-y divide-slate-100 overflow-y-auto', maxHeight)}>
      {items.map((it, i) => (
        <li key={it.id} className={cn('flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50/70', i === 0 && 'animate-fade bg-emerald-50/60')}>
          <span className="w-8 text-right text-xs tabular-nums text-slate-400">{items.length - i}</span>
          <span className="inline-flex items-center gap-0.5 font-mono text-[15px] font-bold text-slate-900">
            <Hash className="h-3.5 w-3.5 text-slate-400" />
            {it.serial}
          </span>
          <span className="hidden font-mono text-xs text-slate-500 sm:inline">{it.barcode}</span>
          <div className="ml-auto flex items-center gap-3">
            {extra?.(it)}
            <SlabChip size="sm" label={it.slab_label} price={it.mrp} highlight={it.is_highlight} />
            {onRemove && (
              <button onClick={() => onRemove(it.id)} className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label={`Remove #${it.serial}`}>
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
