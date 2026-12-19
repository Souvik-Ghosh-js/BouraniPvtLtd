'use client';

import { Layers, Minus, Plus, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, errMsg } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import type { ItemSummary } from '@/lib/types';
import { Button, cn, Modal, Spinner } from './ui';

interface StockSummary {
  slabs: { price_slab_id: number; slab_label: string; category_code: string; category_name: string; price: number; is_highlight: boolean; in_stock: number }[];
}

/**
 * Manual backup when there is no scanner or a tag is missing:
 * choose a price slab + quantity and the system picks the oldest pieces (FIFO) at that location.
 */
export default function SlabPicker({
  open,
  onClose,
  locationId,
  excludeIds = [],
  onItems,
  title = 'Add by price slab (no scanner)',
}: {
  open: boolean;
  onClose: () => void;
  locationId: number | null | undefined;
  excludeIds?: number[];
  onItems: (items: ItemSummary[]) => void;
  title?: string;
}) {
  const { data, isLoading } = useApi<StockSummary>(open && locationId ? '/stock/summary' : null, { location_id: locationId ?? undefined });
  const [qty, setQty] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const g: Record<string, StockSummary['slabs']> = {};
    (data?.slabs ?? []).forEach((s) => (g[s.category_name] ??= []).push(s));
    return g;
  }, [data]);

  const total = Object.values(qty).reduce((a, b) => a + (b || 0), 0);

  const set = (id: number, v: number, max: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(max, v)) }));

  const confirm = async () => {
    setBusy(true);
    try {
      const picked: ItemSummary[] = [];
      for (const [slabId, q] of Object.entries(qty)) {
        if (!q) continue;
        const items = await api.post<ItemSummary[]>('/items/pick', {
          location_id: locationId,
          price_slab_id: Number(slabId),
          qty: q,
          exclude_ids: [...excludeIds, ...picked.map((p) => p.id)],
        });
        picked.push(...items);
      }
      onItems(picked);
      toast.success(`${picked.length} piece${picked.length === 1 ? '' : 's'} added`);
      setQty({});
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-brand-600" /> {title}
        </span>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={confirm} loading={busy} disabled={!total}>
            Add {total || ''} piece{total === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">Oldest stock is picked first (FIFO). Available counts are live for this location.</p>
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-5">
          {Object.entries(groups).map(([cat, slabs]) => (
            <div key={cat}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{cat}</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {slabs.map((s) => {
                  const q = qty[s.price_slab_id] || 0;
                  const avail = s.in_stock;
                  return (
                    <div
                      key={s.price_slab_id}
                      className={cn(
                        'rounded-lg border p-3',
                        s.is_highlight ? 'border-gold-400 bg-gold-50' : 'border-slate-200',
                        avail <= 0 && 'opacity-50',
                        q > 0 && 'ring-2 ring-brand-500',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-semibold text-slate-900">
                          {s.is_highlight && <Star className="h-3.5 w-3.5 text-gold-600" fill="currentColor" />}₹{s.price.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs text-slate-500">{avail} avail.</span>
                      </div>
                      <div className="mt-2 flex items-center gap-1">
                        <button className="rounded-md border border-slate-300 p-1 hover:bg-slate-50 disabled:opacity-40" disabled={q <= 0} onClick={() => set(s.price_slab_id, q - 1, avail)} aria-label="Decrease">
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={avail}
                          value={q || ''}
                          placeholder="0"
                          onChange={(e) => set(s.price_slab_id, Number(e.target.value), avail)}
                          className="h-7 w-full rounded-md border border-slate-300 text-center text-sm tabular-nums focus:border-brand-500 focus:outline-none"
                          disabled={avail <= 0}
                        />
                        <button className="rounded-md border border-slate-300 p-1 hover:bg-slate-50 disabled:opacity-40" disabled={q >= avail} onClick={() => set(s.price_slab_id, q + 1, avail)} aria-label="Increase">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
