import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, HttpError, paging } from '../utils/http.js';
import { scopedLocation } from '../middleware/auth.js';
import { CN_SELECT, mapCreditNote } from '../services/sales.js';
import { istDate } from '../utils/dates.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const where = [];
    const params = [];
    // Credit notes are redeemable network-wide, but STORE lists are scoped to their own issued notes.
    const loc = scopedLocation(req, req.query.location_id);
    if (loc) {
      where.push('cn.location_id = ?');
      params.push(loc);
    }
    const status = String(req.query.status || '');
    const today = istDate();
    if (status === 'EXPIRED') {
      where.push("(cn.status = 'EXPIRED' OR (cn.status = 'ACTIVE' AND cn.expires_at < ?))");
      params.push(today);
    } else if (status === 'ACTIVE') {
      where.push("cn.status = 'ACTIVE' AND (cn.expires_at IS NULL OR cn.expires_at >= ?)");
      params.push(today);
    } else if (['REDEEMED', 'CANCELLED'].includes(status)) {
      where.push('cn.status = ?');
      params.push(status);
    }
    if (req.query.q) {
      where.push('(cn.code LIKE ? OR cn.customer_name LIKE ? OR cn.customer_phone LIKE ?)');
      const like = `%${String(req.query.q).trim()}%`;
      params.push(like, like, like);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM credit_notes cn ${w}`, params);
    const rows = await query(`${CN_SELECT} ${w} ORDER BY cn.created_at DESC, cn.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    res.json({ data: rows.map(mapCreditNote), total: Number(cnt.n), page, pageSize });
  }),
);

router.get(
  '/:code',
  asyncHandler(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const [row] = await query(`${CN_SELECT} WHERE cn.code = ?`, [code]);
    if (!row) throw new HttpError(404, `Credit note ${code} not found`);
    res.json(mapCreditNote(row));
  }),
);

export default router;
