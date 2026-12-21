const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inrFmt2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat('en-IN');

export const inr = (n: number | null | undefined, decimals = false) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? '—' : (decimals ? inrFmt2 : inrFmt).format(Number(n));

/** Compact rupees: ₹1.2L, ₹3.4Cr */
export function inrCompact(n: number | null | undefined) {
  if (n === null || n === undefined) return '—';
  const v = Number(n);
  if (Math.abs(v) >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
  if (Math.abs(v) >= 1e5) return `₹${(v / 1e5).toFixed(2)}L`;
  if (Math.abs(v) >= 1e3) return `₹${(v / 1e3).toFixed(1)}K`;
  return `₹${v.toFixed(0)}`;
}

export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : numFmt.format(Number(n)));

const TZ = 'Asia/Kolkata';

export function fmtDate(d: string | Date | null | undefined) {
  if (!d) return '—';
  const date = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00+05:30') : new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ });
}

export function fmtDateTime(d: string | Date | null | undefined) {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: TZ });
}

export function fmtTime(d: string | Date | null | undefined) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: TZ });
}

/** Today's date as YYYY-MM-DD in IST */
export function todayIST(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString('en-CA', { timeZone: TZ });
}

export function monthStartIST() {
  return todayIST().slice(0, 8) + '01';
}

export const LOCATION_TYPE_LABEL: Record<string, string> = {
  WAREHOUSE: 'Warehouse',
  COMPANY_STORE: 'Company Store',
  FRANCHISE: 'Franchise',
  WHOLESALE: 'Wholesale Buyer',
};

export const STATUS_LABEL: Record<string, string> = {
  IN_STOCK: 'In Stock',
  SOLD: 'Sold',
  RETURNED_TO_VENDOR: 'Returned to Vendor',
  DAMAGED: 'Damaged',
  WHOLESALE_DISPATCHED: 'Wholesale Dispatched',
};

export const ROLE_LABEL: Record<string, string> = { ADMIN: 'Head Office Admin', WAREHOUSE: 'Warehouse Staff', STORE: 'Store Staff' };

export const PAYMENT_LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', CREDIT_NOTE: 'Credit Note' };

export const slabPrice = (p: number) => `₹${Number(p).toLocaleString('en-IN')}`;
