import { q } from '../db.js';
import { HttpError, round2 } from '../utils/http.js';
import { LOCATION_COLS, mapLocation, mapLocationPublic, slabLabel } from '../utils/mappers.js';
import { resolveItems } from './items.js';
import { nextChallanNo } from './numbering.js';
import { writeLedger } from './ledger.js';

/**
 * Create a dispatch challan / transfer inside a transaction. Returns transfer id.
 * - Dispatch to FRANCHISE / COMPANY_STORE / WAREHOUSE: moves item location and writes TRANSFER_OUT (-) & TRANSFER_IN (+) ledger.
 * - Dispatch to WHOLESALE buyer: exits company inventory (status = WHOLESALE_DISPATCHED, sold_at = at),
 *   writes TRANSFER_OUT (-) at source ONLY (no TRANSFER_IN on company's books / valuation).
 */
export async function createTransfer(conn, user, input, { at = new Date() } = {}) {
  if (Number(input.from_location_id) === Number(input.to_location_id)) {
    throw new HttpError(400, 'From and To locations must be different');
  }
  const locs = await q(conn, 'SELECT id, code, name, type, is_active FROM locations WHERE id IN (?)', [
    [input.from_location_id, input.to_location_id],
  ]);
  const from = locs.find((l) => l.id === Number(input.from_location_id));
  const to = locs.find((l) => l.id === Number(input.to_location_id));
  if (!from) throw new HttpError(400, 'From location not found');
  if (!to) throw new HttpError(400, 'Destination location not found');
  if (!to.is_active) throw new HttpError(400, `${to.name} is inactive`);

  const items = await resolveItems(
    conn,
    { item_ids: input.item_ids, codes: input.codes },
    { purpose: 'TRANSFER', location_id: from.id, location_name: from.name },
  );

  const isWholesale = to.type === 'WHOLESALE';
  const totalMrp = round2(items.reduce((a, it) => a + Number(it.mrp), 0));
  const challanNo = await nextChallanNo(conn, at);
  const res = await q(
    conn,
    `INSERT INTO transfers (challan_no, from_location_id, to_location_id, total_qty, total_mrp, vehicle_no, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [challanNo, from.id, to.id, items.length, totalMrp, input.vehicle_no || null, input.notes || null, user.id, at],
  );
  const transferId = res.insertId;
  await conn.query('INSERT INTO transfer_items (transfer_id, item_id, price_slab_id, mrp) VALUES ?', [
    items.map((it) => [transferId, it.id, it.price_slab_id, it.mrp]),
  ]);
  const ids = items.map((it) => it.id);

  if (isWholesale) {
    // Wholesale buyers are external dispatch destinations — items leave Bourani on-hand inventory & valuation.
    await q(
      conn,
      "UPDATE items SET status = 'WHOLESALE_DISPATCHED', location_id = ?, last_moved_at = ?, sold_at = ? WHERE id IN (?)",
      [to.id, at, at, ids],
    );
  } else {
    await q(conn, 'UPDATE items SET location_id = ?, last_moved_at = ? WHERE id IN (?)', [to.id, at, ids]);
  }

  const common = { ref_type: 'TRANSFER', ref_id: transferId, ref_no: challanNo, created_by: user.id, at };
  await writeLedger(
    conn,
    items.map((it) => ({ location_id: from.id, price_slab_id: it.price_slab_id, mrp: it.mrp })),
    { ...common, movement: 'TRANSFER_OUT', sign: -1, counterparty: to.name },
  );
  if (!isWholesale) {
    await writeLedger(
      conn,
      items.map((it) => ({ location_id: to.id, price_slab_id: it.price_slab_id, mrp: it.mrp })),
      { ...common, movement: 'TRANSFER_IN', sign: 1, counterparty: from.name },
    );
  }
  return transferId;
}

export const TRANSFER_LIST_SELECT = `
  SELECT t.id, t.challan_no, t.from_location_id, lf.name AS from_location_name, t.to_location_id,
         lt.name AS to_location_name, lt.type AS to_location_type,
         (lt.type = 'WHOLESALE') AS is_wholesale,
         t.total_qty, t.total_mrp, t.vehicle_no, t.notes, t.created_at,
         t.created_by, u.name AS created_by_name
    FROM transfers t
    JOIN locations lf ON lf.id = t.from_location_id
    JOIN locations lt ON lt.id = t.to_location_id
    LEFT JOIN users u ON u.id = t.created_by`;

export async function getTransfer(conn, id, { maskOtherForStoreId = null } = {}) {
  const [t] = await q(conn, `${TRANSFER_LIST_SELECT} WHERE t.id = ?`, [id]);
  if (!t) return null;
  const locs = await q(conn, `SELECT ${LOCATION_COLS} FROM locations WHERE id IN (?)`, [
    [t.from_location_id, t.to_location_id],
  ]);
  const mapLoc = (l) => {
    if (!l) return null;
    if (maskOtherForStoreId && Number(l.id) !== Number(maskOtherForStoreId)) return mapLocationPublic(l);
    return mapLocation(l);
  };
  const items = await q(
    conn,
    `SELECT ti.item_id, i.serial, i.barcode, ti.price_slab_id, c.name AS category_name, s.price, s.is_highlight, ti.mrp
       FROM transfer_items ti
       JOIN items i ON i.id = ti.item_id
       JOIN price_slabs s ON s.id = ti.price_slab_id
       JOIN categories c ON c.id = s.category_id
      WHERE ti.transfer_id = ?
      ORDER BY c.code = 'S' DESC, s.price, i.serial`,
    [id],
  );
  const summary = new Map();
  for (const it of items) {
    let g = summary.get(it.price_slab_id);
    if (!g) {
      g = {
        price_slab_id: it.price_slab_id,
        slab_label: slabLabel(it.category_name, it.price),
        price: Number(it.price),
        is_highlight: !!it.is_highlight,
        qty: 0,
        amount: 0,
      };
      summary.set(it.price_slab_id, g);
    }
    g.qty += 1;
    g.amount = round2(g.amount + Number(it.mrp));
  }
  return {
    ...t,
    is_wholesale: !!t.is_wholesale || t.to_location_type === 'WHOLESALE',
    from_location: mapLoc(locs.find((l) => l.id === t.from_location_id)),
    to_location: mapLoc(locs.find((l) => l.id === t.to_location_id)),
    slab_summary: [...summary.values()],
    items: items.map((it) => ({
      item_id: it.item_id,
      serial: Number(it.serial),
      barcode: it.barcode,
      slab_label: slabLabel(it.category_name, it.price),
      mrp: Number(it.mrp),
    })),
  };
}
