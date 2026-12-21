/* Types + helpers for dashboard / insights / admin pages (see docs/API_CONTRACT.md). */
import type { LocationType, Location, Vendor, ItemSummary, ItemStatus } from './types';

export interface StockSlabRow {
  price_slab_id: number;
  slab_label: string;
  category_code: 'S' | 'C';
  category_name: string;
  price: number;
  is_highlight: boolean;
  received: number;
  dispatched: number;
  sold: number;
  returned_by_customer: number;
  returned_to_vendor: number;
  adjusted: number;
  in_stock: number;
  stock_value_mrp: number;
  stock_value_cost: number | null;
}

export interface StockSummary {
  location_id: number | null;
  slabs: StockSlabRow[];
  totals: { received: number; dispatched: number; sold: number; in_stock: number; stock_value_mrp: number; stock_value_cost: number | null };
}

export interface SaleListRow {
  id: number;
  invoice_no: string;
  location_id: number;
  location_name: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_qty: number;
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  status: string;
  payment_modes: string;
  created_at: string;
  created_by_name?: string;
}

export type ModeAmounts = { CASH: number; UPI: number; CARD: number; CREDIT_NOTE: number };

export interface DashboardData {
  kpis: {
    today_sales: number;
    today_bills: number;
    today_qty: number;
    month_sales: number;
    month_qty: number;
    stock_qty: number;
    stock_value_mrp: number;
    warehouse_stock_qty: number | null;
    warehouse_stock_value_cost: number | null;
    highlight: { today_sold: number; month_sold: number; in_stock: number };
  };
  sales_trend: { date: string; amount: number; qty: number }[];
  payment_split_today: ModeAmounts;
  slab_stock: { price_slab_id: number; slab_label: string; category_code: 'S' | 'C'; price: number; is_highlight: boolean; in_stock: number; sold_30d: number }[];
  top_locations?: { location_id: number; name: string; type: LocationType; month_sales: number; month_qty: number }[];
  alerts: { dead_stock: number; exchange_due: number };
  recent_sales: SaleListRow[];
}

export interface Availability {
  locations: { id: number; code: string; name: string; type: LocationType }[];
  slabs: { price_slab_id: number; slab_label: string; category_code: 'S' | 'C'; price: number; is_highlight: boolean; total: number; by_location: Record<string, number> }[];
}

export interface LedgerLocationRow {
  location_id: number;
  code: string;
  name: string;
  type: LocationType;
  received: number;
  dispatched: number;
  sold: number;
  returned_by_customer: number;
  returned_to_vendor: number;
  in_stock: number;
  stock_value_mrp: number;
  today_sales_amount: number;
  today_sales_qty: number;
  last_activity_at: string | null;
}

export interface Movement {
  id: number;
  created_at: string;
  movement: string;
  slab_label: string;
  price: number;
  is_highlight: boolean;
  qty: number;
  amount: number;
  ref_type: string | null;
  ref_id: number | null;
  ref_no: string | null;
  counterparty: string | null;
  created_by_name: string | null;
}

export interface LedgerDetail {
  location: Location;
  slabs: StockSlabRow[];
  credit_note_redemptions?: {
    id: number;
    credit_note_code: string;
    sale_id: number;
    invoice_no: string;
    issued_location_id: number;
    issued_location_name: string;
    redeemed_location_id: number;
    redeemed_location_name: string;
    amount: number;
    status: 'APPLIED' | 'REVERSED';
    created_at: string;
    reversed_at?: string | null;
  }[];
  movements: { data: Movement[]; total: number; page: number; pageSize: number };
}

export interface HistoryEvent {
  at: string;
  event: 'PURCHASED' | 'TRANSFERRED' | 'SOLD' | 'RETURNED_BY_CUSTOMER' | 'RETURNED_TO_VENDOR' | 'ADJUSTED' | 'SALE_CANCELLED' | string;
  ref_no?: string | null;
  ref_id?: number | null;
  ref_type?: string | null;
  from_location?: string | null;
  to_location?: string | null;
  note?: string | null;
}

export interface ItemLookup extends Partial<Omit<ItemSummary, 'status'>> {
  cross_branch?: boolean;
  in_own_store?: boolean;
  availability_total?: number;
  availability_by_branch?: { location_id: number; location_name: string; location_type: LocationType; qty: number }[];
  unit_cost: number | null;
  vendor: Vendor | null;
  purchase: { id: number; purchase_no: string; vendor_invoice_no?: string | null; invoice_date?: string | null; created_at: string } | null;
  exchange_deadline: string | null;
  exchange_days_left: number | null;
  age_days?: number;
  history: HistoryEvent[];
  status: ItemStatus | 'AT_OTHER_BRANCH';
  price_slab_id: number;
  slab_label: string;
  category_code: 'S' | 'C';
  category_name: string;
  mrp: number;
  is_highlight: boolean;
}

/* ------------------------------------------------------------ helpers */

/** ₹650 / highlight slabs first, then category (Saree before Churidar), then price. */
export function sortSlabRows<T extends { is_highlight: boolean; price: number; category_code?: string }>(rows: T[]): T[] {
  const catRank = (c?: string) => (c === 'S' ? 0 : c === 'C' ? 1 : 2);
  return [...rows].sort((a, b) => Number(b.is_highlight) - Number(a.is_highlight) || catRank(a.category_code) - catRank(b.category_code) || a.price - b.price);
}

/** Within a single category: highlight first, then price ascending. */
export function sortWithinCategory<T extends { is_highlight: boolean; price: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(b.is_highlight) - Number(a.is_highlight) || a.price - b.price);
}

/** Link target for a ledger / history reference. */
export function refHref(refType: string | null | undefined, refId: number | null | undefined): string | null {
  if (!refType || refId === null || refId === undefined) return null;
  switch (refType.toUpperCase()) {
    case 'TRANSFER':
    case 'TRANSFER_IN':
    case 'TRANSFER_OUT':
      return `/transfers/${refId}`;
    case 'SALE':
    case 'SALE_CANCEL':
      return `/sales/${refId}`;
    case 'SALE_RETURN':
      return `/sales/${refId}`;
    case 'PURCHASE':
      return `/purchases/${refId}`;
    case 'VENDOR_RETURN':
      return `/vendor-returns/${refId}`;
    default:
      return null;
  }
}

export const MOVEMENT_LABEL: Record<string, string> = {
  PURCHASE: 'Stock-In',
  TRANSFER_IN: 'Transfer In',
  TRANSFER_OUT: 'Transfer Out',
  SALE: 'Sale',
  SALE_RETURN: 'Customer Return',
  SALE_CANCEL: 'Sale Cancelled',
  VENDOR_RETURN: 'Vendor Return',
  ADJUSTMENT: 'Adjustment',
};

/* ------------------------------------------------------------ CSV export */

type Cell = string | number | boolean | null | undefined;

export function toCsv(headers: string[], rows: Cell[][]): string {
  const esc = (v: Cell) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const blob = new Blob(['﻿' + toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
