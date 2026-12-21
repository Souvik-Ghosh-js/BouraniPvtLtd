import { q } from '../db.js';
import { HttpError } from '../utils/http.js';
import { ITEM_SELECT } from '../utils/mappers.js';

const SERIAL_RE = /^#?\d+$/;

/** Parse a scanner/manual code. Numeric (optionally '#'-prefixed) → serial, else barcode (uppercased). */
export function parseCode(raw) {
  const code = String(raw ?? '').trim().replace(/\s+/g, '');
  if (!code) return null;
  if (SERIAL_RE.test(code)) {
    const serial = Number(code.replace('#', ''));
    if (!Number.isSafeInteger(serial) || serial <= 0) return null;
    return { kind: 'serial', value: serial, display: `#${serial}` };
  }
  const barcode = code.toUpperCase();
  return { kind: 'barcode', value: barcode, display: barcode };
}

/** Human label for an item row in messages, matching how it was entered when known. */
export function itemLabel(row, parsed) {
  if (parsed?.kind === 'serial') return `#${row.serial}`;
  return row.barcode;
}

/** Find a single item (raw row with joins) by scanner/manual code. */
export async function findItemByCode(conn, rawCode, { forUpdate = false } = {}) {
  const parsed = parseCode(rawCode);
  if (!parsed) return { parsed: null, row: null };
  const col = parsed.kind === 'serial' ? 'i.serial' : 'i.barcode';
  const rows = await q(conn, `${ITEM_SELECT} WHERE ${col} = ? ${forUpdate ? 'FOR UPDATE OF i' : ''}`, [parsed.value]);
  return { parsed, row: rows[0] || null };
}

/** Latest active sale invoice for an item (for "already SOLD" messages). */
async function soldInvoiceNo(conn, itemId) {
  const rows = await q(
    conn,
    `SELECT s.invoice_no FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE si.item_id = ? AND si.returned = 0 AND s.status = 'COMPLETED'
      ORDER BY si.id DESC LIMIT 1`,
    [itemId],
  );
  return rows[0]?.invoice_no || null;
}

async function vendorReturnNo(conn, itemId) {
  const rows = await q(
    conn,
    `SELECT vr.return_no FROM vendor_return_items vri JOIN vendor_returns vr ON vr.id = vri.vendor_return_id
      WHERE vri.item_id = ? ORDER BY vr.id DESC LIMIT 1`,
    [itemId],
  );
  return rows[0]?.return_no || null;
}

async function wholesaleChallanNo(conn, itemId) {
  const rows = await q(
    conn,
    `SELECT t.challan_no FROM transfer_items ti JOIN transfers t ON t.id = ti.transfer_id
       JOIN locations lt ON lt.id = t.to_location_id
      WHERE ti.item_id = ? AND lt.type = 'WHOLESALE'
      ORDER BY t.id DESC LIMIT 1`,
    [itemId],
  );
  return rows[0]?.challan_no || null;
}

/**
 * Returns a human-friendly reason why `row` can't be used for `purpose`, or null if OK.
 * opts: { location_id, location_name, vendor_id, vendor_name, hideBranchDetails }
 */
export async function itemProblem(conn, row, parsed, purpose, opts = {}) {
  const label = `Item ${itemLabel(row, parsed)}`;
  if (row.status === 'SOLD') {
    if (opts.hideBranchDetails && opts.location_id && Number(row.location_id) !== Number(opts.location_id)) {
      return `${label} is already SOLD`;
    }
    const inv = await soldInvoiceNo(conn, row.id);
    return `${label} is already SOLD${inv ? ` (invoice ${inv})` : ''}`;
  }
  if (row.status === 'WHOLESALE_DISPATCHED') {
    const ch = opts.hideBranchDetails ? null : await wholesaleChallanNo(conn, row.id);
    return `${label} was already dispatched to a wholesale buyer${ch ? ` (${ch})` : ''}`;
  }
  if (row.status === 'RETURNED_TO_VENDOR') {
    const vr = opts.hideBranchDetails ? null : await vendorReturnNo(conn, row.id);
    return `${label} was already RETURNED TO VENDOR${vr ? ` (${vr})` : ''}`;
  }
  if (row.status === 'DAMAGED') return `${label} is marked DAMAGED and cannot be used`;
  if (row.status !== 'IN_STOCK') return `${label} is not in stock (${row.status})`;
  if (opts.location_id && Number(row.location_id) !== Number(opts.location_id)) {
    if (opts.hideBranchDetails) {
      return `${label} is not in stock at ${opts.location_name || 'your store'}`;
    }
    return `${label} is at ${row.location_name}, not at ${opts.location_name || 'this location'}`;
  }
  if (purpose === 'VENDOR_RETURN' && opts.vendor_id && Number(row.vendor_id) !== Number(opts.vendor_id)) {
    return `${label} belongs to vendor ${row.vendor_name}, not ${opts.vendor_name || 'the selected vendor'}`;
  }
  return null;
}

