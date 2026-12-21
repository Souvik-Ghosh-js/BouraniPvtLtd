import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, round2 } from '../utils/http.js';
import { scopedLocation, canSeeCost } from '../middleware/auth.js';
import { istDate, istMonthStart, addDays } from '../utils/dates.js';
import { slabLabel } from '../utils/mappers.js';
import { SALE_LIST_SELECT, mapSaleRow } from '../services/sales.js';
import { getSettings } from '../services/settings.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const loc = scopedLocation(req, req.query.location_id) || null;
    const showCost = canSeeCost(req);
    const today = istDate();
    const monthStart = istMonthStart();
    const trendStart = addDays(today, -13);
    const d30 = addDays(today, -29);
    const settings = await getSettings();

    const sLoc = loc ? 'AND s.location_id = ?' : '';
    const iLoc = loc ? 'AND i.location_id = ?' : '';
    const lp = loc ? [loc] : [];

    const [todayRow] = await query(
      `SELECT COALESCE(SUM(s.net_amount), 0) AS amount, COUNT(*) AS bills, COALESCE(SUM(s.total_qty), 0) AS qty
         FROM sales s WHERE s.status = 'COMPLETED' AND s.created_at >= ? AND s.created_at < DATE_ADD(?, INTERVAL 1 DAY) ${sLoc}`,
      [today, today, ...lp],
    );
    const [monthRow] = await query(
      `SELECT COALESCE(SUM(s.net_amount), 0) AS amount, COALESCE(SUM(s.total_qty), 0) AS qty
         FROM sales s WHERE s.status = 'COMPLETED' AND s.created_at >= ? ${sLoc}`,
      [monthStart, ...lp],
    );
    const [stockRow] = await query(
      `SELECT COUNT(*) AS qty, COALESCE(SUM(i.mrp), 0) AS mrp FROM items i WHERE i.status = 'IN_STOCK' ${iLoc}`,
      lp,
    );
    let whRow = null;
    if (req.user.role !== 'STORE') {
      const [row] = await query(
        `SELECT COUNT(*) AS qty, COALESCE(SUM(i.unit_cost), 0) AS cost
           FROM items i JOIN locations l ON l.id = i.location_id
          WHERE i.status = 'IN_STOCK' AND l.type = 'WAREHOUSE'`,
      );
      whRow = row;
    }

    // Highlight (★) slabs
    const [hlSold] = await query(
      `SELECT COALESCE(SUM(s.created_at >= ? AND s.created_at < DATE_ADD(?, INTERVAL 1 DAY)), 0) AS today_sold,
              COUNT(*) AS month_sold
         FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN price_slabs ps ON ps.id = si.price_slab_id
        WHERE ps.is_highlight = 1 AND si.returned = 0 AND s.status = 'COMPLETED' AND s.created_at >= ? ${sLoc}`,
      [today, today, monthStart, ...lp],
    );
    const [hlStock] = await query(
      `SELECT COUNT(*) AS n FROM items i JOIN price_slabs ps ON ps.id = i.price_slab_id
        WHERE ps.is_highlight = 1 AND i.status = 'IN_STOCK' ${iLoc}`,
      lp,
    );

    // 14-day trend
    const trendRows = await query(
      `SELECT DATE_FORMAT(s.created_at, '%Y-%m-%d') AS d, SUM(s.net_amount) AS amount, SUM(s.total_qty) AS qty
         FROM sales s WHERE s.status = 'COMPLETED' AND s.created_at >= ? ${sLoc}
        GROUP BY d`,
      [trendStart, ...lp],
    );
    const trendMap = new Map(trendRows.map((r) => [r.d, r]));
    const sales_trend = [];
    for (let i = 0; i < 14; i++) {
      const d = addDays(trendStart, i);
      const r = trendMap.get(d);
      sales_trend.push({ date: d, amount: round2(r?.amount || 0), qty: Number(r?.qty || 0) });
    }

    const payRows = await query(
      `SELECT sp.mode, SUM(sp.amount) AS amount FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id
        WHERE s.status = 'COMPLETED' AND s.created_at >= ? AND s.created_at < DATE_ADD(?, INTERVAL 1 DAY) ${sLoc}
        GROUP BY sp.mode`,
      [today, today, ...lp],
    );
    const payment_split_today = { CASH: 0, UPI: 0, CARD: 0, CREDIT_NOTE: 0 };
    for (const p of payRows) payment_split_today[p.mode] = round2(p.amount);

    // Slab stock + 30-day sales
    const slabs = await query(
      `SELECT ps.id, c.code AS category_code, c.name AS category_name, ps.price, ps.is_highlight, ps.is_active,
              (SELECT COUNT(*) FROM items i WHERE i.price_slab_id = ps.id AND i.status = 'IN_STOCK' ${iLoc}) AS in_stock,
              (SELECT COUNT(*) FROM sale_items si JOIN sales s ON s.id = si.sale_id
                WHERE si.price_slab_id = ps.id AND si.returned = 0 AND s.status = 'COMPLETED' AND s.created_at >= ? ${sLoc}) AS sold_30d
         FROM price_slabs ps JOIN categories c ON c.id = ps.category_id
        ORDER BY c.code = 'S' DESC, c.code, ps.price`,
      [...lp, d30, ...lp],
    );
    const slab_stock = slabs
      .filter((s) => s.is_active || Number(s.in_stock) > 0 || Number(s.sold_30d) > 0)
      .map((s) => ({
        price_slab_id: s.id,
        slab_label: slabLabel(s.category_name, s.price),
        category_code: s.category_code,
        price: Number(s.price),
        is_highlight: !!s.is_highlight,
        in_stock: Number(s.in_stock),
        sold_30d: Number(s.sold_30d),
      }));

    let top_locations = [];
    if (req.user.role !== 'STORE') {
      const rows = await query(
        `SELECT l.id AS location_id, l.name, l.type, COALESCE(SUM(s.net_amount), 0) AS month_sales,
                COALESCE(SUM(s.total_qty), 0) AS month_qty
           FROM locations l
           JOIN sales s ON s.location_id = l.id AND s.status = 'COMPLETED' AND s.created_at >= ?
          GROUP BY l.id, l.name, l.type
          ORDER BY month_sales DESC
          LIMIT 10`,
        [monthStart],
      );
      top_locations = rows.map((r) => ({ ...r, month_sales: round2(r.month_sales), month_qty: Number(r.month_qty) }));
    }

    const [dead] = await query(
      `SELECT COUNT(*) AS n FROM items i WHERE i.status = 'IN_STOCK' AND i.received_at < DATE_SUB(?, INTERVAL ? DAY) ${iLoc}`,
      [today, settings.dead_stock_days, ...lp],
    );
    const [exch] = await query(
      `SELECT COUNT(*) AS n FROM items i JOIN vendors v ON v.id = i.vendor_id
        WHERE i.status = 'IN_STOCK'
          AND DATE_ADD(DATE(i.received_at), INTERVAL v.exchange_window_days DAY) BETWEEN ? AND DATE_ADD(?, INTERVAL ? DAY) ${iLoc}`,
      [today, today, settings.exchange_alert_days, ...lp],
    );

    const recent = await query(
      `${SALE_LIST_SELECT} ${loc ? 'WHERE s.location_id = ?' : ''} ORDER BY s.created_at DESC, s.id DESC LIMIT 8`,
      lp,
    );

    res.json({
      kpis: {
        today_sales: round2(todayRow.amount),
        today_bills: Number(todayRow.bills),
        today_qty: Number(todayRow.qty),
        month_sales: round2(monthRow.amount),
        month_qty: Number(monthRow.qty),
        stock_qty: Number(stockRow.qty),
        stock_value_mrp: round2(stockRow.mrp),
        warehouse_stock_qty: whRow ? Number(whRow.qty) : null,
        warehouse_stock_value_cost: whRow && showCost ? round2(whRow.cost) : null,
        highlight: {
          today_sold: Number(hlSold.today_sold),
          month_sold: Number(hlSold.month_sold),
          in_stock: Number(hlStock.n),
        },
      },
      sales_trend,
      payment_split_today,
      slab_stock,
      top_locations,
      alerts: { dead_stock: Number(dead.n), exchange_due: Number(exch.n) },
      recent_sales: recent.map(mapSaleRow),
    });
  }),
);

export default router;
