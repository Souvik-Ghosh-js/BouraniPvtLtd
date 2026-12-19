'use client';

import { Store, Warehouse, Building2, Handshake, Truck } from 'lucide-react';
import { Badge } from '@/components/ui';
import { LOCATION_TYPE_LABEL } from '@/lib/format';
import type { LocationType } from '@/lib/types';

const TYPE_TONE: Record<LocationType, 'brand' | 'blue' | 'gold' | 'purple'> = {
  WAREHOUSE: 'brand',
  COMPANY_STORE: 'blue',
  FRANCHISE: 'gold',
  WHOLESALE: 'purple',
};
const TYPE_ICON: Record<LocationType, typeof Store> = {
  WAREHOUSE: Warehouse,
  COMPANY_STORE: Building2,
  FRANCHISE: Handshake,
  WHOLESALE: Truck,
};

export default function LocationTypeBadge({ type }: { type: LocationType }) {
  const Icon = TYPE_ICON[type] ?? Store;
  return (
    <Badge tone={TYPE_TONE[type] ?? 'gray'}>
      <Icon className="h-3 w-3" />
      {LOCATION_TYPE_LABEL[type] ?? type}
    </Badge>
  );
}