function summarise(messages) {
  if (messages.length <= 3) return messages.join('; ');
  return `${messages.slice(0, 3).join('; ')} … and ${messages.length - 3} more problem(s)`;
}

/**
 * Resolve item_ids + codes into locked item rows and validate them for a purpose.
 * Throws 400 listing every problem (details: [{ code, error }]).
 * opts: { purpose, location_id, location_name, vendor_id, vendor_name, forUpdate = true }
 */
export async function resolveItems(conn, { item_ids = [], codes = [] }, opts = {}) {
  const forUpdate = opts.forUpdate !== false;
  const lock = forUpdate ? 'FOR UPDATE OF i' : '';
  const problems = [];
  const entries = []; // { input, parsed, row }

  const ids = [...new Set((item_ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if ((item_ids || []).length !== ids.length) {
    const seen = new Set();
    for (const id of item_ids || []) {
      if (seen.has(Number(id))) problems.push({ code: String(id), error: `Item id ${id} was added twice` });
      seen.add(Number(id));
    }
  }
  if (ids.length) {
    const rows = await q(conn, `${ITEM_SELECT} WHERE i.id IN (?) ${lock}`, [ids]);
    const byId = new Map(rows.map((r) => [Number(r.id), r]));
    for (const id of ids) {
      const row = byId.get(id);
      if (!row) problems.push({ code: String(id), error: `Item id ${id} not found` });
      else entries.push({ input: String(id), parsed: null, row });
    }
  }

  const parsedCodes = [];
  for (const c of codes || []) {
    const parsed = parseCode(c);
    if (!parsed) problems.push({ code: String(c), error: `"${c}" is not a valid barcode or serial number` });
    else parsedCodes.push({ input: String(c), parsed });
  }
  const serials = parsedCodes.filter((p) => p.parsed.kind === 'serial').map((p) => p.parsed.value);
  const barcodes = parsedCodes.filter((p) => p.parsed.kind === 'barcode').map((p) => p.parsed.value);
  const bySerial = new Map();
  const byBarcode = new Map();
  if (serials.length) {
    const rows = await q(conn, `${ITEM_SELECT} WHERE i.serial IN (?) ${lock}`, [serials]);
    for (const r of rows) bySerial.set(Number(r.serial), r);
  }
  if (barcodes.length) {
    const rows = await q(conn, `${ITEM_SELECT} WHERE i.barcode IN (?) ${lock}`, [barcodes]);
    for (const r of rows) byBarcode.set(String(r.barcode).toUpperCase(), r);
  }
  for (const pc of parsedCodes) {
    const row = pc.parsed.kind === 'serial' ? bySerial.get(pc.parsed.value) : byBarcode.get(pc.parsed.value);
    if (!row) problems.push({ code: pc.input, error: `Item ${pc.parsed.display} not found` });
    else entries.push({ input: pc.input, parsed: pc.parsed, row });
  }

  // Duplicates (same physical piece entered twice, e.g. once by barcode and once by serial)
  const seen = new Map();
  const unique = [];
  for (const e of entries) {
    const id = Number(e.row.id);
    if (seen.has(id)) {
      problems.push({ code: e.input, error: `Item ${itemLabel(e.row, e.parsed)} was added twice` });
      continue;
    }
    seen.set(id, e);
    unique.push(e);
  }

  if (opts.purpose) {
    for (const e of unique) {
      const p = await itemProblem(conn, e.row, e.parsed, opts.purpose, opts);
      if (p) problems.push({ code: e.input, item_id: e.row.id, error: p });
    }
  }

  if (problems.length) {
    throw new HttpError(400, summarise(problems.map((p) => p.error)), problems);
  }
  if (!unique.length) throw new HttpError(400, 'Please scan or enter at least one item');
  return unique.map((e) => e.row);
}
