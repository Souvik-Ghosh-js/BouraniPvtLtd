import crypto from 'node:crypto';
import { config, isPlaceholderSecret } from '../config.js';

const sign = (payloadB64) =>
  crypto.createHmac('sha256', config.invoiceLinkSecret).update(payloadB64).digest('base64url');

/**
 * Expiring signed invoice token: base64url(`${saleId}.${expUnix}`) + '.' + HMAC-SHA256(secret, payload)
 * Full 256-bit base64url signature (43 chars).
 */
export function makeInvoiceToken(saleId, ttlSeconds = config.invoiceLinkTtlSeconds) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, Math.floor(ttlSeconds));
  const payload = Buffer.from(`${saleId}.${exp}`, 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/**
 * Verify an expiring invoice token.
 * Returns { valid: true, saleId, exp } or { valid: false, reason: 'unconfigured'|'invalid'|'expired' }.
 */
export function verifyInvoiceTokenDetailed(token) {
  if (isPlaceholderSecret(config.invoiceLinkSecret)) {
    return { valid: false, reason: 'unconfigured' };
  }
  if (typeof token !== 'string') return { valid: false, reason: 'invalid' };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'invalid' };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false, reason: 'invalid' };

  const expected = Buffer.from(sign(payloadB64));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    return { valid: false, reason: 'invalid' };
  }

  let decoded;
  try {
    decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
  } catch {
    return { valid: false, reason: 'invalid' };
  }
  const m = /^(\d+)\.(\d+)$/.exec(decoded);
  if (!m) return { valid: false, reason: 'invalid' };
  const saleId = Number(m[1]);
  const exp = Number(m[2]);
  if (!Number.isSafeInteger(saleId) || saleId <= 0 || !Number.isSafeInteger(exp)) {
    return { valid: false, reason: 'invalid' };
  }
  if (exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'expired' };
  }
  return { valid: true, saleId, exp };
}

/** Returns the sale id for a valid, non-expired token, else null. */
export function verifyInvoiceToken(token) {
  const res = verifyInvoiceTokenDetailed(token);
  return res.valid ? res.saleId : null;
}

export const publicInvoiceUrl = (saleId) => {
  if (isPlaceholderSecret(config.invoiceLinkSecret)) return null;
  return `${config.publicApiUrl}/public/invoices/${makeInvoiceToken(saleId)}.pdf`;
};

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
  const linkLine = url
    ? `Download your invoice (valid for ${config.invoiceLinkTtlDays} days): ${url}`
    : 'Please ask the store for a PDF copy of your invoice.';
  return (
    `${name}hank you for shopping at ${companyName}${sale.location_name ? ` (${sale.location_name})` : ''}!\n` +
    `Invoice: ${sale.invoice_no}\nItems: ${sale.total_qty}\nAmount: Rs. ${amount}\n` +
    linkLine
  );
}

export function buildShare(sale, companyName, phoneOverride) {
  const public_url = publicInvoiceUrl(sale.id);
  const expires_at = public_url
    ? new Date(Date.now() + config.invoiceLinkTtlSeconds * 1000).toISOString()
    : null;
  return {
    public_url,
    expires_at,
    whatsapp_link: whatsappLink(phoneOverride || sale.customer_phone, invoiceMessage(sale, companyName, public_url)),
  };
}
