import { q } from '../db.js';
import { config, whatsappEnabled } from '../config.js';

export const SETTING_DEFAULTS = {
  company_name: 'Bourani Pvt. Ltd.',
  company_address: '',
  company_phone: '',
  company_gstin: '',
  invoice_footer: 'Thank you for shopping with Bourani! Exchange within 7 days with invoice.',
  dead_stock_days: 90,
  exchange_alert_days: 15,
  credit_note_validity_days: 180,
  // Explicit policy: '1' = redeemable across all stores (with redeeming store tracked), '0' = issuing store only.
  credit_note_cross_store_allowed: '1',
};

export const NUMERIC_SETTINGS = new Set(['dead_stock_days', 'exchange_alert_days', 'credit_note_validity_days']);

function coerce(key, value) {
  if (NUMERIC_SETTINGS.has(key)) {
    const n = Number(value);
    return Number.isFinite(n) ? n : SETTING_DEFAULTS[key];
  }
  return value ?? '';
}

/** All settings (defaults merged with stored values). */
export async function getSettings(conn = null) {
  const rows = await q(conn, 'SELECT `key`, `value` FROM settings');
  const out = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = coerce(r.key, r.value);
  for (const k of NUMERIC_SETTINGS) out[k] = coerce(k, out[k]);
  return out;
}

export async function getSettingsWithFlags(conn = null) {
  const s = await getSettings(conn);
  return {
    ...s,
    whatsapp_enabled: whatsappEnabled(),
    whatsapp_template_name: config.whatsapp.templateName || null,
    credit_note_cross_store_allowed: String(s.credit_note_cross_store_allowed) !== '0',
  };
}

export async function updateSettings(patch, conn = null) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in SETTING_DEFAULTS)) continue;
    await q(
      conn,
      'INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
      [k, v === null || v === undefined ? '' : String(v)],
    );
  }
  return getSettingsWithFlags(conn);
}

/** Subset printed on invoices / returned with sales. */
export function companySubset(s) {
  return {
    company_name: s.company_name,
    company_address: s.company_address,
    company_phone: s.company_phone,
    company_gstin: s.company_gstin,
    invoice_footer: s.invoice_footer,
  };
}

/** The subset returned by GET /meta. */
export function metaSubset(s) {
  return {
    company_name: s.company_name,
    company_address: s.company_address,
    company_phone: s.company_phone,
    company_gstin: s.company_gstin,
    invoice_footer: s.invoice_footer,
    dead_stock_days: s.dead_stock_days,
    exchange_alert_days: s.exchange_alert_days,
    credit_note_validity_days: s.credit_note_validity_days,
    credit_note_cross_store_allowed: String(s.credit_note_cross_store_allowed) !== '0',
  };
}
