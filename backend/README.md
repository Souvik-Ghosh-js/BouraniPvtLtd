# Bourani ERP — Backend API

Node.js 20 + Express 4 (ESM) + MySQL 8 (raw SQL via `mysql2/promise`). Warehouse stock-in with per-piece
barcodes, dispatch challans to franchises/stores, POS billing with invoices (PDF + WhatsApp share), customer
returns with credit notes, vendor returns/exchanges, a franchise-wise live stock ledger, a dashboard and reports.

The API contract lives in [`../docs/API_CONTRACT.md`](../docs/API_CONTRACT.md). Every route is mounted under `/api`.

## Quick start (real MySQL, e.g. on Lightsail)

```bash
cd backend
cp .env.example .env          # then edit DB_*, JWT_SECRET, INVOICE_LINK_SECRET, CORS_ORIGIN, PUBLIC_API_URL
npm install
npm run migrate               # creates the database if missing and applies db/schema.sql (safe to re-run)
npm run seed                  # base data: settings, categories, price slabs, WH01, admin user (safe to re-run)
npm run seed:demo             # OPTIONAL: demo franchises, vendors, users, purchases, transfers, ~60 days of sales
npm start                     # or: npm run dev (auto-restart on file change)
```

Health check: `GET /api/health` → `{ ok: true, db: true, mode: "mysql" }`.

Default admin: configured via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (no default password — must be a strong 10+ character password set in `.env` **before** running `npm run seed`). Demo seeding (`npm run seed:demo`) is strictly disabled in production and generates/reads its own password without hardcoding credentials.

## Run locally without installing MySQL

For development you can run a throwaway, embedded MySQL that needs no installation:

```bash
cd backend
cp .env.local.example .env    # contains DB_MODE=local
npm install
npm run dev:local             # or: npm run start:local (no file watching)
npm run seed:demo:local       # optional demo data (stop the dev server first)
npm run local:reset           # wipe all local data and start over
```

How it works (code in `src/localdb/`, used only when `DB_MODE=local`):

