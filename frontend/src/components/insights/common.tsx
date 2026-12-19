'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, cn, Button, Skeleton } from '@/components/ui';
import { MOVEMENT_LABEL, refHref } from '@/lib/insights';
import { fmtTime } from '@/lib/format';
import { Download, Loader2, Printer } from 'lucide-react';

/** Pulsing "Live" dot + last-updated time. */
export function LiveIndicator({ updatedAt, validating }: { updatedAt?: number | null; validating?: boolean }) {
  return (
    <span className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      Live
      {updatedAt ? (
        <span className="inline-flex items-center gap-1 font-normal text-slate-500">
          · {validating ? <><Loader2 className="h-3 w-3 animate-spin" /> refreshing</> : `updated ${fmtTime(new Date(updatedAt))}`}
        </span>
      ) : null}
    </span>
  );
}

/** Tiny spinner shown next to a card title while SWR revalidates with old data still on screen. */
export function Refreshing({ show, className }: { show?: boolean; className?: string }) {
  if (!show) return null;
  return <Loader2 className={cn('inline h-3.5 w-3.5 animate-spin text-slate-400', className)} aria-label="Refreshing" />;
}

/** Card title with an optional inline refresh spinner. */
export function TitleWithSpinner({ children, refreshing }: { children: ReactNode; refreshing?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {children}
      <Refreshing show={refreshing} />
    </span>
  );
}

/** Fades stale content while new data loads (never blanks it). */
export const staleCls = (stale?: boolean) => cn('transition-opacity duration-200', stale && 'pointer-events-none opacity-60');

/** White rounded filter bar holding inline inputs (left) and actions (right). */
export function FilterBar({ children, actions, className }: { children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-card no-print', className)}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">{children}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Small uppercase section label. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500', className)}>{children}</p>;
}

/** Placeholder for a chart of known height. */
export function ChartSkeleton({ height = 240 }: { height?: number }) {
  return <div className="skeleton w-full rounded-lg" style={{ height }} />;
}

/** Shimmer placeholder for a row of StatCells. */
export function StatStripSkeleton({ cells = 4 }: { cells?: number }) {
  return (
    <div className="mb-5 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]">
      {Array.from({ length: cells }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2 px-[18px] py-4 shadow-[1px_0_0_#f2f0ed,0_1px_0_#f2f0ed]">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-2.5 w-28" />
        </div>
      ))}
    </div>
  );
}

/** Card-shaped placeholder: header bar + table skeleton. */
export function CardTableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-24" />
      </div>
      <TableSkeletonInline rows={rows} cols={cols} />
    </div>
  );
}

function TableSkeletonInline({ rows, cols }: { rows: number; cols: number }) {
  return (
    <div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 border-b border-slate-100 px-4 py-3.5 last:border-0">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn('h-3.5 flex-1', c === 0 && 'max-w-[30%]')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Days-left badge for exchange deadlines. */
export function DaysLeftBadge({ days, amberWithin = 15 }: { days: number | null | undefined; amberWithin?: number }) {
  if (days === null || days === undefined) return <span className="text-slate-400">—</span>;
  if (days < 0) return <Badge tone="red">Overdue {Math.abs(days)}d</Badge>;
  if (days === 0) return <Badge tone="red">Due today</Badge>;
  if (days <= amberWithin) return <Badge tone="amber">{days}d left</Badge>;
  return <Badge tone="gray">{days}d left</Badge>;
}

const PLUS = ['PURCHASE', 'TRANSFER_IN', 'SALE_RETURN', 'SALE_CANCEL'];
const MINUS = ['TRANSFER_OUT', 'SALE', 'VENDOR_RETURN'];

export function MovementBadge({ movement, qty }: { movement: string; qty?: number }) {
  const label = MOVEMENT_LABEL[movement] ?? movement;
  if (movement === 'ADJUSTMENT') return <Badge tone="amber">± {label}</Badge>;
  if (PLUS.includes(movement) || (qty !== undefined && qty > 0 && !MINUS.includes(movement))) return <Badge tone="green">+ {label}</Badge>;
  if (MINUS.includes(movement)) return <Badge tone="red">− {label}</Badge>;
  return <Badge>{label}</Badge>;
}

export function RefLink({ refType, refId, children }: { refType?: string | null; refId?: number | null; children: ReactNode }) {
  const href = refHref(refType, refId);
  if (!href) return <>{children}</>;
  return (
    <Link href={href} className="font-medium text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}

export function ExportButtons({ onExport, disabled }: { onExport: () => void; disabled?: boolean }) {
  return (
    <div className="flex gap-2 no-print">
      <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={onExport} disabled={disabled}>
        Export CSV
      </Button>
      <Button variant="outline" size="sm" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
        Print
      </Button>
    </div>
  );
}

/** Thin progress bar (value 0..1). */
export function Progress({ value, tone = 'brand', className }: { value: number; tone?: 'brand' | 'gold' | 'green'; className?: string }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100;
  const bar = { brand: 'bg-brand-700', gold: 'bg-gold-500', green: 'bg-emerald-500' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', bar)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Small key/value line used in detail cards. */
export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-[13.5px]">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}
