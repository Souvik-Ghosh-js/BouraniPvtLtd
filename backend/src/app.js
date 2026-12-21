import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import { config } from './config.js';
import { pingDb } from './db.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { snapshotOnWrite } from './localdb/middleware.js';

import authRoutes from './routes/auth.js';
import metaRoutes from './routes/meta.js';
import settingsRoutes from './routes/settings.js';
import slabRoutes from './routes/slabs.js';
import locationRoutes from './routes/locations.js';
import userRoutes from './routes/users.js';
import vendorRoutes from './routes/vendors.js';
import purchaseRoutes from './routes/purchases.js';
import itemRoutes from './routes/items.js';
import stockRoutes from './routes/stock.js';
import transferRoutes from './routes/transfers.js';
import saleRoutes from './routes/sales.js';
import creditNoteRoutes from './routes/creditNotes.js';
import vendorReturnRoutes from './routes/vendorReturns.js';
import ledgerRoutes from './routes/ledger.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import alertRoutes from './routes/alerts.js';
import publicRoutes from './routes/public.js';

export const app = express();

app.set('trust proxy', config.trustProxy); // configurable; defaults to 1 (behind nginx on Lightsail)
app.disable('x-powered-by');

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowAll = config.env !== 'production' && config.corsOrigins.includes('*');
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowAll || config.corsOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  }),
);
app.use(compression());
app.use(express.json({ limit: '2mb' }));
if (config.env !== 'test') app.use(morgan(config.env === 'production' ? 'combined' : 'dev'));

// LOCAL DEV MODE ONLY: snapshot the embedded DB to JSON after successful writes.
if (config.dbMode === 'local') app.use(snapshotOnWrite);

const api = express.Router();

api.get('/health', async (_req, res) => {
  res.json({ ok: true, db: await pingDb(), mode: config.dbMode });
});

api.use('/auth', authRoutes);
api.use('/public', publicRoutes);

api.use(requireAuth);
api.use('/meta', metaRoutes);
api.use('/settings', settingsRoutes);
api.use('/slabs', slabRoutes);
api.use('/locations', locationRoutes);
api.use('/users', userRoutes);
api.use('/vendors', vendorRoutes);
api.use('/purchases', purchaseRoutes);
api.use('/items', itemRoutes);
api.use('/stock', stockRoutes);
api.use('/transfers', transferRoutes);
api.use('/sales', saleRoutes);
api.use('/credit-notes', creditNoteRoutes);
api.use('/vendor-returns', vendorReturnRoutes);
api.use('/ledger', ledgerRoutes);
api.use('/dashboard', dashboardRoutes);
api.use('/reports', reportRoutes);
api.use('/alerts', alertRoutes);

app.use('/api', api);
app.get('/', (_req, res) => res.json({ name: 'Bourani ERP API', health: '/api/health' }));

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
