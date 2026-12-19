'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, ScanSearch, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/components/ui';
import { startProgress } from '@/components/TopProgress';
import { navFor } from './nav';

/** Looks like a barcode (S06500001234) or a short serial (1234 / #1234). */
const looksLikeCode = (q: string) => /^#?\d{1,10}$/.test(q) || /^[SC]\d{6,}$/i.test(q);

/**
 * Header search: jump to any page by name, or type/scan a barcode or serial
 * and press Enter to open its full details. Ctrl+K / ⌘K focuses it.
 */
export default function GlobalSearch() {
  const { user } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const pages = useMemo(() => navFor(user?.role).flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))), [user?.role]);
  const term = q.trim();
  const results = useMemo(() => {
    const list: { key: string; label: string; hint: string; href: string; icon: any }[] = [];
    if (term && looksLikeCode(term)) list.push({ key: 'code', label: `Look up item ${term}`, hint: 'Barcode / serial', href: `/inventory/lookup?code=${encodeURIComponent(term.replace(/^#/, ''))}`, icon: ScanSearch });
    const t = term.toLowerCase();
    pages
      .filter((p) => !t || p.label.toLowerCase().includes(t) || p.group.toLowerCase().includes(t))
      .slice(0, 8)
      .forEach((p) => list.push({ key: p.href, label: p.label, hint: p.group, href: p.href, icon: p.icon }));
    return list;
  }, [term, pages]);

  useEffect(() => setActive(0), [term]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQ('');
    inputRef.current?.blur();
    startProgress();
    router.push(href);
  };

  return (
    <div className="relative min-w-0 max-w-[420px] flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault();
            go(results[active].href);
          } else if (e.key === 'Escape') {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        placeholder="Search pages, or type a barcode / serial…"
        className="h-9 w-full rounded-full border-[1.5px] border-slate-200 bg-slate-50 pl-9 pr-14 text-[13px] text-slate-900 placeholder:text-slate-400 transition focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-brand-700/10"
        aria-label="Search"
      />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 sm:block">Ctrl K</kbd>
      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 animate-scale overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-pop">
          {results.map((r, i) => {
            const Icon = r.icon;
            return (
              <button
                key={r.key}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(r.href);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn('flex w-full items-center gap-3 px-3.5 py-2 text-left text-[13px]', i === active ? 'bg-brand-700/[0.06] text-brand-900' : 'text-slate-700')}
              >
                <Icon className={cn('h-4 w-4 shrink-0', i === active ? 'text-brand-700' : 'text-slate-400')} />
                <span className="flex-1 truncate font-medium">{r.label}</span>
                <span className="text-[11px] text-slate-400">{r.hint}</span>
                {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-slate-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
