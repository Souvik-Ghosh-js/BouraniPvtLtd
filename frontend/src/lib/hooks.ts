'use client';

import useSWR, { type SWRConfiguration } from 'swr';
import { fetcher, qs } from './api';
import type { Meta } from './types';

/** Typed SWR wrapper. Pass null path to skip. */
export function useApi<T>(path: string | null, params?: Record<string, any>, config?: SWRConfiguration) {
  const key = path ? path + qs(params) : null;
  return useSWR<T>(key, fetcher, { revalidateOnFocus: true, ...config });
}

/** Categories, slabs, locations, settings — cached for the whole session. */
export function useMeta() {
  const r = useSWR<Meta>('/meta', fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
  const slabs = r.data?.slabs ?? [];
  return {
    ...r,
    meta: r.data,
    slabs,
    activeSlabs: slabs.filter((s) => s.is_active),
    locations: r.data?.locations ?? [],
    settings: r.data?.settings,
  };
}

/** Live refresh interval for "real-time" screens (ms) */
export const LIVE_REFRESH = 15000;
