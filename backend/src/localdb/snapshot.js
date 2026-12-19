// LOCAL DEV MODE ONLY — JSON snapshot persistence for the embedded MySQL.
// One <table>.json per table in backend/local-data/. Never used when DB_MODE=mysql.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '..', '..', 'local-data');

/** A raw connection that round-trips values exactly (DATETIME/DATE as strings, DECIMAL/BIGINT as strings). */
function rawConnection() {
  return mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    dateStrings: true,
    decimalNumbers: false,
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'utf8mb4',
  });
}

export function snapshotExists() {
  try {
    return fsSync.readdirSync(DATA_DIR).some((f) => f.endsWith('.json'));
  } catch {
    return false;
  }
}

async function listTables(conn) {
  const [rows] = await conn.query(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
  );
  return rows.map((r) => r.t);
}

async function writeAtomic(file, content) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, file);
}

/** Dump every table to local-data/<table>.json. */
export async function saveSnapshot() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const conn = await rawConnection();
  try {
    await conn.query("SET time_zone = '+05:30'");
    const tables = await listTables(conn);
    // Read all tables from one consistent point in time, then write files.
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const dump = [];
    for (const t of tables) {
      const [rows] = await conn.query(`SELECT * FROM \`${t}\``);
      dump.push([t, rows]);
    }
    await conn.query('COMMIT');
    for (const [t, rows] of dump) {
      await writeAtomic(path.join(DATA_DIR, `${t}.json`), JSON.stringify(rows));
    }
    return tables.length;
  } finally {
    await conn.end();
  }
}

/** Load local-data/*.json into the (freshly created, empty-schema) embedded database. */
export async function restoreSnapshot() {
  const conn = await rawConnection();
  let restored = 0;
  try {
    await conn.query("SET time_zone = '+05:30'");
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    const tables = new Set(await listTables(conn));
    const files = (await fs.readdir(DATA_DIR)).filter((f) => f.endsWith('.json'));
    for (const f of files) {
      const table = f.slice(0, -5);
      if (!tables.has(table)) continue;
      const rows = JSON.parse(await fs.readFile(path.join(DATA_DIR, f), 'utf8'));
      await conn.query(`DELETE FROM \`${table}\``);
      if (!Array.isArray(rows) || !rows.length) continue;
      const cols = Object.keys(rows[0]);
      const colSql = cols.map((c) => `\`${c}\``).join(', ');
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map((r) => cols.map((c) => r[c]));
        await conn.query(`INSERT INTO \`${table}\` (${colSql}) VALUES ?`, [chunk]);
      }
      restored += rows.length;
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await conn.end();
  }
  return restored;
}

// ---------------------------------------------------------------- dirty tracking / scheduling
let dirty = false;
let debounceTimer = null;
let saving = null;

export async function flushSnapshot({ force = false } = {}) {
  if (!dirty && !force) return;
  if (saving) await saving.catch(() => {});
  dirty = false;
  saving = saveSnapshot()
    .catch((err) => {
      dirty = true;
      console.error('[localdb] snapshot save failed:', err.message);
    })
    .finally(() => {
      saving = null;
    });
  await saving;
}

/** Mark data as changed and save ~2s later (debounced). */
export function markDirty() {
  dirty = true;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    flushSnapshot();
  }, 2000);
  debounceTimer.unref?.();
}

export function startPeriodicSave() {
  const t = setInterval(() => flushSnapshot(), 60000);
  t.unref?.();
  return t;
}
