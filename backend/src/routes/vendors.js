import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction, q } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { VENDOR_COLS, mapVendor } from '../utils/mappers.js';
import { optStr, boolish } from '../utils/schemas.js';
import { nextVendorCode } from '../services/numbering.js';

const router = Router();
router.use(requireRole('ADMIN', 'WAREHOUSE'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.include_inactive !== '1') where.push('v.is_active = 1');
    if (req.query.q) {
      where.push('(v.name LIKE ? OR v.code LIKE ? OR v.phone LIKE ? OR v.city LIKE ?)');
      const like = `%${req.query.q}%`;
      params.push(like, like, like, like);
    }
    const rows = await query(
      `SELECT ${VENDOR_COLS.split(', ').map((c) => `v.${c}`).join(', ')},
              COALESCE(st.in_stock, 0) AS in_stock, COALESCE(st.total_purchased, 0) AS total_purchased
         FROM vendors v
         LEFT JOIN (
           SELECT vendor_id, SUM(status = 'IN_STOCK') AS in_stock, COUNT(*) AS total_purchased
             FROM items GROUP BY vendor_id
         ) st ON st.vendor_id = v.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY v.name`,
      params,
    );
    res.json(rows.map((r) => ({ ...mapVendor(r), in_stock: Number(r.in_stock), total_purchased: Number(r.total_purchased) })));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const [v] = await query(`SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`, [id]);
    if (!v) throw new HttpError(404, 'Vendor not found');
    const [stats] = await query(
      `SELECT COUNT(*) AS total_purchased,
              COALESCE(SUM(status = 'IN_STOCK'), 0) AS in_stock,
              COALESCE(SUM(status = 'SOLD'), 0) AS sold,
              COALESCE(SUM(status = 'RETURNED_TO_VENDOR'), 0) AS returned,
              COALESCE(SUM(CASE WHEN status = 'IN_STOCK' THEN unit_cost ELSE 0 END), 0) AS stock_cost_value
         FROM items WHERE vendor_id = ?`,
      [id],
    );
    const purchases = await query(
      `SELECT id, purchase_no, vendor_invoice_no, total_qty, total_cost, created_at
         FROM purchases WHERE vendor_id = ? ORDER BY created_at DESC, id DESC LIMIT 20`,
      [id],
    );
    res.json({
      ...mapVendor(v),
      stats: {
        total_purchased: Number(stats.total_purchased),
        in_stock: Number(stats.in_stock),
        sold: Number(stats.sold),
        returned: Number(stats.returned),
        stock_cost_value: Number(stats.stock_cost_value),
      },
      purchases,
    });
  }),
);

const base = {
  name: z.string().trim().min(1).max(150),
  contact_person: optStr(120),
  phone: optStr(20),
  email: optStr(120),
  gstin: optStr(20),
  address: optStr(255),
  city: optStr(80),
  exchange_window_days: z.coerce.number().int().min(0).max(3650).optional(),
  notes: optStr(5000),
  is_active: boolish.optional(),
};
const createSchema = z.object({
  code: optStr(20).transform((s) => (s ? s.toUpperCase() : s)),
  ...base,
});
const updateSchema = z.object({
  code: optStr(20).transform((s) => (s ? s.toUpperCase() : s)),
  ...base,
  name: base.name.optional(),
});

const FIELDS = ['code', 'name', 'contact_person', 'phone', 'email', 'gstin', 'address', 'city', 'exchange_window_days', 'notes'];

async function getVendor(id) {
  const [v] = await query(`SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`, [id]);
  return mapVendor(v);
}

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const id = await withTransaction(async (conn) => {
      let code = b.code;
      if (!code) {
        // skip codes already taken manually
        for (let i = 0; i < 50; i++) {
          code = await nextVendorCode(conn);
          const ex = await q(conn, 'SELECT id FROM vendors WHERE code = ?', [code]);
          if (!ex.length) break;
        }
      }
      const r = await q(
        conn,
        `INSERT INTO vendors (code, name, contact_person, phone, email, gstin, address, city, exchange_window_days, notes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          b.name,
          b.contact_person ?? null,
          b.phone ?? null,
          b.email ?? null,
          b.gstin ?? null,
          b.address ?? null,
          b.city ?? null,
          b.exchange_window_days ?? 90,
          b.notes ?? null,
          b.is_active === false ? 0 : 1,
        ],
      );
      return r.insertId;
    });
    res.status(201).json(await getVendor(id));
  }),
);

router.put(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await getVendor(id))) throw new HttpError(404, 'Vendor not found');
    const sets = [];
    const params = [];
    for (const f of FIELDS) {
      if (req.body[f] !== undefined) {
        if (f === 'code' && !req.body[f]) continue;
        sets.push(`${f} = ?`);
        params.push(req.body[f]);
      }
    }
    if (req.body.is_active !== undefined) {
      sets.push('is_active = ?');
      params.push(req.body.is_active ? 1 : 0);
    }
    if (sets.length) await query(`UPDATE vendors SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    res.json(await getVendor(id));
  }),
);

export default router;
