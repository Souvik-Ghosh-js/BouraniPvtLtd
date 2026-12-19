import { q } from '../db.js';
import { HttpError, round2 } from '../utils/http.js';
import { LOCATION_COLS, VENDOR_COLS, mapLocation, mapVendor, slabLabel } from '../utils/mappers.js';
import { reserve, makeBarcode, nextPurchaseNo } from './numbering.js';
import { writeLedger } from './ledger.js';

const CHUNK = 500;

/**
 * Create a purchase (stock-in) inside a transaction.
 * input: { vendor_id, location_id, vendor_invoice_no, invoice_date, notes, lines: [{ price_slab_id, qty, unit_cost, design_ref, color, description }] }
 * Returns the purchase id.
 */
export async function createPurchase(conn, user, input, { at = new Date() } = {}) {
  const [vendor] = await q(conn, 'SELECT id, name, is_active FROM vendors WHERE id = ?', [input.vendor_id]);
  if (!vendor) throw new HttpError(400, 'Vendor not found');
  if (!vendor.is_active) throw new HttpError(400, `Vendor ${vendor.name} is inactive`);
  const [loc] = await q(conn, 'SELECT id, name, is_active FROM locations WHERE id = ?', [input.location_id]);
  if (!loc) throw new HttpError(400, 'Receiving location not found');

  const slabIds = [...new Set(input.lines.map((l) => l.price_slab_id))];
  const slabs = await q(
    conn,
    `SELECT s.id, s.price, s.is_active, c.code AS category_code, c.name AS category_name
       FROM price_slabs s JOIN categories c ON c.id = s.category_id WHERE s.id IN (?)`,
    [slabIds],
  );
  const slabMap = new Map(slabs.map((s) => [s.id, s]));
  for (const id of slabIds) {
    const s = slabMap.get(id);
    if (!s) throw new HttpError(400, `Price slab ${id} not found`);
    if (!s.is_active) throw new HttpError(400, `Price slab ${slabLabel(s.category_name, s.price)} is inactive`);
  }

  let totalQty = 0;
  let totalCost = 0;
  let totalMrp = 0;
  for (const l of input.lines) {
    const s = slabMap.get(l.price_slab_id);
    totalQty += l.qty;
    totalCost += l.qty * Number(l.unit_cost || 0);
    totalMrp += l.qty * Number(s.price);
  }
  if (totalQty > 20000) throw new HttpError(400, 'A single purchase can contain at most 20,000 pieces');

  const purchaseNo = await nextPurchaseNo(conn, at);
  const res = await q(
    conn,
    `INSERT INTO purchases (purchase_no, vendor_id, location_id, vendor_invoice_no, invoice_date, total_qty, total_cost, total_mrp, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      purchaseNo,
      vendor.id,
      loc.id,
      input.vendor_invoice_no || null,
      input.invoice_date || null,
      totalQty,
      round2(totalCost),
      round2(totalMrp),
      input.notes || null,
      user.id,
      at,
    ],
  );
  const purchaseId = res.insertId;

  let serial = await reserve(conn, 'ITEM_SERIAL', totalQty);
  const itemRows = [];
  const ledgerItems = [];
  for (const l of input.lines) {
    const s = slabMap.get(l.price_slab_id);
    const lr = await q(
      conn,
      `INSERT INTO purchase_lines (purchase_id, price_slab_id, qty, unit_cost, design_ref, color, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [purchaseId, s.id, l.qty, round2(l.unit_cost || 0), l.design_ref || null, l.color || null, l.description || null],
    );
    for (let i = 0; i < l.qty; i++) {
      itemRows.push([
        serial,
        makeBarcode(s.category_code, s.price, serial),
        s.id,
        vendor.id,
        purchaseId,
        lr.insertId,
        round2(l.unit_cost || 0),
        Number(s.price),
        loc.id,
        'IN_STOCK',
        at,
        at,
      ]);
      ledgerItems.push({ location_id: loc.id, price_slab_id: s.id, mrp: Number(s.price) });
      serial++;
    }
  }
  for (let i = 0; i < itemRows.length; i += CHUNK) {
    await conn.query(
      `INSERT INTO items (serial, barcode, price_slab_id, vendor_id, purchase_id, purchase_line_id, unit_cost, mrp, location_id, status, received_at, last_moved_at)
       VALUES ?`,
      [itemRows.slice(i, i + CHUNK)],
    );
  }
  await writeLedger(conn, ledgerItems, {
    movement: 'PURCHASE',
    sign: 1,
    ref_type: 'PURCHASE',
    ref_id: purchaseId,
    ref_no: purchaseNo,
    counterparty: vendor.name,
    created_by: user.id,
    at,
  });
  return purchaseId;
}

export const PURCHASE_LIST_SELECT = `
  SELECT p.id, p.purchase_no, p.vendor_id, v.name AS vendor_name, p.vendor_invoice_no, p.invoice_date,
         p.location_id, l.name AS location_name, p.total_qty, p.total_cost, p.total_mrp, p.notes,
         p.created_at, p.created_by, u.name AS created_by_name
    FROM purchases p
    JOIN vendors v ON v.id = p.vendor_id
    JOIN locations l ON l.id = p.location_id
    LEFT JOIN users u ON u.id = p.created_by`;

export async function getPurchase(conn, id) {
  const [p] = await q(conn, `${PURCHASE_LIST_SELECT} WHERE p.id = ?`, [id]);
  if (!p) return null;
  const [vendor] = await q(conn, `SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`, [p.vendor_id]);
  const [location] = await q(conn, `SELECT ${LOCATION_COLS} FROM locations WHERE id = ?`, [p.location_id]);
  const lines = await q(
    conn,
    `SELECT pl.id, pl.price_slab_id, c.name AS category_name, s.price, s.is_highlight, pl.qty, pl.unit_cost,
            pl.design_ref, pl.color, pl.description,
            (SELECT MIN(serial) FROM items WHERE purchase_line_id = pl.id) AS first_serial,
            (SELECT MAX(serial) FROM items WHERE purchase_line_id = pl.id) AS last_serial
       FROM purchase_lines pl
       JOIN price_slabs s ON s.id = pl.price_slab_id
       JOIN categories c ON c.id = s.category_id
      WHERE pl.purchase_id = ?
      ORDER BY pl.id`,
    [id],
  );
  const counts = await q(conn, 'SELECT status, COUNT(*) AS n FROM items WHERE purchase_id = ? GROUP BY status', [id]);
  const status_counts = { IN_STOCK: 0, SOLD: 0, RETURNED_TO_VENDOR: 0, DAMAGED: 0 };
  for (const c of counts) status_counts[c.status] = Number(c.n);
  return {
    ...p,
    vendor: mapVendor(vendor),
    location: mapLocation(location),
    lines: lines.map((l) => ({
      id: l.id,
      price_slab_id: l.price_slab_id,
      slab_label: slabLabel(l.category_name, l.price),
      price: Number(l.price),
      is_highlight: !!l.is_highlight,
      qty: l.qty,
      unit_cost: Number(l.unit_cost),
      design_ref: l.design_ref,
      color: l.color,
      description: l.description,
      first_serial: l.first_serial === null ? null : Number(l.first_serial),
      last_serial: l.last_serial === null ? null : Number(l.last_serial),
    })),
    status_counts,
  };
}
