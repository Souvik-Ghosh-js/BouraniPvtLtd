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
  } finally {
    await conn.end();
  }
}
