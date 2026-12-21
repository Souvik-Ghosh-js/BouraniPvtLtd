import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA_PATH = path.resolve(__dirname, '..', 'schema.sql');

/**
 * Create the database if needed and run schema.sql (idempotent: CREATE TABLE IF NOT EXISTS).
 * opts: { host, port, user, password, database }
 */
export async function applySchema(opts) {
  const sql = await fs.readFile(SCHEMA_PATH, 'utf8');
  const conn = await mysql.createConnection({
    host: opts.host,
    port: opts.port,
    user: opts.user,
    password: opts.password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });
  try {
    const dbName = String(opts.database).replace(/`/g, '');
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${dbName}\``);
    await conn.query("SET time_zone = '+05:30'");
    await conn.query(sql);
    await ensureMigrations(conn);
  } finally {
    await conn.end();
  }
}

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

/** Idempotent column & enum upgrades for existing databases. */
async function ensureMigrations(conn) {
  // 1. items.status ENUM += WHOLESALE_DISPATCHED
  const [stRows] = await conn.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'items' AND COLUMN_NAME = 'status' LIMIT 1`,
  );
  if (stRows.length && !String(stRows[0].t).includes('WHOLESALE_DISPATCHED')) {
    await conn.query(
      "ALTER TABLE items MODIFY COLUMN status ENUM('IN_STOCK','SOLD','RETURNED_TO_VENDOR','DAMAGED','WHOLESALE_DISPATCHED') NOT NULL DEFAULT 'IN_STOCK'",
    );
  }

  // 2. vendor_returns exchange tracking columns
  if (!(await columnExists(conn, 'vendor_returns', 'exchange_status'))) {
    await conn.query(
      "ALTER TABLE vendor_returns ADD COLUMN exchange_status ENUM('NOT_APPLICABLE','PENDING','RECEIVED') NOT NULL DEFAULT 'NOT_APPLICABLE' AFTER type",
    );
    await conn.query("UPDATE vendor_returns SET exchange_status = 'PENDING' WHERE type = 'EXCHANGE'");
  }
  if (!(await columnExists(conn, 'vendor_returns', 'replacement_purchase_id'))) {
    await conn.query('ALTER TABLE vendor_returns ADD COLUMN replacement_purchase_id INT NULL AFTER exchange_status');
  }
  if (!(await columnExists(conn, 'vendor_returns', 'received_at'))) {
    await conn.query('ALTER TABLE vendor_returns ADD COLUMN received_at DATETIME NULL AFTER replacement_purchase_id');
  }
  if (!(await columnExists(conn, 'vendor_returns', 'received_by'))) {
    await conn.query('ALTER TABLE vendor_returns ADD COLUMN received_by INT NULL AFTER received_at');
  }

  // 3. credit_notes redemption tracking columns
  if (!(await columnExists(conn, 'credit_notes', 'redeemed_location_id'))) {
    await conn.query('ALTER TABLE credit_notes ADD COLUMN redeemed_location_id INT NULL AFTER expires_at');
  }
  if (!(await columnExists(conn, 'credit_notes', 'redeemed_at'))) {
    await conn.query('ALTER TABLE credit_notes ADD COLUMN redeemed_at DATETIME NULL AFTER redeemed_location_id');
  }
}
