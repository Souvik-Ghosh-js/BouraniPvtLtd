import crypto from 'node:crypto';
import { config } from '../config.js';

const sign = (saleId) =>
  crypto.createHmac('sha256', config.invoiceLinkSecret).update(String(saleId)).digest('base64url').slice(0, 16);

/** token = base64url(saleId) + '.' + HMAC-SHA256(secret, saleId)[0..16] */
export function makeInvoiceToken(saleId) {
  return `${Buffer.from(String(saleId)).toString('base64url')}.${sign(saleId)}`;
}

/** Returns the sale id for a valid token, else null. */
export function verifyInvoiceToken(token) {
  if (typeof token !== 'string') return null;
  const [idPart, sig] = token.split('.');
  if (!idPart || !sig) return null;
  let id;
  try {
    id = Buffer.from(idPart, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!/^\d+$/.test(id)) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  if (expected.length !== given.length) return null;
  if (!crypto.timingSafeEqual(expected, given)) return null;
  return Number(id);
}

export const publicInvoiceUrl = (saleId) => `${config.publicApiUrl}/public/invoices/${makeInvoiceToken(saleId)}.pdf`;

/** Normalise an Indian phone number to its 10-digit form (null if not plausible). */
export function tenDigitPhone(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 ? d : null;
}

export function whatsappLink(phone, text) {
  const p = tenDigitPhone(phone);
  const base = p ? `https://wa.me/91${p}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function invoiceMessage(sale, companyName, url) {
  const amount = Number(sale.net_amount).toFixed(2);
  const name = sale.customer_name ? `Dear ${sale.customer_name}, t` : 'T';
  return (
    `${name}hank you for shopping at ${companyName}${sale.location_name ? ` (${sale.location_name})` : ''}!\n` +
    `Invoice: ${sale.invoice_no}\nItems: ${sale.total_qty}\nAmount: Rs. ${amount}\n` +
    `Download your invoice: ${url}`
  );
}

export function buildShare(sale, companyName, phoneOverride) {
  const public_url = publicInvoiceUrl(sale.id);
  return {
    public_url,
    whatsapp_link: whatsappLink(phoneOverride || sale.customer_phone, invoiceMessage(sale, companyName, public_url)),
  };
}
