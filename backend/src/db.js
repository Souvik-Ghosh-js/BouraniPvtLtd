import mysql from 'mysql2/promise';
import { config } from './config.js';

let _pool = null;
let _initPromise = null;

function createPool() {
  const p = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    connectionLimit: 10,
    waitForConnections: true,
    timezone: '+05:30',
    decimalNumbers: true,
    // DATE columns (invoice_date, expires_at) come back as 'YYYY-MM-DD'; DATETIMEs as JS Dates (→ ISO UTC in JSON).
    dateStrings: ['DATE'],
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: false,
  });
  // Every new physical connection uses IST as its session time zone.
  p.pool.on('connection', (conn) => {
    conn.query("SET time_zone = '+05:30'");
  });
  return p;
}

/**
 * The pool is created lazily on first use, so that local mode (DB_MODE=local) can
 * override the connection parameters in `config.db` during initDb() beforehand.
 * mysql2 does not connect until the first query, so importing this module never needs a DB.
 */
export function getPool() {
  if (!_pool) _pool = createPool();
  return _pool;
}

/**
 * Prepare the database connection. In mysql mode (production / Lightsail) this is a no-op.
 * In local mode it starts the embedded MySQL, applies the schema and restores the JSON snapshot.
 */
export async function initDb() {
  if (config.dbMode !== 'local') return;
  if (!_initPromise) {
    _initPromise = (async () => {
      const { startLocalDb } = await import('./localdb/index.js');
      await startLocalDb();
    })();
  }
  await _initPromise;
}

export async function closeDb() {
  if (_pool) {
    const p = _pool;
    _pool = null;
    await p.end().catch(() => {});
  }
}

/** Run a parameterised query on the pool; returns rows. */
export async function query(sql, params = []) {
  const [rows] = await getPool().query(sql, params);
  return rows;
}

/** Run a query on a given connection (or the pool when conn is null). */
export async function q(conn, sql, params = []) {
  const [rows] = await (conn || getPool()).query(sql, params);
  return rows;
}

/** Execute fn(conn) inside a transaction. */
export async function withTransaction(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function pingDb() {
  try {
    await getPool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
