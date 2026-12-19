'use client';

import { ScanLine, Keyboard, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { beepError, beepOk } from '@/lib/sound';
import type { ItemSummary } from '@/lib/types';
import { cn, SlabChip } from './ui';

interface Props {
  /** Called with the scanned/typed code. Return false (or throw) to signal rejection (error beep). */
  onScan: (code: string) => Promise<boolean | void> | boolean | void;
  /** Filters for manual-entry suggestions (GET /items/search) */
  searchParams?: { location_id?: number | null; status?: string };
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Keep focus in the field after each scan (POS / dispatch screens) */
  keepFocus?: boolean;
  className?: string;
  size?: 'md' | 'lg';
}

/**
 * Barcode input that works with a USB/Bluetooth scanner (types + Enter)
 * AND as a manual backup: staff can type the full barcode or just the short
 * serial number printed on the tag (e.g. 1234 or #1234). Suggestions appear while typing.
 */
export default function ScanInput({ onScan, searchParams, placeholder, autoFocus = true, disabled, keepFocus = true, className, size = 'lg' }: Props) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<ItemSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastKeyAt = useRef(0);
  const fastTyping = useRef(false);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Debounced suggestions for manual typing (skipped when input arrives at scanner speed)
  useEffect(() => {
    const q = value.trim().replace(/^#/, '');
    if (q.length < 2 || fastTyping.current) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await api.get<ItemSummary[]>('/items/search', {
          q,
          limit: 8,
          status: searchParams?.status === '' ? 'ALL' : (searchParams?.status ?? 'IN_STOCK'),
          location_id: searchParams?.location_id ?? undefined,
        });
        setSuggestions(res);
        setActive(0);
        setOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [value, searchParams?.location_id, searchParams?.status]);

  const submit = async (code: string) => {
    const c = code.trim();
    if (!c || busy) return;
    setBusy(true);
    setOpen(false);
    setSuggestions([]);
    try {
      const ok = await onScan(c);
      if (ok === false) beepError();
      else beepOk();
      setValue('');
    } catch {
      beepError();
    } finally {
      setBusy(false);
      fastTyping.current = false;
      if (keepFocus) setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = Date.now();
    if (e.key.length === 1) {
      fastTyping.current = now - lastKeyAt.current < 35 && value.length > 0;
      lastKeyAt.current = now;
    }
    if (e.key === 'ArrowDown' && open && suggestions.length) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp' && open && suggestions.length) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && suggestions.length && !fastTyping.current && suggestions[active]) submit(suggestions[active].barcode);
      else submit(value);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={cn('relative', className)}>
      <div className="relative">
        <ScanLine className={cn('pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-600', size === 'lg' ? 'h-6 w-6' : 'h-5 w-5')} />
        <input
          ref={inputRef}
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onFocus={() => suggestions.length && setOpen(true)}
          placeholder={placeholder ?? 'Scan barcode — or type barcode / serial no. (e.g. 1234) and press Enter'}
          autoComplete="off"
          spellCheck={false}
          className={cn(
            'block w-full rounded-xl border-[1.5px] border-slate-200 bg-white font-mono tracking-wide text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 transition focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-700/10 disabled:bg-slate-50',
            size === 'lg' ? 'h-14 pl-12 pr-28 text-lg' : 'h-11 pl-11 pr-24 text-base',
          )}
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-2">
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
          ) : (
            <button
              type="button"
              onClick={() => submit(value)}
              disabled={!value.trim() || disabled}
              className="flex items-center gap-1 rounded-full bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Keyboard className="h-3.5 w-3.5" /> Add
            </button>
          )}
        </div>
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {suggestions.map((s, i) => (
            <li
              key={s.id}
              onMouseDown={(e) => {
                e.preventDefault();
                submit(s.barcode);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm', i === active ? 'bg-brand-50' : '')}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold text-slate-900">#{s.serial}</span>
                <span className="font-mono text-xs text-slate-500">{s.barcode}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">{s.location_name}</span>
                <SlabChip size="sm" label={s.slab_label} price={s.mrp} highlight={s.is_highlight} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
