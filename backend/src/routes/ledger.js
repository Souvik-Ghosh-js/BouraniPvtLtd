import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, HttpError, paging, round2 } from '../utils/http.js';
import { canSeeCost } from '../middleware/auth.js';
import { dateRange, istDate } from '../utils/dates.js';
import { LOCATION_COLS, mapLocation, slabLabel } from '../utils/mappers.js';
import { slabSummary } from '../services/stock.js';

const router = Router();

const MOVEMENTS = ['PURCHASE', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALE', 'SALE_RETURN', 'SALE_CANCEL', 'VENDOR_RETURN', 'ADJUSTMENT'];

router.get(
  '/locations',
  asyncHandler(async (req, res) => {
    const params = [];
    let where = 'WHERE l.is_active = 1';
    if (req.user.role === 'STORE') {
      where = 'WHERE l.id = ?';
      params.push(req.user.location_id);
    }
    const today = istDate();
    const rows = await query(
      `SELECT l.id AS location_id, l.code, l.name, l.type,
              COALESCE(m.received, 0) AS received, COALESCE(m.dispatched, 0) AS dispatched,
              COALESCE(m.sale_out, 0) AS sale_out, COALESCE(m.returned_by_customer, 0) AS returned_by_customer,
              COALESCE(m.sale_cancel, 0) AS sale_cancel, COALESCE(m.returned_to_vendor, 0) AS returned_to_vendor,
              m.last_activity_at,
              COALESCE(st.in_stock, 0) AS in_stock, COALESCE(st.mrp_value, 0) AS stock_value_mrp,
              COALESCE(ts.amount, 0) AS today_sales_amount, COALESCE(ts.qty, 0) AS today_sales_qty
         FROM locations l
         LEFT JOIN (
           SELECT location_id,
                  SUM(CASE WHEN movement IN ('PURCHASE','TRANSFER_IN') THEN qty ELSE 0 END) AS received,
                  SUM(CASE WHEN movement = 'TRANSFER_OUT' THEN -qty ELSE 0 END) AS dispatched,
                  SUM(CASE WHEN movement = 'SALE' THEN -qty ELSE 0 END) AS sale_out,
                  SUM(CASE WHEN movement = 'SALE_RETURN' THEN qty ELSE 0 END) AS returned_by_customer,
                  SUM(CASE WHEN movement = 'SALE_CANCEL' THEN qty ELSE 0 END) AS sale_cancel,
                  SUM(CASE WHEN movement = 'VENDOR_RETURN' THEN -qty ELSE 0 END) AS returned_to_vendor,
                  MAX(created_at) AS last_activity_at
             FROM stock_ledger GROUP BY location_id
         ) m ON m.location_id = l.id
         LEFT JOIN (
           SELECT location_id, COUNT(*) AS in_stock, SUM(mrp) AS mrp_value
             FROM items WHERE status = 'IN_STOCK' GROUP BY location_id
         ) st ON st.location_id = l.id
         LEFT JOIN (
           SELECT location_id, SUM(net_amount) AS amount, SUM(total_qty) AS qty
             FROM sales WHERE status = 'COMPLETED' AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
            GROUP BY location_id
         ) ts ON ts.location_id = l.id
        ${where}
        ORDER BY l.type = 'WAREHOUSE' DESC, l.name`,
      [today, today, ...params],
    );
    res.json(
      rows.map((r) => ({
        location_id: r.location_id,
        code: r.code,
        name: r.name,
        type: r.type,
        received: Number(r.received),
        dispatched: Number(r.dispatched),
        sold: Number(r.sale_out) - Number(r.returned_by_customer) - Number(r.sale_cancel),
        returned_by_customer: Number(r.returned_by_customer),
        returned_to_vendor: Number(r.returned_to_vendor),
        in_stock: Number(r.in_stock),
        stock_value_mrp: round2(r.stock_value_mrp),
        today_sales_amount: round2(r.today_sales_amount),
        today_sales_qty: Number(r.today_sales_qty),
        last_activity_at: r.last_activity_at || null,
      })),
    );
  }),
);

router.get(
  '/locations/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (req.user.role === 'STORE' && id !== req.user.location_id) {
      throw new HttpError(403, 'You can only view the ledger of your own location');
    }
    const [loc] = await query(`SELECT ${LOCATION_COLS} FROM locations WHERE id = ?`, [id]);
    if (!loc) throw new HttpError(404, 'Location not found');
    const { slabs } = await slabSummary(null, id, { showCost: canSeeCost(req) });

    const { page, pageSize, offset, limit } = paging(req.query);
    const where = ['sl.location_id = ?'];
    const params = [id];
    where.push(...dateRange('sl.created_at', req.query.from, req.query.to, params));
    if (req.query.movement && MOVEMENTS.includes(String(req.query.movement))) {
      where.push('sl.movement = ?');
      params.push(String(req.query.movement));
    }
    const w = `WHERE ${where.join(' AND ')}`;
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM stock_ledger sl ${w}`, params);
    const rows = await query(
      `SELECT sl.id, sl.created_at, sl.movement, c.name AS category_name, s.price, s.is_highlight, sl.qty, sl.amount,
              sl.ref_type, sl.ref_id, sl.ref_no, sl.counterparty, u.name AS created_by_name
         FROM stock_ledger sl
         JOIN price_slabs s ON s.id = sl.price_slab_id
         JOIN categories c ON c.id = s.category_id
         LEFT JOIN users u ON u.id = sl.created_by
        ${w}
        ORDER BY sl.created_at DESC, sl.id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const cnRedemptions = await query(
      `SELECT r.id, cn.code AS credit_note_code, s.id AS sale_id, s.invoice_no,
              il.name AS issued_location_name, rl.name AS redeemed_location_name,
              r.issued_location_id, r.redeemed_location_id, r.amount, r.status, r.created_at, r.reversed_at
         FROM credit_note_redemptions r
         JOIN credit_notes cn ON cn.id = r.credit_note_id
         JOIN sales s ON s.id = r.sale_id
         JOIN locations il ON il.id = r.issued_location_id
         JOIN locations rl ON rl.id = r.redeemed_location_id
        WHERE r.issued_location_id = ? OR r.redeemed_location_id = ?
        ORDER BY r.created_at DESC
        LIMIT 50`,
      [id, id],
    );
    res.json({
      location: mapLocation(loc),
      slabs,
      credit_note_redemptions: cnRedemptions.map((x) => ({
        ...x,
        amount: Number(x.amount),
      })),
      movements: {
        data: rows.map((r) => ({
          id: r.id,
          created_at: r.created_at,
          movement: r.movement,
          slab_label: slabLabel(r.category_name, r.price),
          price: Number(r.price),
          is_highlight: !!r.is_highlight,
          qty: r.qty,
          amount: Number(r.amount),
          ref_type: r.ref_type,
          ref_id: r.ref_id,
          ref_no: r.ref_no,
          counterparty: r.counterparty,
          created_by_name: r.created_by_name,
        })),
        total: Number(cnt.n),
        page,
        pageSize,
      },
    });
  }),
);

export default router;
