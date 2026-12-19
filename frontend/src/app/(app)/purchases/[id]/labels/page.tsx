'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Printer, Star } from 'lucide-react';
import { Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import Barcode from '@/components/Barcode';
import RoleGate from '@/components/RoleGate';
import { Button, Card, cn, EmptyState, ErrorBox, Input, PageHeader, Skeleton, Tabs } from '@/components/ui';
import { BackLink } from '@/components/ops/shared';
import type { LabelRow, LabelsResponse } from '@/components/ops/types';
import { api, errMsg } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { num } from '@/lib/format';

type Layout = 'a4' | 'roll';

/* A4 21-up sticker sheet: 3 × 7 labels of 63.5 × 38.1 mm. Roll: 50 × 25 mm thermal labels. */
const CSS: Record<Layout, string> = {
  a4: `
@media print {
  @page { size: A4; margin: 10.7mm 7.2mm; }
  .label-sheet { display: grid !important; grid-template-columns: repeat(3, 63.5mm); grid-auto-rows: 38.1mm; column-gap: 2.5mm; row-gap: 0; padding: 0 !important; box-shadow: none !important; border: 0 !important; background: none !important; }
}`,
  roll: `
@media print {
  @page { size: 50mm 25mm; margin: 0; }
  .label-sheet { display: block !important; padding: 0 !important; box-shadow: none !important; border: 0 !important; background: none !important; }
  .label-sheet .label { break-after: page; page-break-after: always; margin: 0 !important; }
}`,
};

const COMMON_CSS = `
.label { -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow: hidden; box-sizing: border-box; }
.label svg { display: block; width: 100%; }
@media print {
  html, body { background: #fff !important; }
  .label { border-color: transparent; }
  .label.hl { border-color: #000 !important; }
}`;

export default function LabelsPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <Suspense fallback={<LabelSheetSkeleton layout="a4" />}>
        <Labels />
      </Suspense>
    </RoleGate>
  );
}

