'use client';

import { createElement, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiError, errMsg } from '@/lib/api';
import type { ItemSummary } from '@/lib/types';
import type { SlabSummaryRow } from './types';

/** ₹650 (highlight) slabs first, then category (Saree before Churidar), then price. */
export function slabSort<T extends { is_highlight: boolean; price: number; category_code?: string; slab_label?: string }>(a: T, b: T) {
  if (a.is_highlight !== b.is_highlight) return a.is_highlight ? -1 : 1;
  const ca = a.category_code ?? a.slab_label ?? '';
  const cb = b.category_code ?? b.slab_label ?? '';
  if (ca !== cb) return cb.localeCompare(ca); // 'S' before 'C'
  return a.price - b.price;
}

/** Group a list of scanned items into per-slab rows (count + MRP value), ₹650 first. */
export function summarizeBySlab(items: Pick<ItemSummary, 'price_slab_id' | 'slab_label' | 'mrp' | 'is_highlight' | 'category_code'>[]): (SlabSummaryRow & { category_code?: string })[] {
  const map = new Map<number, SlabSummaryRow & { category_code?: string }>();
  for (const it of items) {
    const row = map.get(it.price_slab_id) ?? { price_slab_id: it.price_slab_id, slab_label: it.slab_label, price: Number(it.mrp), is_highlight: it.is_highlight, qty: 0, amount: 0, category_code: it.category_code };
    row.qty += 1;
    row.amount += Number(it.mrp);
    map.set(it.price_slab_id, row);
  }
  return Array.from(map.values()).sort(slabSort);
}

export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Browser "leave site?" prompt while there is unsaved work. */
export function useUnsavedWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [active]);
}

/**
 * Item-validation failures carry `details: [{ code, error }]` (one per bad code).
 * Returns the summary plus one line per failed code so staff see exactly which tags failed.
 */
export function errParts(e: unknown): { title: string; lines: string[] } {
  const title = errMsg(e);
  if (e instanceof ApiError && Array.isArray(e.details) && e.details.length) {
    const all = (e.details as { code?: string; error?: string }[]).map((d) => `${d.code ? `${d.code}: ` : ''}${d.error ?? ''}`.trim()).filter(Boolean);
    const lines = all.slice(0, 8);
    if (all.length > 8) lines.push(`…and ${all.length - 8} more`);
    if (lines.length === 1 && title.includes(lines[0])) return { title, lines: [] };
    return { title, lines };
  }
  return { title, lines: [] };
}

/** toast.error with per-code details (if the API returned any). */
export function toastErr(e: unknown) {
  const { title, lines } = errParts(e);
  toast.error(title, lines.length ? { description: createElement('div', { style: { whiteSpace: 'pre-line' } }, lines.join('\n')), duration: 8000 } : undefined);
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
