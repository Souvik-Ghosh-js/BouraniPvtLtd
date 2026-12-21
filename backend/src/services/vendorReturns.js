import { q } from '../db.js';
import { HttpError, round2 } from '../utils/http.js';
import { VENDOR_COLS, mapVendor, slabLabel } from '../utils/mappers.js';
import { resolveItems } from './items.js';
import { nextVendorReturnNo } from './numbering.js';
import { writeLedger } from './ledger.js';
import { createPurchase, getPurchase } from './purchases.js';

/**
 * Return/exchange items to a vendor inside a transaction. Returns vendor_return id.
 * input: { vendor_id, type, item_ids, codes, notes }
 * WAREHOUSE users may only return items at their own location.
 * EXCHANGE records start with exchange_status = 'PENDING' until replacement stock is received.
 */
export async function createVendorReturn(conn, user, input, { at = new Date() } = {}) {
  const [vendor] = await q(conn, 'SELECT id, name FROM vendors WHERE id = ?', [input.vendor_id]);
  if (!vendor) throw new HttpError(400, 'Vendor not found');

  let restrictLoc = null;
  if (user.role === 'WAREHOUSE' && user.location_id) {
    const [l] = await q(conn, 'SELECT id, name FROM locations WHERE id = ?', [user.location_id]);
    restrictLoc = l || null;
  }
  const items = await resolveItems(
    conn,
    { item_ids: input.item_ids, codes: input.codes },
    {
      purpose: 'VENDOR_RETURN',
      vendor_id: vendor.id,
      vendor_name: vendor.name,
      location_id: restrictLoc?.id,
      location_name: restrictLoc?.name,
    },
  );

  let locationId = restrictLoc?.id;
  if (!locationId) {
    const counts = new Map();
    for (const it of items) counts.set(it.location_id, (counts.get(it.location_id) || 0) + 1);
    locationId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  const type = input.type || 'EXCHANGE';
  const exchangeStatus = type === 'EXCHANGE' ? 'PENDING' : 'NOT_APPLICABLE';
  const totalCost = round2(items.reduce((a, it) => a + Number(it.unit_cost), 0));
  const returnNo = await nextVendorReturnNo(conn, at);
  const r = await q(
    conn,
    `INSERT INTO vendor_returns (return_no, vendor_id, location_id, type, exchange_status, total_qty, total_cost, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [returnNo, vendor.id, locationId, type, exchangeStatus, items.length, totalCost, input.notes || null, user.id, at],
  );
  const vrId = r.insertId;
  await conn.query('INSERT INTO vendor_return_items (vendor_return_id, item_id, price_slab_id, unit_cost) VALUES ?', [
    items.map((it) => [vrId, it.id, it.price_slab_id, it.unit_cost]),
  ]);
  await q(conn, "UPDATE items SET status = 'RETURNED_TO_VENDOR', last_moved_at = ? WHERE id IN (?)", [
    at,
    items.map((it) => it.id),
  ]);
  await writeLedger(
    conn,
    items.map((it) => ({ location_id: it.location_id, price_slab_id: it.price_slab_id, mrp: it.mrp })),
    {
      movement: 'VENDOR_RETURN',
      sign: -1,
      ref_type: 'VENDOR_RETURN',
      ref_id: vrId,
      ref_no: returnNo,
      counterparty: vendor.name,
      created_by: user.id,
      at,
    },
  );
  return vrId;
}

/**
 * Record replacement goods received against a PENDING vendor exchange.
 * Reuses createPurchase so replacement pieces receive new serials, barcodes mapped to the vendor
 * and price slab, and positive stock_ledger entries atomically.
 */
export async function receiveVendorExchange(conn, user, vrId, input, { at = new Date() } = {}) {
  const [vr] = await q(conn, 'SELECT * FROM vendor_returns WHERE id = ? FOR UPDATE', [vrId]);
  if (!vr) throw new HttpError(404, 'Vendor return not found');
  if (vr.type !== 'EXCHANGE') {
    throw new HttpError(400, `${vr.return_no} is a debit return, not an exchange`);
  }
  if (vr.exchange_status === 'RECEIVED' || vr.replacement_purchase_id) {
    throw new HttpError(400, `Replacement stock for ${vr.return_no} has already been received`);
  }

  let locationId = input.location_id || vr.location_id;
  if (user.role === 'WAREHOUSE' && user.location_id) {
    if (Number(locationId) !== Number(user.location_id)) {
      throw new HttpError(403, 'Warehouse staff can only receive replacement stock into their own warehouse');
    }
    locationId = user.location_id;
  }

  const purchaseNotes = [
    `Replacement against vendor exchange ${vr.return_no}`,
    input.notes || null,
  ]
    .filter(Boolean)
    .join(' — ');

  const purchaseId = await createPurchase(
    conn,
    user,
    {
      vendor_id: vr.vendor_id,
      location_id: locationId,
      vendor_invoice_no: input.vendor_invoice_no || `EX-${vr.return_no}`,
      invoice_date: input.invoice_date || null,
      notes: purchaseNotes,
      lines: input.lines,
    },
    { at },
  );

  await q(
    conn,
    `UPDATE vendor_returns
        SET exchange_status = 'RECEIVED', replacement_purchase_id = ?, received_at = ?, received_by = ?
      WHERE id = ?`,
    [purchaseId, at, user.id, vrId],
  );
  return vrId;
}

export const VR_LIST_SELECT = `
  SELECT vr.id, vr.return_no, vr.vendor_id, v.name AS vendor_name, vr.location_id, l.name AS location_name,
         vr.type, vr.exchange_status, vr.replacement_purchase_id,
         rp.purchase_no AS replacement_purchase_no, rp.total_qty AS replacement_qty,
         vr.received_at, vr.received_by, ru.name AS received_by_name,
         vr.total_qty, vr.total_cost, vr.notes, vr.created_at, vr.created_by, u.name AS created_by_name
    FROM vendor_returns vr
    JOIN vendors v ON v.id = vr.vendor_id
    JOIN locations l ON l.id = vr.location_id
    LEFT JOIN purchases rp ON rp.id = vr.replacement_purchase_id
    LEFT JOIN users u ON u.id = vr.created_by
    LEFT JOIN users ru ON ru.id = vr.received_by`;

export async function getVendorReturn(conn, id) {
  const [vr] = await q(conn, `${VR_LIST_SELECT} WHERE vr.id = ?`, [id]);
  if (!vr) return null;
  const [vendor] = await q(conn, `SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`, [vr.vendor_id]);
  const items = await q(
    conn,
    `SELECT vri.item_id, i.serial, i.barcode, c.name AS category_name, s.price, vri.unit_cost, p.purchase_no, i.received_at
       FROM vendor_return_items vri
       JOIN items i ON i.id = vri.item_id
       JOIN price_slabs s ON s.id = vri.price_slab_id
       JOIN categories c ON c.id = s.category_id
       JOIN purchases p ON p.id = i.purchase_id
      WHERE vri.vendor_return_id = ?
      ORDER BY i.serial`,
    [id],
  );
  const replacement_purchase = vr.replacement_purchase_id
    ? await getPurchase(conn, vr.replacement_purchase_id)
    : null;
  return {
    ...vr,
    vendor: mapVendor(vendor),
    items: items.map((it) => ({
      item_id: it.item_id,
      serial: Number(it.serial),
      barcode: it.barcode,
      slab_label: slabLabel(it.category_name, it.price),
      unit_cost: Number(it.unit_cost),
      purchase_no: it.purchase_no,
      received_at: it.received_at,
    })),
    replacement_purchase,
  };
}