function Labels() {
  const { id } = useParams<{ id: string }>();
  const lineId = useSearchParams().get('line_id') || undefined;
  const { data, error, mutate } = useApi<LabelsResponse>(id ? `/purchases/${id}/labels` : null, { line_id: lineId }, { revalidateOnFocus: false });
  const [layout, setLayout] = useState<Layout>('a4');
  const [skip, setSkip] = useState(0);
  const [onlyHighlight, setOnlyHighlight] = useState(false);
  const [marking, setMarking] = useState(false);

  const labels = useMemo(() => (data?.labels ?? []).filter((l) => !onlyHighlight || l.is_highlight), [data, onlyHighlight]);
  const hlCount = (data?.labels ?? []).filter((l) => l.is_highlight).length;

  const print = async () => {
    if (marking) return;
    window.print();
    setMarking(true);
    try {
      await api.post(`/purchases/${id}/labels/printed`, { item_ids: labels.map((l) => l.item_id) });
      toast.success(`${num(labels.length)} labels marked as printed`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setMarking(false);
    }
  };

  return (
    <div>
      <style>{COMMON_CSS + CSS[layout]}</style>
      <div className="no-print">
        <BackLink href={`/purchases/${id}`} label="Back to purchase" />
        <PageHeader
          title="Barcode labels"
          subtitle={lineId ? 'Labels for one purchase line' : 'All labels for this purchase'}
          actions={
            <Button size="lg" icon={<Printer className="h-5 w-5" />} onClick={print} loading={marking} disabled={!labels.length}>
              Print {num(labels.length)} labels
            </Button>
          }
        />
        <Card className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 !py-4">
          <Tabs<Layout>
            value={layout}
            onChange={setLayout}
            tabs={[
              { value: 'a4', label: 'A4 sheet · 3 × 7 (63.5 × 38 mm)' },
              { value: 'roll', label: 'Label roll · 50 × 25 mm' },
            ]}
          />
          {layout === 'a4' && (
            <label className="flex items-center gap-2 text-[13px] text-slate-600">
              Skip first
              <Input type="number" min={0} max={20} value={skip || ''} placeholder="0" onChange={(e) => setSkip(Math.max(0, Math.min(20, Number(e.target.value) || 0)))} className="h-8 w-16" />
              positions <span className="text-xs text-slate-400">(partly used sheet)</span>
            </label>
          )}
          {hlCount > 0 && hlCount < (data?.labels.length ?? 0) && (
            <label className="flex cursor-pointer items-center gap-2 rounded-full bg-gold-50 px-3 py-1.5 text-[13px] font-medium text-gold-800 ring-1 ring-gold-200">
              <input type="checkbox" checked={onlyHighlight} onChange={(e) => setOnlyHighlight(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
              Only ₹650 labels ({hlCount})
            </label>
          )}
          {lineId && (
            <Link href={`/purchases/${id}/labels`} className="text-[13px] font-semibold text-brand-700 hover:underline">
              Show all lines
            </Link>
          )}
          <p className="w-full border-t border-slate-100 pt-3 text-xs text-slate-500">
            Tip: in the print dialog set <b>Scale 100%</b> / &quot;Actual size&quot; and margins &quot;Default&quot;. The big <b>#serial</b> on each label lets staff bill or dispatch by typing it when no scanner is available.
          </p>
        </Card>
      </div>

      {error ? (
        <ErrorBox error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <LabelSheetSkeleton layout={layout} />
      ) : !labels.length ? (
        <EmptyState title="No labels" description="No pieces found for this purchase / line." />
      ) : (
        <div
          className={cn(
            'label-sheet mx-auto rounded-lg border border-slate-200 bg-white p-[7mm] shadow-card',
            layout === 'a4' ? 'grid w-[210mm] max-w-full grid-cols-[repeat(3,63.5mm)] justify-center gap-x-[2.5mm] gap-y-[2mm]' : 'flex w-fit max-w-full flex-wrap justify-center gap-[3mm]',
          )}
        >
          {layout === 'a4' && Array.from({ length: skip }).map((_, i) => <div key={`skip${i}`} className="label h-[38.1mm] w-[63.5mm] rounded border border-dashed border-slate-200" />)}
          {labels.map((l) => (layout === 'a4' ? <A4Label key={l.item_id} l={l} /> : <RollLabel key={l.item_id} l={l} />))}
        </div>
      )}
    </div>
  );
}

function LabelSheetSkeleton({ layout }: { layout: Layout }) {
  return (
    <div
      className={cn(
        'no-print mx-auto animate-fade rounded-lg border border-slate-200 bg-white p-[7mm]',
        layout === 'a4' ? 'grid w-[210mm] max-w-full grid-cols-[repeat(3,63.5mm)] justify-center gap-x-[2.5mm] gap-y-[2mm]' : 'flex w-fit max-w-full flex-wrap justify-center gap-[3mm]',
      )}
      role="status"
      aria-label="Loading labels"
    >
      {Array.from({ length: layout === 'a4' ? 12 : 8 }).map((_, i) => (
        <Skeleton key={i} className={layout === 'a4' ? 'h-[38.1mm] w-[63.5mm]' : 'h-[25mm] w-[50mm]'} />
      ))}
    </div>
  );
}

function A4Label({ l }: { l: LabelRow }) {
  return (
    <div
      className={cn(
        'label flex h-[38.1mm] w-[63.5mm] flex-col justify-between rounded px-[3mm] py-[2mm] text-black',
        l.is_highlight ? 'hl border-[2.5px] border-double border-black bg-gold-50' : 'border border-slate-300',
      )}
    >
      <div className="flex items-center justify-between text-[7pt] leading-none">
        <span className="font-bold tracking-[0.25em]">BOURANI</span>
        <span className="uppercase tracking-wide">{l.category_name}</span>
      </div>
      <div className="flex items-center justify-between leading-none">
        <span className="flex items-center gap-[1mm] text-[17pt] font-black tabular-nums">
          {l.is_highlight && <Star className="h-[4.5mm] w-[4.5mm]" fill="currentColor" />}₹{Number(l.price).toLocaleString('en-IN')}
        </span>
        <span className="text-right text-[6pt] leading-tight">
          {l.design_ref && <div>{l.design_ref}</div>}
          {l.color && <div>{l.color}</div>}
          {l.vendor_code && <div className="opacity-70">{l.vendor_code}</div>}
        </span>
      </div>
      <div className="h-[9mm]">
        <Barcode value={l.barcode} height={40} width={2} displayValue={false} className="h-[9mm]" />
      </div>
      <div className="flex items-end justify-between leading-none">
        <span className="font-mono text-[15pt] font-black">#{l.serial}</span>
        <span className="font-mono text-[6.5pt]">{l.barcode}</span>
      </div>
    </div>
  );
}

function RollLabel({ l }: { l: LabelRow }) {
  return (
    <div
      className={cn(
        'label flex h-[25mm] w-[50mm] flex-col justify-between px-[2mm] py-[1.2mm] text-black',
        l.is_highlight ? 'hl border-[2px] border-black bg-gold-50' : 'border border-slate-300',
      )}
    >
      <div className="flex items-center justify-between leading-none">
        <span className="text-[6pt] font-bold tracking-[0.2em]">BOURANI · {l.category_name.toUpperCase()}</span>
        <span className="flex items-center gap-[0.5mm] text-[11pt] font-black tabular-nums">
          {l.is_highlight && <Star className="h-[3mm] w-[3mm]" fill="currentColor" />}₹{Number(l.price).toLocaleString('en-IN')}
        </span>
      </div>
      <div className="h-[8mm]">
        <Barcode value={l.barcode} height={40} width={2} displayValue={false} className="h-[8mm]" />
      </div>
      <div className="flex items-end justify-between leading-none">
        <span className="font-mono text-[12pt] font-black">#{l.serial}</span>
        <span className="text-right font-mono text-[5.5pt] leading-tight">
          {[l.design_ref, l.color].filter(Boolean).join(' · ')}
          <div>{l.barcode}</div>
        </span>
      </div>
    </div>
  );
}
