import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, HttpError, paging } from '../utils/http.js';
import { scopedLocation } from '../middleware/auth.js';
import { dbRateLimit } from '../middleware/rateLimit.js';
import { CN_SELECT, mapCreditNote } from '../services/sales.js';
import { getSettings } from '../services/settings.js';
import { istDate } from '../utils/dates.js';

const router = Router();

// Throttle credit-note code lookups (shared persistent DB rate limiter).
const cnLookupLimiter = dbRateLimit({
  message: 'Too many credit note lookups. Please wait a few minutes and try again.',
  buckets: (req) => [
    { prefix: 'cnlookup:user', raw: String(req.user?.id || req.ip), windowMs: 5 * 60 * 1000, limit: 20 },
    { prefix: 'cnlookup:ip', raw: req.ip, windowMs: 5 * 60 * 1000, limit: 40 },
  ],
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const isStore = req.user.role === 'STORE';
    const where = [];
    const params = [];
    const loc = scopedLocation(req, req.query.location_id);
    if (loc) {
      if (isStore) {
        // Store staff see notes issued at OR honoured at their store.
        where.push('(cn.location_id = ? OR cn.redeemed_location_id = ?)');
        params.push(loc, loc);
      } else {
        where.push('cn.location_id = ?');
        params.push(loc);
      }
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
      const like = `%${String(req.query.q).trim()}%`;
      if (isStore) {
        where.push('(cn.code LIKE ? OR (cn.location_id = ? AND (cn.customer_name LIKE ? OR cn.customer_phone LIKE ?)))');
        params.push(like, req.user.location_id, like, like);
      } else {
        where.push('(cn.code LIKE ? OR cn.customer_name LIKE ? OR cn.customer_phone LIKE ?)');
        params.push(like, like, like);
      }
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM credit_notes cn ${w}`, params);
    const rows = await query(`${CN_SELECT} ${w} ORDER BY cn.created_at DESC, cn.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    const data = rows.map((r) => {
      const mapped = mapCreditNote(r);
      if (isStore && mapped.location_id !== req.user.location_id) {
        // Mask issuing store customer PII when honoured cross-store.
        return { ...mapped, customer_name: null, customer_phone: null, sale_invoice_no: null };
      }
      return mapped;
    });
    res.json({ data, total: Number(cnt.n), page, pageSize });
  }),
);

router.get(
  '/:code',
  cnLookupLimiter,
  asyncHandler(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const [row] = await query(`${CN_SELECT} WHERE cn.code = ?`, [code]);
    if (!row) throw new HttpError(404, `Credit note ${code} not found`);

    const st = await getSettings();
    const crossStoreAllowed = String(st.credit_note_cross_store_allowed) !== '0';
    const mapped = mapCreditNote(row);

    // Billing-counter privacy: STORE users receive ONLY status, balance, expiry, and policy flags —
    // never customer phone/name, original amount, or another branch's identity/invoice.
    if (req.user.role === 'STORE') {
      return res.json({
        code: mapped.code,
        status: mapped.status,
        balance: mapped.balance,
        expires_at: mapped.expires_at,
        same_store: Number(mapped.location_id) === Number(req.user.location_id),
        cross_store_allowed: crossStoreAllowed,
        customer_verification_required: Boolean(mapped.customer_phone),
      });
    }

    const redemptions = await query(
      `SELECT r.id, r.sale_id, s.invoice_no, r.issued_location_id, il.name AS issued_location_name,
              r.redeemed_location_id, rl.name AS redeemed_location_name,
              r.amount, r.status, r.created_at, r.reversed_at
         FROM credit_note_redemptions r
         JOIN sales s ON s.id = r.sale_id
         JOIN locations il ON il.id = r.issued_location_id
         JOIN locations rl ON rl.id = r.redeemed_location_id
        WHERE r.credit_note_id = ?
        ORDER BY r.created_at DESC`,
      [row.id],
    );

    res.json({
      ...mapped,
      cross_store_allowed: crossStoreAllowed,
      customer_verification_required: Boolean(mapped.customer_phone),
      redemptions: redemptions.map((x) => ({
        ...x,
        amount: Number(x.amount),
      })),
    });
  }),
);

export default router;
