// npm run seed:demo — rich demo data (franchises, stores, vendors, users, purchases, transfers,
// ~60 days of sales, customer returns with credit notes, a vendor exchange).
// Uses the SAME service functions as the API so items / ledger stay consistent.
// Refuses to run if demo locations already exist.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { initDb, closeDb, query, withTransaction } from '../src/db.js';
import { istDate } from '../src/utils/dates.js';
import { checkPasswordStrength } from '../src/utils/passwords.js';
import { runBaseSeed } from './lib/baseSeed.js';
import { createPurchase } from '../src/services/purchases.js';
import { createTransfer } from '../src/services/transfers.js';
import { createSale, returnSale, cancelSale } from '../src/services/sales.js';
import { createVendorReturn } from '../src/services/vendorReturns.js';
import { nextVendorCode } from '../src/services/numbering.js';

// ---------------------------------------------------------------- deterministic RNG
let seed = 20261219;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- time helpers (IST)
const NOW = new Date();
const TODAY_MIDNIGHT = Date.parse(`${istDate(NOW)}T00:00:00+05:30`);
/** Date at IST day offset `d` (0 = today, negative = past), hour h, minute m. */
const at = (d, h = 11, m = 0) => new Date(TODAY_MIDNIGHT + d * 86400000 + h * 3600000 + m * 60000);

const FIRST_NAMES = ['Ananya', 'Priya', 'Rupa', 'Sutapa', 'Moumita', 'Debjani', 'Sharmila', 'Rina', 'Payel', 'Tanushree', 'Madhumita', 'Sreya', 'Keya', 'Ruma', 'Nandini', 'Puja', 'Swati', 'Arpita', 'Jhuma', 'Mitali'];
const LAST_NAMES = ['Das', 'Ghosh', 'Sen', 'Roy', 'Banerjee', 'Chatterjee', 'Mukherjee', 'Dutta', 'Saha', 'Paul', 'Bose', 'Mondal'];
const COLORS = ['Red', 'Maroon', 'Royal Blue', 'Green', 'Mustard', 'Pink', 'Off-white', 'Peach', 'Purple', 'Teal'];

