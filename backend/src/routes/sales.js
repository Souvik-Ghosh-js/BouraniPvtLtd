import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, paging, round2 } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole, scopedLocation } from '../middleware/auth.js';
import { dateRange } from '../utils/dates.js';
import { optStr, optId, idArray, codeArray, money, PAYMENT_MODES, id as idSchema } from '../utils/schemas.js';
import { createSale, getSale, returnSale, cancelSale, SALE_LIST_SELECT, mapSaleRow } from '../services/sales.js';
import { renderInvoicePdf } from '../services/invoicePdf.js';
import { sendInvoiceWhatsApp } from '../services/whatsapp.js';
import { buildShare, tenDigitPhone } from '../services/share.js';
import { getSettings } from '../services/settings.js';

const router = Router();

/** Build WHERE for sales list/summary from query params. */
function salesFilter(req) {
  const where = [];
  const params = [];
  const loc = scopedLocation(req, req.query.location_id);
  if (loc) {
    where.push('s.location_id = ?');
    params.push(loc);
  }
  where.push(...dateRange('s.created_at', req.query.from, req.query.to, params));
  if (req.query.mode && PAYMENT_MODES.includes(String(req.query.mode))) {
    where.push('EXISTS (SELECT 1 FROM sale_payments spm WHERE spm.sale_id = s.id AND spm.mode = ?)');
    params.push(String(req.query.mode));
  }
  if (req.query.status && ['COMPLETED', 'CANCELLED'].includes(String(req.query.status))) {
    where.push('s.status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.q) {
    where.push('(s.invoice_no LIKE ? OR s.customer_name LIKE ? OR s.customer_phone LIKE ?)');
    const like = `%${String(req.query.q).trim()}%`;
    params.push(like, like, like);
  }
  return { where, params };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const { where, params } = salesFilter(req);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(`SELECT COUNT(*) AS n FROM sales s ${w}`, params);
    const rows = await query(`${SALE_LIST_SELECT} ${w} ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]);
    // Summary over the filtered set (cancelled bills excluded from money totals)
    const cw = `WHERE ${[...where, "s.status = 'COMPLETED'"].join(' AND ')}`;
    const [sum] = await query(`SELECT COUNT(*) AS count, COALESCE(SUM(s.net_amount), 0) AS net FROM sales s ${cw}`, params);
    const modes = await query(
      `SELECT sp.mode, COALESCE(SUM(sp.amount), 0) AS amount FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id ${cw} GROUP BY sp.mode`,
      params,
    );
    const by_mode = { CASH: 0, UPI: 0, CARD: 0, CREDIT_NOTE: 0 };
    for (const m of modes) by_mode[m.mode] = round2(m.amount);
    res.json({
      data: rows.map(mapSaleRow),
      total: Number(cnt.n),
      page,
      pageSize,
      summary: { count: Number(sum.count), net_amount: round2(sum.net), by_mode },
    });
  }),
);

const paymentSchema = z.object({
  mode: z.enum(PAYMENT_MODES),
  amount: money,
  reference: optStr(80),
  credit_note_code: optStr(30),
});

const createSchema = z
  .object({
    location_id: optId,
    item_ids: idArray,
    codes: codeArray,
    customer_name: optStr(120),
    customer_phone: optStr(20),
    discount_amount: money.optional().default(0),
    payments: z.array(paymentSchema).min(1, 'Add at least one payment').max(10),
    notes: optStr(255),
  })
  .refine((b) => b.item_ids.length + b.codes.length > 0, { message: 'Scan or add at least one item', path: ['codes'] });

router.post(
  '/',
  requireRole('ADMIN', 'STORE'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const input = { ...req.body };
    if (req.user.role === 'STORE') {
      if (input.location_id && Number(input.location_id) !== Number(req.user.location_id)) {
        throw new HttpError(403, 'Store staff can only bill at their own location');
      }
      input.location_id = req.user.location_id;
    }
    if (!input.location_id) throw new HttpError(400, 'Please select the billing location');
    const settings = await getSettings();
    const sale = await withTransaction(async (conn) => {
      const id = await createSale(conn, req.user, input);
      return getSale(conn, id, { settings });
    });

    // Automatically send PDF invoice to customer's WhatsApp after successful billing when a valid mobile is present.
    if (tenDigitPhone(sale.customer_phone)) {
      const waResult = await sendInvoiceWhatsApp({
        phone: sale.customer_phone,
        sale,
        publicUrl: sale.share?.public_url,
        whatsappLink: sale.share?.whatsapp_link,
        companyName: settings.company_name,
      });
      if (waResult.sent) {
        await query('UPDATE sales SET whatsapp_sent_at = NOW() WHERE id = ?', [sale.id]);
        sale.whatsapp_sent_at = new Date().toISOString();
      }
      sale.whatsapp = waResult;
    } else {
      sale.whatsapp = {
        sent: false,
        mode: 'skipped',
        reason: 'No valid 10-digit customer mobile number',
      };
    }

    res.status(201).json(sale);
  }),
);

async function loadSaleForUser(req) {
  const sale = await getSale(null, Number(req.params.id));
  if (!sale) throw new HttpError(404, 'Sale not found');
  if (req.user.role === 'STORE' && sale.location_id !== req.user.location_id) throw new HttpError(404, 'Sale not found');
  return sale;
}

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await loadSaleForUser(req));
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const sale = await loadSaleForUser(req);
    const pdf = await renderInvoicePdf(sale);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${sale.invoice_no.replace(/[\\/]/g, '-')}.pdf"`);
    res.send(pdf);
  }),
);

const waSchema = z.object({ phone: optStr(20) });

router.post(
  '/:id/whatsapp',
  validate(waSchema),
  asyncHandler(async (req, res) => {
    const sale = await loadSaleForUser(req);
    const phone = req.body.phone || sale.customer_phone;
    const settings = await getSettings();
    const share = buildShare(sale, settings.company_name, phone);
    const result = await sendInvoiceWhatsApp({
      phone,
      sale,
      publicUrl: share.public_url,
      whatsappLink: share.whatsapp_link,
      companyName: settings.company_name,
    });
    if (result.sent) await query('UPDATE sales SET whatsapp_sent_at = NOW() WHERE id = ?', [sale.id]);
    res.json(result);
  }),
);

const cancelSchema = z.object({ reason: z.string().trim().min(1, 'Reason is required').max(200) });

router.post(
  '/:id/cancel',
  requireRole('ADMIN'),
  validate(cancelSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const sale = await withTransaction(async (conn) => {
      await cancelSale(conn, req.user, id, req.body);
      return getSale(conn, id);
    });
    res.json(sale);
  }),
);

const returnSchema = z.object({
  sale_item_ids: z.array(idSchema).min(1, 'Select at least one item to return').max(500),
  reason: optStr(255),
});

router.post(
  '/:id/returns',
  requireRole('ADMIN', 'STORE'),
  validate(returnSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const result = await withTransaction((conn) => returnSale(conn, req.user, id, req.body));
    res.status(201).json(result);
  }),
);

export default router;
