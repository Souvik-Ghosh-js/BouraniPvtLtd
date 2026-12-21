import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, round2, optInt } from '../utils/http.js';
import { scopedLocation } from '../middleware/auth.js';
import { istDate, addDays } from '../utils/dates.js';
import { slabLabel } from '../utils/mappers.js';
import { getSettings } from '../services/settings.js';

const router = Router();

router.get(
  '/dead-stock',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    let days = optInt(req.query.days);
    if (!days || days < 1) days = Number(settings.dead_stock_days) || 90;
    const isStore = req.user.role === 'STORE';
    const loc = scopedLocation(req, req.query.location_id);
    const today = istDate();
    const todayMs = Date.parse(`${today}T00:00:00Z`);

    // Dead stock ages from receipt date (i.received_at), NOT last_moved_at, so transfers
    // never reset the clock and slow stock stays visible through the vendor exchange deadline.
    if (isStore) {
      const params = [today, today, days];
      if (loc) params.push(loc);
      const rows = await query(
        `SELECT i.location_id, l.name AS location_name, i.price_slab_id,
                c.name AS category_name, ps.price, ps.is_highlight, COUNT(*) AS qty,
                MIN(i.received_at) AS oldest_received_at,
                DATEDIFF(?, DATE(MIN(i.received_at))) AS max_age_days
           FROM items i
           JOIN locations l ON l.id = i.location_id
           JOIN price_slabs ps ON ps.id = i.price_slab_id
           JOIN categories c ON c.id = ps.category_id
          WHERE i.status = 'IN_STOCK' AND i.received_at < DATE_SUB(?, INTERVAL ? DAY) ${loc ? 'AND i.location_id = ?' : ''}
          GROUP BY i.location_id, l.name, i.price_slab_id, c.name, ps.price, ps.is_highlight
          ORDER BY max_age_days DESC, qty DESC`,
        params,
      );
      let total = 0;
      const groups = rows.map((r) => {
        total += Number(r.qty);
        return {
          location_id: r.location_id,
          location_name: r.location_name,
          vendor_id: null,
          vendor_name: null,
          price_slab_id: r.price_slab_id,
          slab_label: slabLabel(r.category_name, r.price),
          is_highlight: !!r.is_highlight,
          qty: Number(r.qty),
          oldest_received_at: r.oldest_received_at,
          max_age_days: Number(r.max_age_days),
          exchange_deadline: null,
          exchange_days_left: null,
          cost_value: null,
        };
      });
      return res.json({ days, aged_from: 'received_at', groups, total_qty: total });
    }

    const params = [today, today, days];
    if (loc) params.push(loc);
    const rows = await query(
      `SELECT i.location_id, l.name AS location_name, i.vendor_id, v.name AS vendor_name, i.price_slab_id,
              c.name AS category_name, ps.price, ps.is_highlight, COUNT(*) AS qty,
              MIN(i.received_at) AS oldest_received_at,
              DATEDIFF(?, DATE(MIN(i.received_at))) AS max_age_days,
              DATE_FORMAT(DATE_ADD(DATE(MIN(i.received_at)), INTERVAL MIN(v.exchange_window_days) DAY), '%Y-%m-%d') AS exchange_deadline,
              SUM(i.unit_cost) AS cost_value
         FROM items i
         JOIN locations l ON l.id = i.location_id
         JOIN vendors v ON v.id = i.vendor_id
         JOIN price_slabs ps ON ps.id = i.price_slab_id
         JOIN categories c ON c.id = ps.category_id
        WHERE i.status = 'IN_STOCK' AND i.received_at < DATE_SUB(?, INTERVAL ? DAY) ${loc ? 'AND i.location_id = ?' : ''}
        GROUP BY i.location_id, l.name, i.vendor_id, v.name, i.price_slab_id, c.name, ps.price, ps.is_highlight
        ORDER BY max_age_days DESC, qty DESC`,
      params,
    );
    let total = 0;
    const groups = rows.map((r) => {
      total += Number(r.qty);
      const exLeft = r.exchange_deadline
        ? Math.round((Date.parse(`${r.exchange_deadline}T00:00:00Z`) - todayMs) / 86400000)
        : null;
      return {
        location_id: r.location_id,
        location_name: r.location_name,
        vendor_id: r.vendor_id,
        vendor_name: r.vendor_name,
        price_slab_id: r.price_slab_id,
        slab_label: slabLabel(r.category_name, r.price),
        is_highlight: !!r.is_highlight,
        qty: Number(r.qty),
        oldest_received_at: r.oldest_received_at,
        max_age_days: Number(r.max_age_days),
        exchange_deadline: r.exchange_deadline,
        exchange_days_left: exLeft,
        cost_value: round2(r.cost_value),
      };
    });
    res.json({ days, aged_from: 'received_at', groups, total_qty: total });
  }),
);

