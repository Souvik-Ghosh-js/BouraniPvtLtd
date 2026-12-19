// IST helpers. All DATETIMEs in MySQL are IST (session tz +05:30).
const IST_OFFSET_MIN = 330;

/** Returns a Date shifted so its UTC getters give IST wall-clock values. */
export function istParts(d = new Date()) {
  const s = new Date(d.getTime() + IST_OFFSET_MIN * 60000);
  return {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth() + 1,
    day: s.getUTCDate(),
    hour: s.getUTCHours(),
    minute: s.getUTCMinutes(),
  };
}

const p2 = (n) => String(n).padStart(2, '0');

/** YYYY-MM-DD of the IST calendar day for a date. */
export function istDate(d = new Date()) {
  const { year, month, day } = istParts(d);
  return `${year}-${p2(month)}-${p2(day)}`;
}

/** YYMM in IST (for challan numbers). */
export function yymm(d = new Date()) {
  const { year, month } = istParts(d);
  return `${String(year).slice(-2)}${p2(month)}`;
}

/** YYMMDD in IST. */
export function yymmdd(d = new Date()) {
  const { year, month, day } = istParts(d);
  return `${String(year).slice(-2)}${p2(month)}${p2(day)}`;
}

/** Indian financial-year string, April start: Dec 2026 → "26-27", Feb 2027 → "26-27". */
export function fyString(d = new Date()) {
  const { year, month } = istParts(d);
  const start = month >= 4 ? year : year - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

/** Add days to a YYYY-MM-DD string. */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
}

/** First day of the IST month (YYYY-MM-DD). */
export function istMonthStart(d = new Date()) {
  const { year, month } = istParts(d);
  return `${year}-${p2(month)}-01`;
}

/** Whole days between two YYYY-MM-DD strings (b - a). */
export function diffDays(a, b) {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Builds a date-range SQL fragment for an IST DATETIME column from YYYY-MM-DD `from`/`to` (inclusive).
 * Pushes params onto `params` and returns an array of conditions.
 */
export function dateRange(column, from, to, params) {
  const conds = [];
  if (from && DATE_RE.test(from)) {
    conds.push(`${column} >= ?`);
    params.push(from);
  }
  if (to && DATE_RE.test(to)) {
    conds.push(`${column} < DATE_ADD(?, INTERVAL 1 DAY)`);
    params.push(to);
  }
  return conds;
}

/** Format a JS Date (from mysql2) as IST "DD-MM-YYYY hh:mm AM" for printing. */
export function formatIst(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  const { year, month, day, hour, minute } = istParts(date);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${p2(day)}-${p2(month)}-${year} ${p2(h12)}:${p2(minute)} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** Convert a JS Date to an IST 'YYYY-MM-DD HH:MM:SS' string suitable for DATETIME params. */
export function toIstSql(d) {
  const s = new Date(d.getTime() + IST_OFFSET_MIN * 60000);
  return `${s.getUTCFullYear()}-${p2(s.getUTCMonth() + 1)}-${p2(s.getUTCDate())} ${p2(s.getUTCHours())}:${p2(
    s.getUTCMinutes(),
  )}:${p2(s.getUTCSeconds())}`;
}
