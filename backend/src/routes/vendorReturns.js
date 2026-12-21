import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, paging, optInt } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { optStr, id as idSchema, optId, dateStr, money, idArray, codeArray } from '../utils/schemas.js';
import { createVendorReturn, receiveVendorExchange, getVendorReturn, VR_LIST_SELECT } from '../services/vendorReturns.js';

const router = Router();
router.use(requireRole('ADMIN', 'WAREHOUSE'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const where = [];
    const params = [];
    const vendorId = optInt(req.query.vendor_id);
    if (vendorId) {
      where.push('vr.vendor_id = ?');
      params.push(vendorId);
    }
    if (req.query.exchange_status && ['PENDING', 'RECEIVED', 'NOT_APPLICABLE'].includes(String(req.query.exchange_status))) {
      where.push('vr.exchange_status = ?');
      params.push(String(req.query.exchange_status));
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM vendor_returns vr ${w}`, params);
    const data = await query(`${VR_LIST_SELECT} ${w} ORDER BY vr.created_at DESC, vr.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    res.json({ data, total: Number(cnt.n), page, pageSize });
  }),
);

const createSchema = z
  .object({
    vendor_id: idSchema,
    type: z.enum(['RETURN', 'EXCHANGE']).default('EXCHANGE'),
    item_ids: idArray,
    codes: codeArray,
    notes: optStr(5000),
  })
  .refine((b) => b.item_ids.length + b.codes.length > 0, { message: 'Scan or add at least one item', path: ['codes'] });

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const vr = await withTransaction(async (conn) => {
      const id = await createVendorReturn(conn, req.user, req.body);
      return getVendorReturn(conn, id);
    });
    res.status(201).json(vr);
  }),
);

const receiveLineSchema = z.object({
  price_slab_id: idSchema,
  qty: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(5000, 'Max 5000 pieces per line'),
  unit_cost: money.default(0),
  design_ref: optStr(80),
  color: optStr(50),
  description: optStr(255),
});

const receiveSchema = z.object({
  location_id: optId,
  vendor_invoice_no: optStr(60),
  invoice_date: dateStr,
  notes: optStr(5000),
  lines: z.array(receiveLineSchema).min(1, 'Add at least one replacement slab line').max(200),
});

router.post(
  '/:id/receive',
  validate(receiveSchema),
  asyncHandler(async (req, res) => {
    const vrId = Number(req.params.id);
    const vr = await withTransaction(async (conn) => {
      await receiveVendorExchange(conn, req.user, vrId, req.body);
      return getVendorReturn(conn, vrId);
    });
    res.json(vr);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const vr = await getVendorReturn(null, Number(req.params.id));
    if (!vr) throw new HttpError(404, 'Vendor return not found');
    res.json(vr);
  }),
);

export default router;
