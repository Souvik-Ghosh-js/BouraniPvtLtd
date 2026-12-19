'use client';

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { ReactNode } from 'react';
import { inr, inrCompact, num, PAYMENT_LABEL } from '@/lib/format';
import type { ModeAmounts } from '@/lib/insights';
import { axisTick, C, PAYMENT_COLORS, PAYMENT_MODES } from './palette';

/* ------------------------------------------------------------ shared bits */

function TooltipBox({ title, rows }: { title: ReactNode; rows: { color?: string; label: string; value: string }[] }) {
  return (
    <div className="min-w-[160px] animate-scale rounded-[10px] border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-pop">
      <div className="mb-1.5 font-semibold text-slate-900">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-500">
            {r.color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="font-medium tabular-nums text-slate-900">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; value?: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-500">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: i.color }} />
          {i.label}
          {i.value && <span className="font-medium tabular-nums text-slate-900">{i.value}</span>}
        </span>
      ))}
    </div>
  );
}

const shortDate = (d: string) => {
  const dt = new Date(d + 'T00:00:00+05:30');
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
};

/* ------------------------------------------------------------ 14-day sales trend */

export function SalesTrendChart({ data, height = 240 }: { data: { date: string; amount: number; qty: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.primary} stopOpacity={0.16} />
            <stop offset="100%" stopColor={C.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="date" tickFormatter={shortDate} tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
        <YAxis tickFormatter={(v) => inrCompact(v)} tick={axisTick} tickLine={false} axisLine={false} width={56} />
        <Tooltip
          cursor={{ stroke: '#d6d2cc', strokeWidth: 1, strokeDasharray: '3 3' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox
                title={shortDate(String(payload[0].payload.date))}
                rows={[
                  { color: C.primary, label: 'Sales', value: inr(payload[0].payload.amount) },
                  { label: 'Pieces', value: num(payload[0].payload.qty) },
                ]}
              />
            ) : null
          }
        />
        <Area type="monotone" dataKey="amount" stroke={C.primary} strokeWidth={2} fill="url(#trendFill)" activeDot={{ r: 5, stroke: C.surface, strokeWidth: 2 }} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------------------------------------ payment split donut */

export function PaymentSplitChart({ split, height = 200 }: { split: ModeAmounts; height?: number }) {
  const data = PAYMENT_MODES.map((m) => ({ mode: m, value: Number(split?.[m] || 0) }));
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative w-full max-w-[200px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={total > 0 ? data.filter((d) => d.value > 0) : [{ mode: 'NONE', value: 1 }]}
              dataKey="value"
              nameKey="mode"
              innerRadius="64%"
              outerRadius="92%"
              stroke={C.surface}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {total > 0 ? data.filter((d) => d.value > 0).map((d) => <Cell key={d.mode} fill={PAYMENT_COLORS[d.mode]} />) : <Cell fill={C.grid} />}
            </Pie>
            {total > 0 && (
              <Tooltip
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <TooltipBox
                      title={PAYMENT_LABEL[String(payload[0].payload.mode)]}
                      rows={[
                        { color: PAYMENT_COLORS[payload[0].payload.mode as keyof ModeAmounts], label: 'Amount', value: inr(payload[0].payload.value) },
                        { label: 'Share', value: `${((Number(payload[0].payload.value) / total) * 100).toFixed(1)}%` },
                      ]}
                    />
                  ) : null
                }
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-500">Today</span>
          <span className="text-lg font-bold tracking-[-0.01em] tabular-nums text-slate-900">{inrCompact(total)}</span>
        </div>
      </div>
      <ul className="w-full flex-1 space-y-2">
        {data.map((d) => (
          <li key={d.mode} className="flex items-center justify-between gap-3 text-[13.5px]">
            <span className="flex items-center gap-2 text-slate-600">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PAYMENT_COLORS[d.mode] }} />
              {PAYMENT_LABEL[d.mode]}
            </span>
            <span className="tabular-nums">
              <span className="font-semibold text-slate-900">{inr(d.value)}</span>
              <span className="ml-2 inline-block w-11 text-right text-xs text-slate-400">{total ? `${Math.round((d.value / total) * 100)}%` : '—'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ slab stock vs sold (grouped horizontal) */

type SlabBarRow = { slab_label: string; is_highlight: boolean; in_stock: number; sold_30d: number };

function SlabTick({ x, y, payload, highlightSet }: any) {
  const label = String(payload?.value ?? '');
  const hl = highlightSet?.has(label);
  return (
    <g transform={`translate(${x},${y})`}>
      {hl && <rect x={-118} y={-10} width={114} height={20} rx={10} fill="#faf0c9" />}
      <text x={-8} y={0} dy={4} textAnchor="end" fontSize={11} fontFamily="inherit" fontWeight={hl ? 700 : 500} fill={hl ? '#7a4217' : C.axis}>
        {hl ? `★ ${label}` : label}
      </text>
    </g>
  );
}

export function SlabStockChart({ rows }: { rows: SlabBarRow[] }) {
  const highlightSet = new Set(rows.filter((r) => r.is_highlight).map((r) => r.slab_label));
  const height = Math.max(200, rows.length * 34 + 40);
  return (
    <div>
      <div className="mb-2">
        <Legend
          items={[
            { color: C.primary, label: 'In stock' },
            { color: C.secondary, label: 'Sold (30 days)' },
          ]}
        />
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid horizontal={false} stroke={C.grid} />
          <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v) => num(v)} allowDecimals={false} />
          <YAxis type="category" dataKey="slab_label" width={124} tickLine={false} axisLine={false} tick={(p: any) => <SlabTick {...p} highlightSet={highlightSet} />} interval={0} />
          <Tooltip
            cursor={{ fill: 'rgba(121,114,107,0.06)' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(payload[0].payload.slab_label)}
                  rows={[
                    { color: C.primary, label: 'In stock', value: num(payload[0].payload.in_stock) },
                    { color: C.secondary, label: 'Sold (30d)', value: num(payload[0].payload.sold_30d) },
                  ]}
                />
              ) : null
            }
          />
          <Bar dataKey="in_stock" name="In stock" fill={C.primary} radius={[0, 6, 6, 0]} maxBarSize={12} />
          <Bar dataKey="sold_30d" name="Sold (30 days)" fill={C.secondary} radius={[0, 6, 6, 0]} maxBarSize={12} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------ daily collections stacked by mode */

export function DailyCollectionsChart({ daily, height = 260 }: { daily: ({ date: string; net: number } & ModeAmounts)[]; height?: number }) {
  return (
    <div>
      <div className="mb-2">
        <Legend items={PAYMENT_MODES.map((m) => ({ color: PAYMENT_COLORS[m], label: PAYMENT_LABEL[m] }))} />
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="24%">
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={axisTick} tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis tickFormatter={(v) => inrCompact(v)} tick={axisTick} tickLine={false} axisLine={false} width={56} />
          <Tooltip
            cursor={{ fill: 'rgba(121,114,107,0.06)' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={shortDate(String(payload[0].payload.date))}
                  rows={[
                    ...PAYMENT_MODES.map((m) => ({ color: PAYMENT_COLORS[m], label: PAYMENT_LABEL[m], value: inr(payload[0].payload[m]) })),
                    { label: 'Net', value: inr(payload[0].payload.net) },
                  ]}
                />
              ) : null
            }
          />
          {PAYMENT_MODES.map((m, i) => (
            <Bar
              key={m}
              dataKey={m}
              stackId="mode"
              fill={PAYMENT_COLORS[m]}
              stroke={C.surface}
              strokeWidth={1}
              maxBarSize={24}
              radius={i === PAYMENT_MODES.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------ slab sales (single series; ₹650 emphasised in gold) */

export function SlabSalesChart({ rows, metric = 'sold_amount' }: { rows: { slab_label: string; is_highlight: boolean; sold_qty: number; sold_amount: number }[]; metric?: 'sold_amount' | 'sold_qty' }) {
  const highlightSet = new Set(rows.filter((r) => r.is_highlight).map((r) => r.slab_label));
  const height = Math.max(200, rows.length * 30 + 40);
  const fmt = metric === 'sold_amount' ? (v: number) => inrCompact(v) : (v: number) => num(v);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid horizontal={false} stroke={C.grid} />
        <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmt} />
        <YAxis type="category" dataKey="slab_label" width={124} tickLine={false} axisLine={false} tick={(p: any) => <SlabTick {...p} highlightSet={highlightSet} />} interval={0} />
        <Tooltip
          cursor={{ fill: 'rgba(121,114,107,0.06)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox
                title={String(payload[0].payload.slab_label)}
                rows={[
                  { color: payload[0].payload.is_highlight ? C.highlight : C.primary, label: 'Sold amount', value: inr(payload[0].payload.sold_amount) },
                  { label: 'Pieces sold', value: num(payload[0].payload.sold_qty) },
                ]}
              />
            ) : null
          }
        />
        <Bar
          dataKey={metric}
          radius={[0, 6, 6, 0]}
          maxBarSize={20}
          label={{ position: 'right', fontSize: 11, fill: C.textMuted, fontFamily: 'inherit', formatter: (v: number) => fmt(v) }}
        >
          {rows.map((r) => (
            <Cell key={r.slab_label} fill={r.is_highlight ? C.highlight : C.primary} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
