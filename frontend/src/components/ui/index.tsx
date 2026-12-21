'use client';

import { clsx } from 'clsx';
import { Loader2, X, Inbox, ChevronLeft, ChevronRight, Star, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export const cn = clsx;

/* ------------------------------------------------------------------ Button */
type BtnVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'gold' | 'success';
type BtnSize = 'sm' | 'md' | 'lg' | 'xl' | 'icon';

const btnVariants: Record<BtnVariant, string> = {
  primary: 'bg-brand-700 text-white shadow-brand hover:bg-brand-800 hover:-translate-y-px hover:shadow-[0_4px_16px_rgb(134_29_66/0.28)]',
  secondary: 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100',
  outline: 'border-[1.5px] border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-red-50 text-red-700 border border-red-200/70 hover:bg-red-100',
  gold: 'bg-gradient-to-br from-gold-300 to-gold-400 text-gold-900 shadow-[0_2px_10px_rgb(232_181_46/0.35)] hover:-translate-y-px',
  success: 'bg-emerald-600 text-white shadow-[0_2px_8px_rgb(5_150_105/0.25)] hover:bg-emerald-700 hover:-translate-y-px',
};
const btnSizes: Record<BtnSize, string> = {
  sm: 'h-8 px-3.5 text-xs gap-1.5',
  md: 'h-9 px-4 text-[13px] gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
  xl: 'h-14 px-7 text-base gap-2.5',
  icon: 'h-9 w-9',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: BtnSize;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap rounded-full font-semibold transition-all duration-200 ease-out active:scale-[0.97] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-700/20 disabled:pointer-events-none disabled:opacity-50',
        btnVariants[variant],
        btnSizes[size],
        size === 'icon' && 'rounded-[10px]',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ Form fields */
export function Label({ children, required, className }: { children: ReactNode; required?: boolean; className?: string }) {
  return (
    <label className={cn('mb-1.5 block text-[12.5px] font-semibold text-slate-700', className)}>
      {children}
      {required && <span className="ml-0.5 text-brand-600">*</span>}
    </label>
  );
}

const fieldBase =
  'block w-full rounded-lg border-[1.5px] border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow] duration-200 hover:border-slate-300 focus:border-brand-700 focus:outline-none focus:ring-[3px] focus:ring-brand-700/10 disabled:bg-slate-50 disabled:text-slate-500';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input(
  { className, invalid, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(fieldBase, 'h-10', invalid && 'border-red-400 focus:border-red-500 focus:ring-red-500/10', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(fieldBase, 'h-10 cursor-pointer pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, 'py-2', className)} rows={3} {...rest} />;
});

export function Field({ label, required, hint, error, children, className }: { label?: string; required?: boolean; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label && <Label required={required}>{label}</Label>}
      {children}
      {error ? <p className="mt-1 text-xs font-medium text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Card */
export function Card({ children, className, padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
  return <div className={cn('rounded-xl border border-slate-200 bg-white shadow-card', padded ? 'p-5' : 'overflow-hidden', className)}>{children}</div>;
}

/**
 * Card title bar. Always rendered inside 20px padding (a padded Card, or a `px-5 pt-5` wrapper),
 * so it bleeds to the card edges with a hairline divider — like a classic admin card header.
 */
export function CardHeader({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('-mx-5 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5', className)}>
      <div className="min-w-0">
        <h3 className="text-[14.5px] font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Page header */
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[clamp(1.35rem,2.4vw,1.7rem)] font-extrabold tracking-[-0.02em] text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Badge */
type BadgeTone = 'gray' | 'brand' | 'gold' | 'green' | 'red' | 'blue' | 'amber' | 'purple';
const badgeTones: Record<BadgeTone, string> = {
  gray: 'bg-slate-500/10 text-slate-600',
  brand: 'bg-brand-700/10 text-brand-800',
  gold: 'bg-gold-300/30 text-gold-800',
  green: 'bg-emerald-600/10 text-emerald-800',
  red: 'bg-red-600/10 text-red-800',
  blue: 'bg-blue-600/10 text-blue-800',
  amber: 'bg-amber-600/10 text-amber-800',
  purple: 'bg-violet-600/10 text-violet-800',
};
export function Badge({ children, tone = 'gray', className }: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.04em]', badgeTones[tone], className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [BadgeTone, string]> = {
    IN_STOCK: ['green', 'In Stock'],
    SOLD: ['blue', 'Sold'],
    WHOLESALE_DISPATCHED: ['blue', 'Wholesale Dispatched'],
    RETURNED_TO_VENDOR: ['purple', 'Returned to Vendor'],
    DAMAGED: ['red', 'Damaged'],
    COMPLETED: ['green', 'Completed'],
    CANCELLED: ['red', 'Cancelled'],
    ACTIVE: ['green', 'Active'],
    REDEEMED: ['gray', 'Redeemed'],
    EXPIRED: ['amber', 'Expired'],
    RETURN: ['purple', 'Return'],
    EXCHANGE: ['blue', 'Exchange'],
    PENDING: ['amber', 'Pending replacement'],
    RECEIVED: ['green', 'Replacement received'],
    NOT_APPLICABLE: ['gray', '—'],
    AT_OTHER_BRANCH: ['blue', 'At other branch'],
  };
  const [tone, label] = map[status] ?? ['gray', status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Price-slab chip; ₹650 (highlight) slabs get the signature gold treatment. */
export function SlabChip({ label, price, highlight, size = 'md' }: { label?: string; price: number; highlight?: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold tabular-nums',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        highlight ? 'bg-gradient-to-r from-gold-200 to-gold-300 text-gold-900 ring-1 ring-gold-400/50' : 'bg-slate-100 text-slate-700',
      )}
      title={label}
    >
      {highlight && <Star className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} fill="currentColor" />}
      {label ? label : `₹${Number(price).toLocaleString('en-IN')}`}
    </span>
  );
}

/* ------------------------------------------------------------------ Stats */
export function StatCard({ label, value, sub, icon, tone = 'brand', highlight }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'brand' | 'gold' | 'green' | 'blue' | 'slate'; highlight?: boolean }) {
  const tones = {
    brand: 'bg-brand-700/[0.07] text-brand-700',
    gold: 'bg-gold-300/30 text-gold-700',
    green: 'bg-emerald-600/10 text-emerald-700',
    blue: 'bg-blue-600/10 text-blue-700',
    slate: 'bg-slate-500/10 text-slate-600',
  };
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-white p-5 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lift',
        highlight ? 'border-gold-300 bg-gradient-to-br from-gold-50 via-white to-white' : 'border-slate-200',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{label}</p>
          <p className="mt-2 truncate text-[1.65rem] font-extrabold leading-none tracking-[-0.02em] text-slate-900 tabular-nums">{value}</p>
          {sub && <p className="mt-2 text-xs text-slate-500">{sub}</p>}
        </div>
        {icon && <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] [&>svg]:h-[18px] [&>svg]:w-[18px]', tones[tone])}>{icon}</div>}
      </div>
    </div>
  );
}

/** One card split into stat cells (compact KPI row). */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-5 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]', className)}>{children}</div>;
}
export function StatCell({ label, value, sub, href, highlight, loading }: { label: ReactNode; value: ReactNode; sub?: ReactNode; href?: string; highlight?: boolean; loading?: boolean }) {
  const inner = (
    <>
      <span className={cn('flex items-center gap-1 text-[12.5px]', highlight ? 'font-semibold text-gold-800' : 'text-slate-500')}>
        {highlight && <Star className="h-3 w-3" fill="currentColor" />}
        {label}
      </span>
      {loading ? <div className="skeleton mt-1 h-7 w-20" /> : <strong className="text-[1.4rem] font-semibold leading-tight tracking-[-0.015em] text-slate-900 tabular-nums">{value}</strong>}
      {sub && !loading && <small className="text-[11.5px] text-slate-400">{sub}</small>}
    </>
  );
  const cls = cn(
    'flex min-w-0 flex-col gap-1 px-[18px] py-4 shadow-[1px_0_0_#f2f0ed,0_1px_0_#f2f0ed]',
    highlight && 'bg-gradient-to-br from-gold-50 to-white',
    href && 'transition-colors hover:bg-slate-50',
  );
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Amber "needs attention" chips row (links). */
export function TodoStrip({ items }: { items: { n: number; label: string; href: string }[] }) {
  const list = items.filter((i) => i.n > 0);
  if (!list.length) return null;
  return (
    <div className="mb-4 flex flex-wrap gap-2.5">
      {list.map((t) => (
        <Link key={t.href + t.label} href={t.href} className="flex items-center gap-1.5 rounded-[10px] bg-[#fdf3e1] px-3.5 py-2.5 text-[13.5px] text-[#6b4300] transition-colors hover:bg-[#fbeacb]">
          <AlertCircle className="h-4 w-4" />
          <strong className="font-semibold">{t.n}</strong> {t.label}
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Table */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="min-w-full border-collapse text-sm">{children}</table>
    </div>
  );
}
export function THead({ children }: { children: ReactNode }) {
  return <thead className="bg-[#f8f7f5]">{children}</thead>;
}
export function Th({ children, className, align = 'left' }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center' }) {
  return (
    <th className={cn('whitespace-nowrap border-b border-slate-200 px-4 py-[11px] text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500', `text-${align}`, className)}>
      {children}
    </th>
  );
}
export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="bg-white [&>tr:last-child>td]:border-b-0">{children}</tbody>;
}
export function Tr({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <tr onClick={onClick} className={cn('transition-colors hover:bg-brand-700/[0.018]', onClick && 'cursor-pointer hover:bg-brand-700/[0.035]', className)}>
      {children}
    </tr>
  );
}
export function Td({ children, className, align = 'left', colSpan }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center'; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn('whitespace-nowrap border-b border-slate-100 px-4 py-3 text-[13.5px] text-slate-700', `text-${align}`, align === 'right' && 'tabular-nums', className)}>
      {children}
    </td>
  );
}

/* ------------------------------------------------------------------ Loading states */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-brand-700', className)} />;
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cn('skeleton', className)} style={style} />;
}

/** Table-shaped shimmer placeholder. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="w-full">
      <div className="flex gap-4 border-b border-slate-200 bg-[#f8f7f5] px-4 py-3">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 border-b border-slate-100 px-4 py-3.5 last:border-0">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn('h-3.5 flex-1', c === 0 && 'max-w-[38%]')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Generic content placeholder (used wherever data is loading). */
export function LoadingBlock({ label, rows = 5 }: { label?: string; rows?: number }) {
  return (
    <div className="w-full animate-fade space-y-3 py-4" role="status" aria-label={label ?? 'Loading'}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="h-3.5 w-1/4" />
          <Skeleton className="h-3.5 flex-1" />
          <Skeleton className="h-3.5 w-1/6" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, description, icon, action }: { title: string; description?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-fade flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div className="flex animate-fade items-center justify-between gap-4 rounded-xl border border-red-200/70 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        {msg}
      </span>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Modal */
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  const sizes = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };
  return (
    <div
      className="fixed inset-0 z-50 flex animate-[fadeIn_0.2s_ease] items-end justify-center bg-[rgb(20_8_12/0.5)] backdrop-blur-[6px] sm:items-center sm:p-5 print:hidden"
      onMouseDown={onClose}
    >
      <div
        className={cn(
          'flex max-h-[92dvh] w-full animate-slide-up flex-col overflow-hidden rounded-t-[20px] border border-slate-100 bg-white shadow-pop sm:max-h-[90vh] sm:animate-scale sm:rounded-[14px]',
          sizes[size],
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-[22px] py-4">
            <h2 className="text-base font-extrabold tracking-[-0.01em] text-slate-900">{title}</h2>
            <button
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-[22px] py-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-[22px] py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Tabs */
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-full border border-slate-200 bg-white p-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all duration-200',
            value === t.value ? 'bg-brand-700 text-white shadow-brand' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Pagination */
export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const btn = 'flex h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 transition hover:border-transparent hover:bg-brand-700/[0.07] hover:text-brand-800 disabled:pointer-events-none disabled:opacity-40';
  const nums = Array.from(new Set([1, page - 1, page, page + 1, pages].filter((p) => p >= 1 && p <= pages))).sort((a, b) => a - b);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3.5 text-[13px] text-slate-500">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString('en-IN')}
      </span>
      <div className="flex items-center gap-1.5">
        <button className={btn} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        {nums.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-0.5 text-slate-400">…</span>}
            <button className={cn(btn, n === page && 'border-transparent bg-brand-700 text-white hover:bg-brand-700 hover:text-white')} onClick={() => onChange(n)}>
              {n}
            </button>
          </span>
        ))}
        <button className={btn} disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Toggle */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-brand-700' : 'bg-slate-300')}
      >
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-200 ease-out', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {label}
    </label>
  );
}
