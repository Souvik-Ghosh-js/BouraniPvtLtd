import { q } from '../db.js';
import { HttpError, round2 } from '../utils/http.js';
import { VENDOR_COLS, mapVendor, slabLabel } from '../utils/mappers.js';
import { resolveItems } from './items.js';
import { nextVendorReturnNo } from './numbering.js';
import { writeLedger } from './ledger.js';

/**
 * Return/exchange items to a vendor inside a transaction. Returns vendor_return id.
 * input: { vendor_id, type, item_ids, codes, notes }
 * WAREHOUSE users may only return items at their own location.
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

  // Record location: the restricting warehouse, else the location holding most of the items.
  let locationId = restrictLoc?.id;
  if (!locationId) {
    const counts = new Map();
    for (const it of items) counts.set(it.location_id, (counts.get(it.location_id) || 0) + 1);
    locationId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  const totalCost = round2(items.reduce((a, it) => a + Number(it.unit_cost), 0));
  const returnNo = await nextVendorReturnNo(conn, at);
  const r = await q(
    conn,
    `INSERT INTO vendor_returns (return_no, vendor_id, location_id, type, total_qty, total_cost, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [returnNo, vendor.id, locationId, input.type || 'EXCHANGE', items.length, totalCost, input.notes || null, user.id, at],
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

export const VR_LIST_SELECT = `
  SELECT vr.id, vr.return_no, vr.vendor_id, v.name AS vendor_name, vr.location_id, l.name AS location_name, vr.type,
         vr.total_qty, vr.total_cost, vr.notes, vr.created_at, vr.created_by, u.name AS created_by_name
    FROM vendor_returns vr
    JOIN vendors v ON v.id = vr.vendor_id
    JOIN locations l ON l.id = vr.location_id
    LEFT JOIN users u ON u.id = vr.created_by`;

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
  };
}
