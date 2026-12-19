'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, cn, Button } from '@/components/ui';
import { MOVEMENT_LABEL, refHref } from '@/lib/insights';
import { fmtTime } from '@/lib/format';
import { Download, Printer } from 'lucide-react';

/** Pulsing "Live" dot + last-updated time. */
export function LiveIndicator({ updatedAt, validating }: { updatedAt?: number | null; validating?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
      <span className="relative flex h-2 w-2">
        <span className={cn('absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75', 'animate-ping')} />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      Live
      {updatedAt ? <span className="font-normal text-emerald-600/80">· {validating ? 'refreshing…' : `updated ${fmtTime(new Date(updatedAt))}`}</span> : null}
    </span>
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
  const bar = { brand: 'bg-brand-600', gold: 'bg-gold-500', green: 'bg-emerald-500' }[tone];
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <div className={cn('h-full rounded-full transition-all', bar)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Small key/value line used in detail cards. */
export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}
