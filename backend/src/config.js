import 'dotenv/config';

const env = process.env;

function list(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 4000),
  // 'mysql' (default, production/Lightsail) or 'local' (embedded throwaway MySQL + JSON snapshots, dev only)
  dbMode: (env.DB_MODE || 'mysql').toLowerCase() === 'local' ? 'local' : 'mysql',
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'bourani',
  },
  jwt: {
    secret: env.JWT_SECRET || 'dev-only-insecure-secret',
    expiresIn: env.JWT_EXPIRES_IN || '12h',
  },
  corsOrigins: list(env.CORS_ORIGIN || 'http://localhost:3000'),
  publicApiUrl: (env.PUBLIC_API_URL || `http://localhost:${env.PORT || 4000}/api`).replace(/\/+$/, ''),
  invoiceLinkSecret: env.INVOICE_LINK_SECRET || env.JWT_SECRET || 'dev-only-invoice-secret',
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    templateName: env.WHATSAPP_TEMPLATE_NAME || '',
    templateLang: env.WHATSAPP_TEMPLATE_LANG || 'en',
  },
  seed: {
    adminEmail: env.SEED_ADMIN_EMAIL || 'admin@bourani.com',
    adminPassword: env.SEED_ADMIN_PASSWORD || 'Admin@123',
  },
};

export const whatsappEnabled = () => Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId);

if (config.env === 'production' && !env.JWT_SECRET) {
  // eslint-disable-next-line no-console
  console.warn('[config] WARNING: JWT_SECRET is not set — using an insecure default.');
}
