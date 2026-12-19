import { q } from '../db.js';
import { round2 } from '../utils/http.js';
import { SLAB_SELECT, SLAB_ORDER, slabLabel } from '../utils/mappers.js';
import { movementSums } from './ledger.js';

/**
 * Per-slab stock summary for one location (or the whole network when locationId is falsy).
 * Movement columns come from stock_ledger; in_stock/values from live items.
 * Network view: received = PURCHASE only (internal TRANSFER_IN would double count), dispatched = all TRANSFER_OUT.
 */
export async function slabSummary(conn, locationId, { showCost = true } = {}) {
  const slabs = await q(conn, `${SLAB_SELECT} ${SLAB_ORDER}`);
  const sums = await movementSums(conn, locationId || null);
  let networkPurchases = null;
  if (!locationId) {
    const rows = await q(
      conn,
      "SELECT price_slab_id, SUM(qty) AS n FROM stock_ledger WHERE movement = 'PURCHASE' GROUP BY price_slab_id",
    );
    networkPurchases = new Map(rows.map((r) => [r.price_slab_id, Number(r.n)]));
  }
  const live = await q(
    conn,
    `SELECT price_slab_id, COUNT(*) AS in_stock, SUM(mrp) AS mrp_value, SUM(unit_cost) AS cost_value
       FROM items WHERE status = 'IN_STOCK' ${locationId ? 'AND location_id = ?' : ''}
      GROUP BY price_slab_id`,
    locationId ? [locationId] : [],
  );
  const sumMap = new Map(sums.map((r) => [r.price_slab_id, r]));
  const liveMap = new Map(live.map((r) => [r.price_slab_id, r]));
  const out = [];
  const totals = { received: 0, dispatched: 0, sold: 0, in_stock: 0, stock_value_mrp: 0, stock_value_cost: showCost ? 0 : null };
  for (const s of slabs) {
    const m = sumMap.get(s.id) || {};
    const l = liveMap.get(s.id) || {};
    const hasActivity = sumMap.has(s.id) || liveMap.has(s.id);
    if (!s.is_active && !hasActivity) continue;
    const received = networkPurchases ? networkPurchases.get(s.id) || 0 : Number(m.received || 0);
    const row = {
      price_slab_id: s.id,
      slab_label: slabLabel(s.category_name, s.price),
      category_code: s.category_code,
      category_name: s.category_name,
      price: Number(s.price),
      is_highlight: !!s.is_highlight,
      received,
      dispatched: Number(m.dispatched || 0),
      sold: Number(m.sale_out || 0) - Number(m.returned_by_customer || 0) - Number(m.sale_cancel || 0),
      returned_by_customer: Number(m.returned_by_customer || 0),
      returned_to_vendor: Number(m.returned_to_vendor || 0),
      adjusted: Number(m.adjusted || 0),
      in_stock: Number(l.in_stock || 0),
      stock_value_mrp: round2(l.mrp_value || 0),
      stock_value_cost: showCost ? round2(l.cost_value || 0) : null,
    };
    out.push(row);
    totals.received += row.received;
    totals.dispatched += row.dispatched;
    totals.sold += row.sold;
    totals.in_stock += row.in_stock;
    totals.stock_value_mrp = round2(totals.stock_value_mrp + row.stock_value_mrp);
    if (showCost) totals.stock_value_cost = round2(totals.stock_value_cost + row.stock_value_cost);
  }
  return { slabs: out, totals };
}
