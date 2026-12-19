import { round2 } from '../utils/http.js';
import { q } from '../db.js';

/**
 * Write stock_ledger rows grouped per (location, slab).
 * items: [{ location_id, price_slab_id, mrp }]
 * sign: +1 adds stock, -1 removes stock.
 */
export async function writeLedger(conn, items, { movement, sign, ref_type, ref_id, ref_no, counterparty, created_by, at }) {
  const groups = new Map();
  for (const it of items) {
    const key = `${it.location_id}:${it.price_slab_id}`;
    let g = groups.get(key);
    if (!g) {
      g = { location_id: it.location_id, price_slab_id: it.price_slab_id, qty: 0, amount: 0 };
      groups.set(key, g);
    }
    g.qty += 1;
    g.amount += Number(it.mrp) || 0;
  }
  if (!groups.size) return;
  const when = at || new Date();
  const rows = [...groups.values()].map((g) => [
    g.location_id,
    g.price_slab_id,
    movement,
    sign * g.qty,
    round2(sign * g.amount),
    ref_type,
    ref_id,
    ref_no ?? null,
    counterparty ? String(counterparty).slice(0, 150) : null,
    created_by ?? null,
    when,
  ]);
  await conn.query(
    `INSERT INTO stock_ledger
       (location_id, price_slab_id, movement, qty, amount, ref_type, ref_id, ref_no, counterparty, created_by, created_at)
     VALUES ?`,
    [rows],
  );
}

/**
 * Per-slab movement summary SQL (used by /stock/summary and /ledger/locations/:id).
 * Returns rows keyed by price_slab_id with movement sums; caller merges with live counts.
 */
export async function movementSums(conn, locationId) {
  const params = [];
  let where = '';
  if (locationId) {
    where = 'WHERE location_id = ?';
    params.push(locationId);
  }
  return q(
    conn,
    `SELECT price_slab_id,
            SUM(CASE WHEN movement IN ('PURCHASE','TRANSFER_IN') THEN qty ELSE 0 END) AS received,
            SUM(CASE WHEN movement = 'TRANSFER_OUT' THEN -qty ELSE 0 END) AS dispatched,
            SUM(CASE WHEN movement = 'SALE' THEN -qty ELSE 0 END) AS sale_out,
            SUM(CASE WHEN movement = 'SALE_RETURN' THEN qty ELSE 0 END) AS returned_by_customer,
            SUM(CASE WHEN movement = 'SALE_CANCEL' THEN qty ELSE 0 END) AS sale_cancel,
            SUM(CASE WHEN movement = 'VENDOR_RETURN' THEN -qty ELSE 0 END) AS returned_to_vendor,
            SUM(CASE WHEN movement = 'ADJUSTMENT' THEN qty ELSE 0 END) AS adjusted
       FROM stock_ledger ${where}
      GROUP BY price_slab_id`,
    params,
  );
}
