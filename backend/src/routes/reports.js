import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, round2 } from '../utils/http.js';
import { requireRole, scopedLocation } from '../middleware/auth.js';
import { dateRange } from '../utils/dates.js';
import { slabLabel } from '../utils/mappers.js';

const router = Router();
const MODES = ['CASH', 'UPI', 'CARD', 'CREDIT_NOTE'];

router.get(
  '/valuation',
  requireRole('ADMIN', 'WAREHOUSE'),
  asyncHandler(async (req, res) => {
    const loc = scopedLocation(req, req.query.location_id);
    const rows = await query(
      `SELECT l.id AS location_id, l.name AS location_name, l.type AS location_type, ps.id AS price_slab_id,
              c.code AS category_code, c.name AS category_name, ps.price, ps.is_highlight,
              COUNT(*) AS qty, SUM(i.unit_cost) AS cost_value, SUM(i.mrp) AS mrp_value
         FROM items i
         JOIN locations l ON l.id = i.location_id
         JOIN price_slabs ps ON ps.id = i.price_slab_id
         JOIN categories c ON c.id = ps.category_id
        WHERE i.status = 'IN_STOCK' ${loc ? 'AND i.location_id = ?' : ''}
        GROUP BY l.id, l.name, l.type, ps.id, c.code, c.name, ps.price, ps.is_highlight
        ORDER BY l.type = 'WAREHOUSE' DESC, l.name, c.code = 'S' DESC, ps.price`,
      loc ? [loc] : [],
    );
    const out = [];
    const byLoc = new Map();
    const totals = { qty: 0, cost_value: 0, mrp_value: 0 };
    for (const r of rows) {
      const row = {
        location_id: r.location_id,
        location_name: r.location_name,
        location_type: r.location_type,
        price_slab_id: r.price_slab_id,
        slab_label: slabLabel(r.category_name, r.price),
        category_code: r.category_code,
        price: Number(r.price),
        is_highlight: !!r.is_highlight,
        qty: Number(r.qty),
        cost_value: round2(r.cost_value),
        mrp_value: round2(r.mrp_value),
      };
      out.push(row);
      let g = byLoc.get(r.location_id);
      if (!g) {
        g = { location_id: r.location_id, location_name: r.location_name, location_type: r.location_type, qty: 0, cost_value: 0, mrp_value: 0 };
        byLoc.set(r.location_id, g);
      }
      g.qty += row.qty;
      g.cost_value = round2(g.cost_value + row.cost_value);
      g.mrp_value = round2(g.mrp_value + row.mrp_value);
      totals.qty += row.qty;
      totals.cost_value = round2(totals.cost_value + row.cost_value);
      totals.mrp_value = round2(totals.mrp_value + row.mrp_value);
    }
    res.json({ rows: out, by_location: [...byLoc.values()], totals });
  }),
);

