import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, paging } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole, scopedLocation } from '../middleware/auth.js';
import { dateRange } from '../utils/dates.js';
import { optStr, id as idSchema, optId, idArray, codeArray } from '../utils/schemas.js';
import { createTransfer, getTransfer, TRANSFER_LIST_SELECT } from '../services/transfers.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const where = [];
    const params = [];
    const loc = scopedLocation(req, req.query.location_id);
    const direction = req.query.direction;
    if (loc) {
      if (direction === 'in') where.push('t.to_location_id = ?');
      else if (direction === 'out') where.push('t.from_location_id = ?');
      else where.push('(t.from_location_id = ? OR t.to_location_id = ?)');
      params.push(loc);
      if (direction !== 'in' && direction !== 'out') params.push(loc);
    }
    if (req.query.q) {
      where.push('(t.challan_no LIKE ? OR t.vehicle_no LIKE ?)');
      params.push(`%${req.query.q}%`, `%${req.query.q}%`);
    }
    where.push(...dateRange('t.created_at', req.query.from, req.query.to, params));
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM transfers t ${w}`, params);
    const data = await query(`${TRANSFER_LIST_SELECT} ${w} ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    res.json({ data, total: Number(cnt.n), page, pageSize });
  }),
);

const createSchema = z
  .object({
    from_location_id: optId,
    to_location_id: idSchema,
    item_ids: idArray,
    codes: codeArray,
    vehicle_no: optStr(30),
    notes: optStr(5000),
  })
  .refine((b) => b.item_ids.length + b.codes.length > 0, { message: 'Scan or add at least one item', path: ['codes'] });

router.post(
  '/',
  requireRole('ADMIN', 'WAREHOUSE'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const input = { ...req.body };
    if (req.user.role === 'WAREHOUSE') {
      if (!req.user.location_id) {
        throw new HttpError(403, 'Your warehouse account is not assigned to a warehouse location');
      }
      if (input.from_location_id && Number(input.from_location_id) !== Number(req.user.location_id)) {
        throw new HttpError(403, 'Warehouse staff can only dispatch stock from their own warehouse');
      }
      input.from_location_id = req.user.location_id;
    } else if (!input.from_location_id) {
      input.from_location_id = req.user.location_id;
      if (!input.from_location_id) {
        const [wh] = await query("SELECT id FROM locations WHERE type = 'WAREHOUSE' AND is_active = 1 ORDER BY id LIMIT 1");
        if (!wh) throw new HttpError(400, 'Please select the From location');
        input.from_location_id = wh.id;
      }
    }
    const transfer = await withTransaction(async (conn) => {
      const id = await createTransfer(conn, req.user, input);
      return getTransfer(conn, id);
    });
    res.status(201).json(transfer);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const t = await getTransfer(null, Number(req.params.id), {
      maskOtherForStoreId: req.user.role === 'STORE' ? req.user.location_id : null,
    });
    if (!t) throw new HttpError(404, 'Transfer not found');
    if (req.user.role === 'STORE') {
      const own = req.user.location_id;
      if (t.from_location_id !== own && t.to_location_id !== own) throw new HttpError(404, 'Transfer not found');
    }
    res.json(t);
  }),
);

export default router;
