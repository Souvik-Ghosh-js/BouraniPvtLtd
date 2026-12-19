import { Router } from 'express';
import { asyncHandler, HttpError } from '../utils/http.js';
import { verifyInvoiceToken } from '../services/share.js';
import { getSale } from '../services/sales.js';
import { renderInvoicePdf } from '../services/invoicePdf.js';

const router = Router();

// GET /public/invoices/:token.pdf — no auth; token is an HMAC-signed sale id.
router.get(
  '/invoices/:file',
  asyncHandler(async (req, res) => {
    const token = String(req.params.file || '').replace(/\.pdf$/i, '');
    const saleId = verifyInvoiceToken(token);
    if (!saleId) throw new HttpError(404, 'Invoice not found');
    const sale = await getSale(null, saleId);
    if (!sale) throw new HttpError(404, 'Invoice not found');
    const pdf = await renderInvoicePdf(sale);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${sale.invoice_no.replace(/[\\/]/g, '-')}.pdf"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(pdf);
  }),
);

export default router;