async function main() {
  if (config.env === 'production') {
    throw new Error('seed:demo is strictly disabled in production to prevent demo users on a live database.');
  }
  if (config.dbMode !== 'local' && process.env.ALLOW_DEMO_SEED !== '1') {
    throw new Error('seed:demo refuses to run on a non-local MySQL database unless ALLOW_DEMO_SEED=1 is set explicitly.');
  }
  await initDb();
  await runBaseSeed({ log: () => {} });

  const existing = await query("SELECT code FROM locations WHERE code IN ('FR01', 'FR02', 'CS01')");
  if (existing.length) {
    console.log(`[seed:demo] demo locations already exist (${existing.map((r) => r.code).join(', ')}). Nothing to do.`);
    return;
  }

  const [admin] = await query("SELECT * FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1");
  const [wh] = await query("SELECT * FROM locations WHERE code = 'WH01'");
  if (!admin || !wh) throw new Error('Base seed missing (admin / WH01). Run npm run seed first.');

  // ---------------------------------------------------------------- locations
  const locDefs = [
    ['FR01', 'Franchise A', 'FRANCHISE', 'Sanjay Mitra', '9830011111', 'Gariahat Road, Ballygunge', 'Kolkata'],
    ['FR02', 'Franchise B', 'FRANCHISE', 'Kakali Saha', '9830022222', 'GT Road, Near Howrah Maidan', 'Howrah'],
    ['CS01', 'Company Store Salt Lake', 'COMPANY_STORE', 'Bourani Pvt. Ltd.', '9830033333', 'City Centre, Sector I, Salt Lake', 'Kolkata'],
  ];
  const locs = {};
  for (const [code, name, type, owner, phone, address, city] of locDefs) {
    const r = await query(
      'INSERT INTO locations (code, name, type, owner_name, phone, address, city) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [code, name, type, owner, phone, address, city],
    );
    locs[code] = { id: r.insertId, code, name };
  }
  const stores = [locs.FR01, locs.FR02, locs.CS01];

  // ---------------------------------------------------------------- users
  const demoPassword =
    process.env.DEMO_USER_PASSWORD || `${crypto.randomBytes(9).toString('base64url')}!A1`;
  const weakReason = checkPasswordStrength(demoPassword);
  if (weakReason) throw new Error(`DEMO_USER_PASSWORD is too weak: ${weakReason}`);
  const pw = await bcrypt.hash(demoPassword, 12);
  const userDefs = [
    ['Warehouse Manager', 'warehouse@bourani.com', 'WAREHOUSE', wh.id],
    ['Store A Staff', 'store.a@bourani.com', 'STORE', locs.FR01.id],
    ['Store B Staff', 'store.b@bourani.com', 'STORE', locs.FR02.id],
    ['Salt Lake Store Staff', 'store.cs@bourani.com', 'STORE', locs.CS01.id],
  ];
  const users = {};
  for (const [name, email, role, locationId] of userDefs) {
    const ex = await query('SELECT id FROM users WHERE email = ?', [email]);
    let id = ex[0]?.id;
    if (!id) {
      const r = await query('INSERT INTO users (name, email, password_hash, role, location_id) VALUES (?, ?, ?, ?, ?)', [
        name,
        email,
        pw,
        role,
        locationId,
      ]);
      id = r.insertId;
    }
    users[email] = { id, role, location_id: locationId, name };
  }
  const whUser = users['warehouse@bourani.com'];
  const storeUser = {
    [locs.FR01.id]: users['store.a@bourani.com'],
    [locs.FR02.id]: users['store.b@bourani.com'],
    [locs.CS01.id]: users['store.cs@bourani.com'],
  };

  // ---------------------------------------------------------------- vendors
  const vendorDefs = [
    ['Shantipur Handloom House', 'Gopal Basak', '9733000001', 'Shantipur, Nadia', 'Shantipur', 90],
    ['Surat Silk Mills', 'Ramesh Patel', '9825000002', 'Ring Road Textile Market', 'Surat', 60],
    ['Dhaniakhali Weavers Co-op', 'Asit Pal', '9734000003', 'Dhaniakhali, Hooghly', 'Hooghly', 120],
  ];
  const vendors = [];
  for (const [name, contact, phone, address, city, windowDays] of vendorDefs) {
    const id = await withTransaction(async (conn) => {
      const code = await nextVendorCode(conn);
      const [r] = await conn.query(
        'INSERT INTO vendors (code, name, contact_person, phone, address, city, exchange_window_days) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [code, name, contact, phone, address, city, windowDays],
      );
      return r.insertId;
    });
    vendors.push({ id, name });
  }

  const slabs = await query(
    'SELECT s.id, s.price, s.is_highlight, c.code AS cat FROM price_slabs s JOIN categories c ON c.id = s.category_id WHERE s.is_active = 1',
  );

  // ---------------------------------------------------------------- schedule
  const purchasePlan = [
    { day: -100, vendor: 2 },
    { day: -80, vendor: 0 },
    { day: -62, vendor: 1 },
    { day: -45, vendor: 0 },
    { day: -28, vendor: 1 },
    { day: -12, vendor: 2 },
  ];
  let invoiceSeq = 4100;

  async function doPurchase(p) {
    const lines = [];
    for (const s of shuffle(slabs).slice(0, randInt(5, 8))) {
      const qty = s.is_highlight ? randInt(30, 45) : s.price >= 3000 ? randInt(4, 10) : randInt(8, 20);
      lines.push({
        price_slab_id: s.id,
        qty,
        unit_cost: Math.round(Number(s.price) * (0.52 + rand() * 0.1)),
        design_ref: `${s.cat}-${randInt(100, 999)}`,
        color: pick(COLORS),
        description: null,
      });
    }
    // make sure the ★ 650 slabs are always there
    for (const s of slabs.filter((x) => x.is_highlight)) {
      if (!lines.find((l) => l.price_slab_id === s.id)) {
        lines.push({ price_slab_id: s.id, qty: randInt(30, 40), unit_cost: Math.round(Number(s.price) * 0.55), design_ref: `${s.cat}-650`, color: pick(COLORS) });
      }
    }
    return withTransaction((conn) =>
      createPurchase(
        conn,
        whUser,
        {
          vendor_id: vendors[p.vendor].id,
          location_id: wh.id,
          vendor_invoice_no: `INV-${invoiceSeq++}`,
          invoice_date: istDate(at(p.day - 1)),
          notes: null,
          lines,
        },
        { at: at(p.day, 10, 30) },
      ),
    );
  }

  async function doTransfers(purchaseId, day) {
    // ~70% of the purchase goes out to the 3 stores, by slab
    const rows = await query(
      "SELECT id, price_slab_id, serial, barcode FROM items WHERE purchase_id = ? AND status = 'IN_STOCK' AND location_id = ? ORDER BY serial",
      [purchaseId, wh.id],
    );
    const bySlab = new Map();
    for (const r of rows) {
      if (!bySlab.has(r.price_slab_id)) bySlab.set(r.price_slab_id, []);
      bySlab.get(r.price_slab_id).push(r);
    }
    const perStore = stores.map(() => []);
    for (const list of bySlab.values()) {
      const send = Math.floor(list.length * 0.7);
      for (let i = 0; i < send; i++) perStore[i % 3].push(list[i]);
    }
    for (let i = 0; i < stores.length; i++) {
      if (!perStore[i].length) continue;
      // Exercise both input paths: barcodes / serials for the first store, ids for others.
      const input =
        i === 0
          ? { codes: perStore[i].map((it, k) => (k % 2 ? `#${it.serial}` : it.barcode.toLowerCase())) }
          : { item_ids: perStore[i].map((it) => it.id) };
      await withTransaction((conn) =>
        createTransfer(
          conn,
          whUser,
          { from_location_id: wh.id, to_location_id: stores[i].id, vehicle_no: `WB-${randInt(10, 99)}-${randInt(1000, 9999)}`, ...input },
          { at: at(day + 1 + i, 9, 30) },
        ),
      );
    }
  }

  const saleLog = []; // { id, location_id, day }
  let salesCount = 0;

  async function doSalesForDay(day) {
    for (const store of stores) {
      const bills = randInt(0, 4);
      const times = Array.from({ length: bills }, () => randInt(11 * 60, 20 * 60 + 30)).sort((a, b) => a - b);
      for (const t of times) {
        const when = at(day, Math.floor(t / 60), t % 60);
        if (when > NOW) continue;
        const n = rand() < 0.65 ? 1 : rand() < 0.75 ? 2 : 3;
        const avail = await query(
          "SELECT id, mrp FROM items WHERE location_id = ? AND status = 'IN_STOCK' AND last_moved_at <= ? ORDER BY RAND(?) LIMIT ?",
          [store.id, when, randInt(1, 1e6), n],
        );
        if (!avail.length) continue;
        const gross = avail.reduce((a, r) => a + Number(r.mrp), 0);
        const discount = rand() < 0.12 ? Math.min(gross, pick([50, 100, 150])) : 0;
        const net = gross - discount;
        const r = rand();
        let payments;
        if (r < 0.4) payments = [{ mode: 'CASH', amount: net }];
        else if (r < 0.8) payments = [{ mode: 'UPI', amount: net, reference: `UPI${randInt(100000, 999999)}` }];
        else if (r < 0.93) payments = [{ mode: 'CARD', amount: net, reference: `XXXX${randInt(1000, 9999)}` }];
        else {
          const cash = Math.min(net, 500);
          payments = [{ mode: 'CASH', amount: cash }];
          if (net - cash > 0) payments.push({ mode: 'UPI', amount: net - cash, reference: `UPI${randInt(100000, 999999)}` });
        }
        const withCustomer = rand() < 0.75;
        const id = await withTransaction((conn) =>
          createSale(
            conn,
            storeUser[store.id],
            {
              location_id: store.id,
              item_ids: avail.map((a) => a.id),
              customer_name: withCustomer ? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}` : null,
              customer_phone: withCustomer ? `9${randInt(100000000, 999999999)}` : null,
              discount_amount: discount,
              payments,
            },
            { at: when },
          ),
        );
        saleLog.push({ id, location_id: store.id, day });
        salesCount++;
      }
    }
  }

  // ---------------------------------------------------------------- run chronologically
  const purchaseDays = new Map(purchasePlan.map((p) => [p.day, p]));
  let purchases = 0;
  const creditNotes = [];
  for (let day = -100; day <= 0; day++) {
    const p = purchaseDays.get(day);
    if (p) {
      const pid = await doPurchase(p);
      purchases++;
      await doTransfers(pid, day);
    }
    if (day >= -60) await doSalesForDay(day);

    // Customer returns (2) at Franchise A around day -20 → credit notes
    if (day === -20) {
      const candidates = saleLog.filter((s) => s.location_id === locs.FR01.id && s.day <= -24 && s.day >= -40);
      for (const s of candidates.slice(0, 2)) {
        const [si] = await query('SELECT id FROM sale_items WHERE sale_id = ? AND returned = 0 LIMIT 1', [s.id]);
        if (!si) continue;
        const res = await withTransaction((conn) =>
          returnSale(conn, storeUser[locs.FR01.id], s.id, { sale_item_ids: [si.id], reason: 'Size/colour exchange' }, { at: at(day, 12, 15) }),
        );
        if (res.credit_note) creditNotes.push(res.credit_note);
      }
    }
    // Redeem the first credit note on a later bill at Franchise A
    if (day === -15 && creditNotes[0]) {
      const cn = creditNotes[0];
      const avail = await query(
        "SELECT id, mrp FROM items WHERE location_id = ? AND status = 'IN_STOCK' ORDER BY mrp DESC LIMIT 1",
        [locs.FR01.id],
      );
      if (avail.length) {
        const net = Number(avail[0].mrp);
        const cnAmt = Math.min(cn.balance, net);
        const payments = [{ mode: 'CREDIT_NOTE', amount: cnAmt, credit_note_code: cn.code }];
        if (net - cnAmt > 0) payments.push({ mode: 'CASH', amount: net - cnAmt });
        const id = await withTransaction((conn) =>
          createSale(
            conn,
            storeUser[locs.FR01.id],
            { location_id: locs.FR01.id, item_ids: [avail[0].id], customer_name: cn.customer_name, customer_phone: cn.customer_phone, payments },
            { at: at(day, 16, 40) },
          ),
        );
        saleLog.push({ id, location_id: locs.FR01.id, day });
        salesCount++;
      }
    }
    // Vendor exchange: 5 unsold pieces from Surat Silk Mills back from the warehouse
    if (day === -18) {
      const items = await query(
        "SELECT barcode FROM items WHERE vendor_id = ? AND location_id = ? AND status = 'IN_STOCK' ORDER BY serial LIMIT 5",
        [vendors[1].id, wh.id],
      );
      if (items.length) {
        await withTransaction((conn) =>
          createVendorReturn(
            conn,
            whUser,
            { vendor_id: vendors[1].id, type: 'EXCHANGE', codes: items.map((i) => i.barcode), notes: 'Weaving defects — exchange requested' },
            { at: at(day, 15, 0) },
          ),
        );
      }
    }
    // One cancelled bill (wrong entry) at Franchise B
    if (day === -5) {
      const s = saleLog.filter((x) => x.location_id === locs.FR02.id && x.day === -6)[0];
      if (s) {
        await withTransaction((conn) => cancelSale(conn, admin, s.id, { reason: 'Wrong items billed' }, { at: at(-6, 21, 0) }));
      }
    }
  }

  const [{ n: itemCount }] = await query('SELECT COUNT(*) AS n FROM items');
  console.log(
    `[seed:demo] done: ${purchases} purchases (${itemCount} pieces), ${salesCount} sales, ${creditNotes.length} credit notes, 3 vendors, 3 stores.`,
  );
  console.log(
    `[seed:demo] logins (generated/env password: ${process.env.DEMO_USER_PASSWORD ? '<from DEMO_USER_PASSWORD>' : demoPassword}): warehouse@bourani.com, store.a@bourani.com, store.b@bourani.com, store.cs@bourani.com`,
  );
}

main()
  .then(async () => {
    if (config.dbMode === 'local') {
      const { stopLocalDb } = await import('../src/localdb/index.js');
      await stopLocalDb({ save: true });
    } else {
      await closeDb();
    }
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[seed:demo] failed:', err);
    process.exit(1);
  });