router.get(
  '/vendor-exchange',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    let within = optInt(req.query.within);
    if (within === undefined || within < 0) within = Number(settings.exchange_alert_days) || 15;
    const isStore = req.user.role === 'STORE';
    const loc = scopedLocation(req, req.query.location_id);
    const today = istDate();
    const from = addDays(today, -30);
    const to = addDays(today, within);
    const params = [from, to];
    if (loc) params.push(loc);
    const base = `
         FROM items i
         JOIN vendors v ON v.id = i.vendor_id
         JOIN purchases p ON p.id = i.purchase_id
         JOIN locations l ON l.id = i.location_id
        WHERE i.status = 'IN_STOCK'
          AND DATE_ADD(DATE(i.received_at), INTERVAL v.exchange_window_days DAY) BETWEEN ? AND ?
          ${loc ? 'AND i.location_id = ?' : ''}`;
    const rows = await query(
      `SELECT i.vendor_id, v.name AS vendor_name, v.phone AS vendor_phone, i.purchase_id, p.purchase_no,
              MIN(i.received_at) AS received_at,
              DATE_FORMAT(DATE_ADD(DATE(MIN(i.received_at)), INTERVAL MIN(v.exchange_window_days) DAY), '%Y-%m-%d') AS exchange_deadline,
              COUNT(*) AS qty_unsold, SUM(i.unit_cost) AS cost_value
         ${base}
        GROUP BY i.vendor_id, v.name, v.phone, i.purchase_id, p.purchase_no
        ORDER BY exchange_deadline, v.name`,
      params,
    );
    const locRows = await query(
      `SELECT i.purchase_id, l.name AS location_name, COUNT(*) AS qty ${base}
        GROUP BY i.purchase_id, l.name ORDER BY qty DESC`,
      params,
    );
    const byPurchase = new Map();
    for (const r of locRows) {
      if (!byPurchase.has(r.purchase_id)) byPurchase.set(r.purchase_id, []);
      byPurchase.get(r.purchase_id).push({ location_name: r.location_name, qty: Number(r.qty) });
    }
    const todayMs = Date.parse(`${today}T00:00:00Z`);
    res.json({
      within,
      groups: rows.map((r) => ({
        vendor_id: isStore ? null : r.vendor_id,
        vendor_name: isStore ? null : r.vendor_name,
        vendor_phone: isStore ? null : r.vendor_phone,
        purchase_id: isStore ? null : r.purchase_id,
        purchase_no: isStore ? null : r.purchase_no,
        received_at: r.received_at,
        exchange_deadline: r.exchange_deadline,
        days_left: Math.round((Date.parse(`${r.exchange_deadline}T00:00:00Z`) - todayMs) / 86400000),
        qty_unsold: Number(r.qty_unsold),
        cost_value: isStore ? null : round2(r.cost_value),
        by_location: byPurchase.get(r.purchase_id) || [],
      })),
    });
  }),
);

export default router;