- On start, the [`mysql-memory-server`](https://www.npmjs.com/package/mysql-memory-server) package starts a
  private MySQL (`LOCAL_MYSQL_VERSION`, default `8.4.x`) on a random port. **The first run downloads a MySQL
  binary (about 100–200 MB)**. It is kept for later runs.
- `db/schema.sql` is applied. Then the JSON snapshot in `backend/local-data/` (one `<table>.json` per table) is
  loaded. If there is no snapshot yet, the base seed runs (using `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`).
- Data is saved back to `local-data/` about 2 s after every successful write request, every 60 s if
  something changed, and on Ctrl+C (SIGINT/SIGTERM). Files are written atomically. Data is lost only if the
  process is killed hard less than 2 s after a write.
- The embedded database is wiped every time the process starts. Only the JSON snapshot persists. `local-data/` is gitignored.
- `npm run seed`, `npm run seed:demo` and `npm run migrate` also work in local mode (when `.env` contains `DB_MODE=local`).
  They start the embedded DB, restore the snapshot, do their work, save the snapshot and stop. Don't run them while the dev server is
  running, because both would write the same snapshot.
- On Windows, `node --watch` restarts kill the process without a signal. The debounced save covers this. Use
  `npm run start:local` if you want restarts only when you choose.

**Production / AWS Lightsail:** set `DB_MODE=mysql` or leave it out. That is the default. Local mode only changes
where connection details come from and adds the snapshot hook. The SQL code path is identical.

## Environment variables

| Var | Default | Notes |
| --- | --- | --- |
| `PORT` | 4000 | |
| `DB_MODE` | `mysql` | `local` = embedded dev DB (see above). Never use it on servers. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | 127.0.0.1, 3306, root, '', bourani | MySQL connection (ignored in local mode) |
| `JWT_SECRET` | required in prod | **Set a long random value (>= 32 chars) in production** |
| `JWT_EXPIRES_IN` | 12h | Legacy setting; sessions use `SESSION_TTL_HOURS` |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | `bourani_session`, 12 | HttpOnly revocable DB-backed session cookie |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | true in prod, lax | Cookie security flags |
| `TRUST_PROXY` | 1 | Reverse proxy trust setting |
| `CORS_ORIGIN` | http://localhost:3000 | Comma-separated allowed origins (never `*` in production) |
| `PUBLIC_API_URL` | http://localhost:4000/api | Public base URL **including `/api`**. Used for expiring public invoice links. |
| `INVOICE_LINK_SECRET` | required | Separate HMAC key (>= 32 chars) for expiring public invoice links |
| `INVOICE_LINK_TTL_DAYS` | 7 | Public invoice link expiry window in days (max 30) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | empty | WhatsApp Cloud API. Auto-sent after billing when configured. |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` | `bourani_invoice_pdf`, en | Approved Meta template with DOCUMENT header (works outside 24h chat window). |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | admin@bourani.com / required | Strong password required on initial seed (no published default). |
| `LOCAL_MYSQL_VERSION` | 8.4.x | Local mode only |

## Scripts

| Script | What it does |
| --- | --- |
| `npm start` / `npm run dev` | Start the API (dev = `node --watch`) |
| `npm run dev:local` / `npm run start:local` | Same, using the embedded local DB |
| `npm run migrate` | Create the DB and apply `db/schema.sql` (idempotent) |
| `npm run seed` | Base seed (idempotent) |
| `npm run seed:demo` / `seed:demo:local` | Demo data. Refuses to run if FR01/FR02/CS01 already exist. |
| `npm run local:reset` | Delete `local-data/` |

## Barcodes, serials and manual entry (no scanner)

Every physical piece gets one row in `items` when a purchase is saved:

- **Serial** is a global running number from counter `ITEM_SERIAL` (1, 2, 3, …). It is the short **tracking
  number** printed large on the label, so staff can type it when there is no scanner or the barcode won't scan.
- **Barcode** is `<category code><MRP padded to 4><serial padded to 7>`. For example, Saree ₹650 serial 12 is `S06500000012`.

Every endpoint that takes a `code` / `codes[]` (`/items/lookup/:code`, `/items/scan`, transfers, sales, vendor
returns) accepts either form:

- `^#?\d+$` (`12` or `#12`) is looked up **by serial**
- anything else is looked up **by barcode** (case-insensitive)

Other manual fallbacks:

- `GET /items/search?q=` autocompletes as you type (serial prefix or barcode contains).
- `POST /items/pick { location_id, price_slab_id, qty }` picks the oldest pieces (FIFO) of a slab at a location, for
  when labels are missing altogether. For example: "give me 3 × Saree ₹650 from Franchise A".

Error messages are written for store staff, for example `Item S06500000012 is already SOLD (invoice FR01/26-27/000045)`
or `Item #12 is at Franchise A, not at Central Warehouse`. A request with problems returns HTTP 400 with `error`
(a summary) and `details: [{ code, error }]` listing each problem.

## Document numbers

| Document | Format |
| --- | --- |
| Purchase | `PO/<YYMM>/<00001>` |
| Dispatch challan | `CH/<YYMM>/<00001>` |
| Sales invoice | `<LOCATION CODE>/<FY>/<000001>`, per location per financial year (April start, e.g. `FR01/26-27/000045`) |
| Customer return | `SR/<YYMM>/<00001>` |
| Credit note | `CN<YYMMDD><12 random chars>` |
| Vendor return | `VR/<YYMM>/<00001>` |
| Vendor code | `V0001` |

## Design notes

- Every stock-changing operation (purchase, transfer, sale, return, cancel, vendor return, adjustment) runs in a
  single transaction. It locks the items with `SELECT … FOR UPDATE`, checks status and location again inside the
  transaction, and writes `stock_ledger` rows grouped per (location, slab). Each row has a signed qty, the MRP
  amount and a reference/counterparty.
- All DATETIMEs are stored in IST (`time_zone = '+05:30'` on every connection). JSON returns them as ISO UTC strings.
  DATE columns (`invoice_date`, `expires_at`) return as `YYYY-MM-DD`. The `from`/`to` filters are IST calendar days, inclusive.
- Code layout: `src/routes/*` (HTTP and validation), `src/services/*` (business logic shared with `db/seed-demo.js`),
  `src/localdb/*` (dev-only embedded DB).

## Deploying on Lightsail (outline)

1. Ubuntu instance: install Node 20, MySQL 8 (`sudo apt install mysql-server`), nginx and pm2.
2. `CREATE DATABASE bourani; CREATE USER 'bourani'@'localhost' IDENTIFIED BY '…'; GRANT ALL ON bourani.* TO 'bourani'@'localhost';`
3. Copy `backend/`, create `.env` (`DB_MODE=mysql`, `NODE_ENV=production`, secrets, `CORS_ORIGIN=https://your-frontend`,
   `PUBLIC_API_URL=https://api.your-domain/api`), then run `npm ci && npm run migrate && npm run seed`.
4. `pm2 start src/server.js --name bourani-api && pm2 save`. Then configure nginx to reverse-proxy to `127.0.0.1:4000`
   (`app.set('trust proxy', 1)` is already enabled) and set up TLS with certbot.
5. Back up with a cron job: `mysqldump bourani | gzip > /backups/bourani-$(date +%F).sql.gz`.
