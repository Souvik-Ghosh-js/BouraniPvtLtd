/**
 * Chart palette (light surface #ffffff) — validated with the dataviz validator:
 *  - PAYMENT: maroon / blue / teal / violet — all checks pass (CVD ΔE ≥ 19.8 adjacent, contrast ≥ 3:1).
 *  - Two-series charts: maroon + blue (ΔE 24+), highlight emphasis gold-600 vs maroon (ΔE 20+, contrast ≥ 3:1).
 * Text never wears series colours — use slate text tokens; marks carry identity.
 * Neutrals follow the warm slate scale in tailwind.config.ts.
 */
import type { PaymentMode } from '@/lib/types';

export const C = {
  primary: '#861d42', // brand-700
  primarySoft: '#f4c8d5', // brand-200 (area wash is primary @ ~10%)
  secondary: '#257de0', // blue
  highlight: '#b97313', // gold-600 — ₹650 emphasis mark
  highlightBg: '#fdf9ec', // gold-50 — ₹650 row band
  grid: '#f2f0ed', // slate-100 (soft gridlines)
  axis: '#79726b', // slate-500 (muted axis text)
  text: '#191613', // slate-900
  textMuted: '#79726b',
  surface: '#ffffff',
};

export const PAYMENT_MODES: PaymentMode[] = ['CASH', 'UPI', 'CARD', 'CREDIT_NOTE'];

export const PAYMENT_COLORS: Record<PaymentMode, string> = {
  CASH: '#861d42',
  UPI: '#257de0',
  CARD: '#00a888',
  CREDIT_NOTE: '#6a4ce2',
};

/** Axis ticks inherit the page font (Geist) and use muted warm grey. */
export const axisTick = { fill: C.axis, fontSize: 11, fontFamily: 'inherit' };
