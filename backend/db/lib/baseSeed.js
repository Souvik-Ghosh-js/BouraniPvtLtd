import bcrypt from 'bcryptjs';
import { query } from '../../src/db.js';
import { config } from '../../src/config.js';
import { SETTING_DEFAULTS } from '../../src/services/settings.js';
import { checkPasswordStrength } from '../../src/utils/passwords.js';

export const SLAB_SEED = {
  S: { name: 'Saree', prices: [650, 850, 1250, 1550, 1950, 2550, 3250, 4050, 5050], highlight: [650] },
  C: { name: 'Churidar', prices: [650, 750, 1150, 1550, 1950, 2250], highlight: [650] },
};

export function isPublishedSlab(categoryCode, price) {
  const def = SLAB_SEED[String(categoryCode || '').toUpperCase()];
  if (!def) return false;
  return def.prices.includes(Number(price));
}

export function isHighlightSlab(categoryCode, price) {
  const def = SLAB_SEED[String(categoryCode || '').toUpperCase()];
  if (!def) return false;
  return def.highlight.includes(Number(price));
}

/** Idempotent base seed: settings, categories, slabs, central warehouse, admin user. */
export async function runBaseSeed({ log = console.log } = {}) {
  for (const [k, v] of Object.entries(SETTING_DEFAULTS)) {
    await query('INSERT IGNORE INTO settings (`key`, `value`) VALUES (?, ?)', [k, String(v)]);
  }

  for (const [code, def] of Object.entries(SLAB_SEED)) {
    await query('INSERT IGNORE INTO categories (code, name) VALUES (?, ?)', [code, def.name]);
    const [cat] = await query('SELECT id FROM categories WHERE code = ?', [code]);
    for (const price of def.prices) {
      const isSignature = def.highlight.includes(price);
      await query('INSERT IGNORE INTO price_slabs (category_id, price, is_highlight, sort_order) VALUES (?, ?, ?, ?)', [
        cat.id,
        price,
        isSignature ? 1 : 0,
        price,
      ]);
      // Keep published slabs active; only force highlight on for the ₹650 signature slabs.
      if (isSignature) {
        await query('UPDATE price_slabs SET is_active = 1, is_highlight = 1 WHERE category_id = ? AND price = ?', [
          cat.id,
          price,
        ]);
      } else {
        await query('UPDATE price_slabs SET is_active = 1 WHERE category_id = ? AND price = ?', [cat.id, price]);
      }
    }
  }

  await query(
    `INSERT IGNORE INTO locations (code, name, type, address, city) VALUES ('WH01', 'Central Warehouse', 'WAREHOUSE', 'Head Office Godown', 'Kolkata')`,
  );

  const email = config.seed.adminEmail.toLowerCase();
  const existing = await query('SELECT id FROM users WHERE email = ?', [email]);
  if (!existing.length) {
    const pw = config.seed.adminPassword;
    if (!pw) {
      throw new Error(
        'SEED_ADMIN_PASSWORD must be set in .env before creating the initial admin user (do not use default passwords).',
      );
    }
    const weakReason = checkPasswordStrength(pw);
    if (weakReason) {
      throw new Error(`SEED_ADMIN_PASSWORD is too weak: ${weakReason}`);
    }
    const hash = await bcrypt.hash(pw, 12);
    await query("INSERT INTO users (name, email, password_hash, role) VALUES ('Administrator', ?, ?, 'ADMIN')", [email, hash]);
    log(`[seed] created admin user ${email}`);
  } else {
    log(`[seed] admin user ${email} already exists`);
  }
  log('[seed] base data ready (settings, categories, slabs, WH01)');
}
