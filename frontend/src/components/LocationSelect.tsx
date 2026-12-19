'use client';

import { useMeta } from '@/lib/hooks';
import { LOCATION_TYPE_LABEL } from '@/lib/format';
import type { LocationType } from '@/lib/types';
import { Select } from './ui';

export default function LocationSelect({
  value,
  onChange,
  types,
  allLabel,
  excludeId,
  className,
  disabled,
}: {
  value: number | '' | null | undefined;
  onChange: (id: number | '') => void;
  types?: LocationType[];
  /** If set, adds an empty option with this label (e.g. "All locations") */
  allLabel?: string;
  excludeId?: number | null;
  className?: string;
  disabled?: boolean;
}) {
  const { locations } = useMeta();
  const list = locations.filter((l) => (!types || types.includes(l.type)) && l.id !== excludeId);
  const grouped = list.reduce<Record<string, typeof list>>((acc, l) => {
    (acc[l.type] ??= []).push(l);
    return acc;
  }, {});
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} className={className} disabled={disabled}>
      {allLabel !== undefined && <option value="">{allLabel}</option>}
      {Object.entries(grouped).map(([type, locs]) => (
        <optgroup key={type} label={LOCATION_TYPE_LABEL[type] ?? type}>
          {locs.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.code})
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
