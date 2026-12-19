import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, paging, optInt } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { dateRange } from '../utils/dates.js';
import { slabLabel } from '../utils/mappers.js';
import { optStr, id as idSchema, optId, dateStr, money } from '../utils/schemas.js';
import { createPurchase, getPurchase, PURCHASE_LIST_SELECT } from '../services/purchases.js';
import { getSettings } from '../services/settings.js';

const router = Router();
router.use(requireRole('ADMIN', 'WAREHOUSE'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const where = [];
    const params = [];
    if (req.query.q) {
      where.push('(p.purchase_no LIKE ? OR p.vendor_invoice_no LIKE ? OR v.name LIKE ?)');
      const like = `%${req.query.q}%`;
      params.push(like, like, like);
    }
    const vendorId = optInt(req.query.vendor_id);
    if (vendorId) {
      where.push('p.vendor_id = ?');
      params.push(vendorId);
    }
    where.push(...dateRange('p.created_at', req.query.from, req.query.to, params));
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(
      `SELECT COUNT(*) AS n FROM purchases p JOIN vendors v ON v.id = p.vendor_id ${w}`,
      params,
    );
    const data = await query(`${PURCHASE_LIST_SELECT} ${w} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    res.json({ data, total: Number(cnt.n), page, pageSize });
  }),
);

const lineSchema = z.object({
  price_slab_id: idSchema,
  qty: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(5000, 'Max 5000 pieces per line'),
  unit_cost: money.default(0),
  design_ref: optStr(80),
  color: optStr(50),
  description: optStr(255),
});

const createSchema = z.object({
  vendor_id: idSchema,
  location_id: optId,
  vendor_invoice_no: optStr(60),
  invoice_date: dateStr,
  notes: optStr(5000),
  lines: z.array(lineSchema).min(1, 'Add at least one line').max(200),
});

async function defaultLocation(user) {
  if (user.location_id) return user.location_id;
  const [wh] = await query("SELECT id FROM locations WHERE type = 'WAREHOUSE' AND is_active = 1 ORDER BY id LIMIT 1");
  if (!wh) throw new HttpError(400, 'No warehouse location exists. Create one first.');
  return wh.id;
}

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const input = { ...req.body };
    if (!input.location_id) input.location_id = await defaultLocation(req.user);
    const purchase = await withTransaction(async (conn) => {
      const id = await createPurchase(conn, req.user, input);
      return getPurchase(conn, id);
    });
    res.status(201).json(purchase);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const p = await getPurchase(null, Number(req.params.id));
    if (!p) throw new HttpError(404, 'Purchase not found');
    res.json(p);
  }),
);

router.get(
  '/:id/labels',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const [p] = await query('SELECT id FROM purchases WHERE id = ?', [id]);
    if (!p) throw new HttpError(404, 'Purchase not found');
    const params = [id];
    let extra = '';
    const lineId = optInt(req.query.line_id);
    if (lineId) {
      extra = 'AND i.purchase_line_id = ?';
      params.push(lineId);
    }
    const rows = await query(
      `SELECT i.id AS item_id, i.serial, i.barcode, c.name AS category_name, s.price, s.is_highlight,
              pl.design_ref, pl.color, v.code AS vendor_code
         FROM items i
         JOIN price_slabs s ON s.id = i.price_slab_id
         JOIN categories c ON c.id = s.category_id
         JOIN purchase_lines pl ON pl.id = i.purchase_line_id
         JOIN vendors v ON v.id = i.vendor_id
        WHERE i.purchase_id = ? ${extra}
        ORDER BY i.serial`,
      params,
    );
    const settings = await getSettings();
    res.json({
      company_name: settings.company_name,
      labels: rows.map((r) => ({
        item_id: r.item_id,
        serial: Number(r.serial),
        barcode: r.barcode,
        slab_label: slabLabel(r.category_name, r.price),
        category_name: r.category_name,
        price: Number(r.price),
        is_highlight: !!r.is_highlight,
        design_ref: r.design_ref,
        color: r.color,
        vendor_code: r.vendor_code,
      })),
    });
  }),
);

const printedSchema = z.object({ item_ids: z.array(idSchema).max(20000).optional() });

router.post(
  '/:id/labels/printed',
  validate(printedSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (req.body.item_ids && req.body.item_ids.length) {
      await query('UPDATE items SET label_printed = 1 WHERE purchase_id = ? AND id IN (?)', [id, req.body.item_ids]);
    } else {
      await query('UPDATE items SET label_printed = 1 WHERE purchase_id = ?', [id]);
    }
    res.json({ ok: true });
  }),
);

export default router;
