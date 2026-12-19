import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, paging, optInt } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { optStr, id as idSchema, idArray, codeArray } from '../utils/schemas.js';
import { createVendorReturn, getVendorReturn, VR_LIST_SELECT } from '../services/vendorReturns.js';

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

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const vr = await getVendorReturn(null, Number(req.params.id));
    if (!vr) throw new HttpError(404, 'Vendor return not found');
    res.json(vr);
  }),
);

export default router;