router.get(
  '/collections',
  asyncHandler(async (req, res) => {
    const loc = scopedLocation(req, req.query.location_id);
    const where = ["s.status = 'COMPLETED'"];
    const params = [];
    if (loc) {
      where.push('s.location_id = ?');
      params.push(loc);
    }
    where.push(...dateRange('s.created_at', req.query.from, req.query.to, params));
    const w = `WHERE ${where.join(' AND ')}`;
    // Per-sale payment split, joined once (MODES are constants, not user input)
    const pmJoin = `LEFT JOIN (
        SELECT sale_id, ${MODES.map((m) => `SUM(CASE WHEN mode = '${m}' THEN amount ELSE 0 END) AS ${m}`).join(', ')}
          FROM sale_payments GROUP BY sale_id
      ) pm ON pm.sale_id = s.id`;
    const modeCols = MODES.map((m) => `COALESCE(SUM(pm.${m}), 0) AS ${m}`).join(', ');

    const locRows = await query(
      `SELECT s.location_id, l.name AS location_name, COUNT(*) AS bills, SUM(s.total_qty) AS qty,
              SUM(s.discount_amount) AS discount, SUM(s.net_amount) AS net, ${modeCols}
         FROM sales s JOIN locations l ON l.id = s.location_id ${pmJoin}
        ${w}
        GROUP BY s.location_id, l.name
        ORDER BY net DESC`,
      params,
    );
    const dailyRows = await query(
      `SELECT DATE_FORMAT(s.created_at, '%Y-%m-%d') AS date, SUM(s.net_amount) AS net, ${modeCols}
         FROM sales s ${pmJoin} ${w}
        GROUP BY date ORDER BY date`,
      params,
    );
    const totals = { bills: 0, qty: 0, CASH: 0, UPI: 0, CARD: 0, CREDIT_NOTE: 0, discount: 0, net: 0 };
    const rows = locRows.map((r) => {
      const row = {
        location_id: r.location_id,
        location_name: r.location_name,
        bills: Number(r.bills),
        qty: Number(r.qty),
        CASH: round2(r.CASH),
        UPI: round2(r.UPI),
        CARD: round2(r.CARD),
        CREDIT_NOTE: round2(r.CREDIT_NOTE),
        discount: round2(r.discount),
        net: round2(r.net),
      };
      for (const k of Object.keys(totals)) totals[k] = round2(totals[k] + row[k]);
      return row;
    });
    res.json({
      rows,
      daily: dailyRows.map((r) => ({
        date: r.date,
        CASH: round2(r.CASH),
        UPI: round2(r.UPI),
        CARD: round2(r.CARD),
        CREDIT_NOTE: round2(r.CREDIT_NOTE),
        net: round2(r.net),
      })),
      totals,
    });
  }),
);

router.get(
  '/slab-sales',
  asyncHandler(async (req, res) => {
    const loc = scopedLocation(req, req.query.location_id);
    const sw = ["s.status = 'COMPLETED'", 'si.returned = 0'];
    const sp = [];
    if (loc) {
      sw.push('s.location_id = ?');
      sp.push(loc);
    }
    sw.push(...dateRange('s.created_at', req.query.from, req.query.to, sp));
    const sold = await query(
      `SELECT si.price_slab_id, COUNT(*) AS qty, SUM(si.price * (CASE WHEN s.gross_amount > 0 THEN s.net_amount / s.gross_amount ELSE 1 END)) AS amount
         FROM sale_items si JOIN sales s ON s.id = si.sale_id
        WHERE ${sw.join(' AND ')}
        GROUP BY si.price_slab_id`,
      sp,
    );
    const stock = await query(
      `SELECT price_slab_id, COUNT(*) AS n FROM items WHERE status = 'IN_STOCK' ${loc ? 'AND location_id = ?' : ''} GROUP BY price_slab_id`,
      loc ? [loc] : [],
    );
    const slabs = await query(
      `SELECT ps.id, c.code AS category_code, c.name AS category_name, ps.price, ps.is_highlight, ps.is_active
         FROM price_slabs ps JOIN categories c ON c.id = ps.category_id
        ORDER BY c.code = 'S' DESC, c.code, ps.price`,
    );
    const soldMap = new Map(sold.map((r) => [r.price_slab_id, r]));
    const stockMap = new Map(stock.map((r) => [r.price_slab_id, Number(r.n)]));
    const totals = { sold_qty: 0, sold_amount: 0 };
    const rows = [];
    for (const s of slabs) {
      const so = soldMap.get(s.id);
      const inStock = stockMap.get(s.id) || 0;
      if (!s.is_active && !so && !inStock) continue;
      const row = {
        price_slab_id: s.id,
        slab_label: slabLabel(s.category_name, s.price),
        category_code: s.category_code,
        price: Number(s.price),
        is_highlight: !!s.is_highlight,
        sold_qty: Number(so?.qty || 0),
        sold_amount: round2(so?.amount || 0),
        in_stock: inStock,
      };
      totals.sold_qty += row.sold_qty;
      totals.sold_amount = round2(totals.sold_amount + row.sold_amount);
      rows.push(row);
    }
    res.json({ rows, totals });
  }),
);

export default router;
