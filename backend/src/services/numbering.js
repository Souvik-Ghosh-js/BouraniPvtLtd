import { fyString, yymm } from '../utils/dates.js';

/**
 * Reserve `count` consecutive values from counter `name` inside the caller's transaction.
 * Returns the FIRST reserved value (values are first .. first+count-1).
 */
export async function reserve(conn, name, count = 1) {
  if (!conn) throw new Error('numbering.reserve requires a transaction connection');
  await conn.query('INSERT INTO counters (name, value) VALUES (?, 0) ON DUPLICATE KEY UPDATE name = name', [name]);
  const [rows] = await conn.query('SELECT value FROM counters WHERE name = ? FOR UPDATE', [name]);
  const current = Number(rows[0].value);
  await conn.query('UPDATE counters SET value = ? WHERE name = ?', [current + count, name]);
  return current + 1;
}

export const pad = (n, len) => String(n).padStart(len, '0');

/** Barcode = categoryCode + price (integer, 4+ digits) + serial (7 digits). */
export function makeBarcode(categoryCode, price, serial) {
  return `${String(categoryCode).toUpperCase()}${pad(Math.round(Number(price)), 4)}${pad(serial, 7)}`;
}

/** PO/<YYMM>/<00001> */
export async function nextPurchaseNo(conn, at = new Date()) {
  const p = yymm(at);
  const n = await reserve(conn, `PURCHASE:${p}`);
  return `PO/${p}/${pad(n, 5)}`;
}

/** CH/<YYMM>/<00001> */
export async function nextChallanNo(conn, at = new Date()) {
  const p = yymm(at);
  const n = await reserve(conn, `CHALLAN:${p}`);
  return `CH/${p}/${pad(n, 5)}`;
}

/** VR/<YYMM>/<00001> */
export async function nextVendorReturnNo(conn, at = new Date()) {
  const p = yymm(at);
  const n = await reserve(conn, `VRETURN:${p}`);
  return `VR/${p}/${pad(n, 5)}`;
}

/** SR/<YYMM>/<00001> (customer sale returns) */
export async function nextSaleReturnNo(conn, at = new Date()) {
  const p = yymm(at);
  const n = await reserve(conn, `SRETURN:${p}`);
  return `SR/${p}/${pad(n, 5)}`;
}

/** <LOCCODE>/<FY>/<000001> — counter per location per financial year. */
export async function nextInvoiceNo(conn, locationCode, at = new Date()) {
  const fy = fyString(at);
  const n = await reserve(conn, `INVOICE:${locationCode}:${fy}`);
  return `${locationCode}/${fy}/${pad(n, 6)}`;
}

/** V0001 */
export async function nextVendorCode(conn) {
  const n = await reserve(conn, 'VENDOR_CODE');
  return `V${pad(n, 4)}`;
}
