import 'dotenv/config';

const env = process.env;

function list(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const PLACEHOLDER_RE = /dev-only|local-dev|change-me|placeholder|insecure|secret-here|your-secret|example/i;

export function isPlaceholderSecret(secret) {
  const s = String(secret || '').trim();
  if (!s || s.length < 32) return true;
  return PLACEHOLDER_RE.test(s);
}

export const KNOWN_WEAK_PASSWORDS = new Set([
  'admin@123',
  'password@123',
  'bourani@123',
  'admin123',
  'password123',
  'password',
  '123456',
  '12345678',
  'qwerty123',
]);

const ttlDaysRaw = Number(env.INVOICE_LINK_TTL_DAYS || 7);
const invoiceLinkTtlDays = Number.isFinite(ttlDaysRaw) && ttlDaysRaw > 0 ? Math.min(ttlDaysRaw, 30) : 7;

const sessionHoursRaw = Number(env.SESSION_TTL_HOURS || 12);
const sessionTtlHours = Number.isFinite(sessionHoursRaw) && sessionHoursRaw > 0 ? Math.min(sessionHoursRaw, 168) : 12;

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 4000),
  // 'mysql' (default, production/Lightsail) or 'local' (embedded throwaway MySQL + JSON snapshots, dev only)
  dbMode: (env.DB_MODE || 'mysql').toLowerCase() === 'local' ? 'local' : 'mysql',
  // Set TRUST_PROXY=1 (behind single nginx proxy), false, or 'loopback'.
  trustProxy:
    env.TRUST_PROXY === 'false'
      ? false
      : env.TRUST_PROXY === 'true'
        ? true
        : env.TRUST_PROXY !== undefined && env.TRUST_PROXY !== ''
          ? /^\d+$/.test(env.TRUST_PROXY)
            ? Number(env.TRUST_PROXY)
            : env.TRUST_PROXY
          : 1,
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'bourani',
  },
  session: {
    cookieName: env.SESSION_COOKIE_NAME || 'bourani_session',
    ttlHours: sessionTtlHours,
    ttlMs: sessionTtlHours * 60 * 60 * 1000,
    secure: env.COOKIE_SECURE === 'true' || (env.NODE_ENV || 'development') === 'production',
    sameSite: env.COOKIE_SAMESITE || 'lax',
  },
  jwt: {
    secret: env.JWT_SECRET || '',
    expiresIn: env.JWT_EXPIRES_IN || '12h',
  },
  corsOrigins: list(env.CORS_ORIGIN || 'http://localhost:3000'),
  publicApiUrl: (env.PUBLIC_API_URL || `http://localhost:${env.PORT || 4000}/api`).replace(/\/+$/, ''),
  invoiceLinkSecret: env.INVOICE_LINK_SECRET || '',
  invoiceLinkTtlSeconds: Math.round(invoiceLinkTtlDays * 24 * 60 * 60),
  invoiceLinkTtlDays,
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    // Keep approved template configured so business-initiated PDF sends work outside the 24h window.
    templateName: env.WHATSAPP_TEMPLATE_NAME || 'bourani_invoice_pdf',
    templateLang: env.WHATSAPP_TEMPLATE_LANG || 'en',
  },
  seed: {
    adminEmail: env.SEED_ADMIN_EMAIL || 'admin@bourani.com',
    adminPassword: env.SEED_ADMIN_PASSWORD || '',
  },
};

export const whatsappEnabled = () =>
  Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId && config.whatsapp.templateName);

export function validateProductionConfig() {
  if (config.env !== 'production') {
    if (isPlaceholderSecret(config.invoiceLinkSecret)) {
      console.warn('[config] WARNING: INVOICE_LINK_SECRET is missing or a placeholder — public invoice links will refuse to serve (HTTP 503).');
    }
    return;
  }
  const problems = [];
  if (config.dbMode === 'local') problems.push('DB_MODE=local is forbidden in production');
  if (isPlaceholderSecret(config.jwt.secret)) problems.push('JWT_SECRET must be a random secret of at least 32 characters in production');
  if (isPlaceholderSecret(config.invoiceLinkSecret)) problems.push('INVOICE_LINK_SECRET must be a random secret of at least 32 characters in production');
  if (config.jwt.secret && config.invoiceLinkSecret && config.jwt.secret === config.invoiceLinkSecret) {
    problems.push('INVOICE_LINK_SECRET must differ from JWT_SECRET in production');
  }
  if (config.corsOrigins.includes('*')) problems.push('CORS_ORIGIN must not be "*" in production when using credentialed session cookies');
  if (problems.length) {
    throw new Error(`Invalid production configuration:\n - ${problems.join('\n - ')}`);
  }
}
