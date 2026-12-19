'use client';

import { todayIST, monthStartIST } from '@/lib/format';
import { Input, Button } from './ui';

export default function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const presets: [string, () => [string, string]][] = [
    ['Today', () => [todayIST(), todayIST()]],
    ['7 days', () => [todayIST(-6), todayIST()]],
    ['This month', () => [monthStartIST(), todayIST()]],
    ['30 days', () => [todayIST(-29), todayIST()]],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" value={from} max={to} onChange={(e) => onChange(e.target.value, to)} className="w-auto" />
      <span className="text-sm text-slate-400">to</span>
      <Input type="date" value={to} min={from} onChange={(e) => onChange(from, e.target.value)} className="w-auto" />
      <div className="flex gap-1">
        {presets.map(([label, fn]) => (
          <Button key={label} size="sm" variant="ghost" onClick={() => onChange(...fn())}>
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
