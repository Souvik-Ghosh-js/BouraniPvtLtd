import { Router } from 'express';
import { asyncHandler, HttpError } from '../utils/http.js';
import { verifyInvoiceTokenDetailed } from '../services/share.js';
import { getSale } from '../services/sales.js';
import { renderInvoicePdf } from '../services/invoicePdf.js';
import { dbRateLimit } from '../middleware/rateLimit.js';

const router = Router();

const publicInvoiceLimiter = dbRateLimit({
  message: 'Too many invoice requests. Please try again shortly.',
  buckets: (req) => [{ prefix: 'pubinv:ip', raw: req.ip, windowMs: 5 * 60 * 1000, limit: 60 }],
});

// GET /public/invoices/:token.pdf — no auth; expiring HMAC-signed token.
router.get(
  '/invoices/:file',
  publicInvoiceLimiter,
  asyncHandler(async (req, res) => {
    const token = String(req.params.file || '').replace(/\.pdf$/i, '');
    const check = verifyInvoiceTokenDetailed(token);
    if (!check.valid) {
      if (check.reason === 'unconfigured') {
        throw new HttpError(503, 'Public invoice links are disabled until INVOICE_LINK_SECRET is configured securely.');
      }
      if (check.reason === 'expired') {
        throw new HttpError(410, 'This invoice link has expired. Please request a fresh copy from the store.');
      }
      throw new HttpError(404, 'Invoice not found');
    }
    const sale = await getSale(null, check.saleId);
    if (!sale) throw new HttpError(404, 'Invoice not found');
    const pdf = await renderInvoicePdf(sale);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${sale.invoice_no.replace(/[\\/]/g, '-')}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.send(pdf);
  }),
);

export default router;
