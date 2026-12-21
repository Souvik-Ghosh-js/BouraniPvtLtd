# Bourani Pvt. Ltd. — Warehouse Management & Franchise Billing ERP

Centralised, real-time ERP + POS for Bourani's Saree & Churidar business: one system connecting the
**Central Warehouse → Vendors → Company Stores → Franchise Stores**.

| Layer     | Tech |
|-----------|------|
| Frontend  | Next.js 15 (App Router, TypeScript, Tailwind CSS) — `frontend/` |
| Backend   | Node.js 20 + Express REST API — `backend/` |
| Database  | MySQL 8 (installed on the same AWS Lightsail instance) |
| Deploy    | AWS Lightsail (Ubuntu + Nginx + PM2 + MySQL) — `deploy/` |

---

## Features (mapped to the project proposal)

| Proposal item | Where in the app |
|---|---|
| **Fixed price-slab inventory**: Saree ₹650★ 850 1250 1550 1950 2550 3250 4050 5050 · Churidar ₹650★ 750 1150 1550 1950 2250 | Price-Slab Stock page, Settings → Price Slabs (add or disable slabs). ₹650 is highlighted in gold everywhere (POS tiles, reports, dashboard). |
| **Price-wise live stock ledger** (received / sold / remaining) | Price-Slab Stock, Franchise Ledger, Dashboard |
| **1. Vendor purchase & supplier mapping in barcodes** | Stock-In (Purchases) creates one barcode per piece, linked to vendor + slab + purchase. Label printing (A4 sheet or 50×25 roll). |
| **Vendor exchange by scanning** | Barcode Lookup shows the supplier, purchase and exchange deadline. Vendor Exchange screen: scan pieces and the vendor locks automatically. |
| **2. Warehouse → franchise dispatch (Scan & Plus)** | Dispatch Challans: scan pieces, print the delivery challan. The franchise ledger is credited +qty immediately. |
| **3. POS billing & auto deduction (Minus)** | POS Billing: scan or tap slab tiles, UPI / Cash / Card / split / credit note. Stock is deducted on sale. |
| **4. Central dashboard & live admin control** | Dashboard (auto refreshes every 15 s), Franchise Ledger ("Dispatched 500 → Sold 300 → 200 in stock"), Reports |
| **Valuation & payment reports** | Reports → Collections (UPI/Cash/Card per branch), Price-Slab Sales, Valuation (cost and MRP) |
| **Dead-stock & vendor-exchange alerts** | Alerts page + dashboard badges (thresholds in Settings) |
| **Inter-franchise stock visibility** | Branch Availability matrix (slab × location) |
| **Digital credit notes** | Return items on an invoice to issue a redeemable credit note. Redeem it at any branch's POS. |
| **WhatsApp PDF invoices** | One click from POS or invoice page: WhatsApp Cloud API if configured, otherwise a click-to-chat link with the PDF link |

### No scanner? Manual backup everywhere
Every piece has a **barcode** (e.g. `S06500001234` = Saree ₹650, serial 1234) **and a short tracking number
printed big on the tag (`#1234`)**.
- Every scan box also accepts typing the full code **or just the serial number** (`1234`), with suggestions as you type.
- **Add by price slab**: pick a slab + quantity and the system picks the oldest pieces (FIFO). This is available in POS (quick tiles), dispatch and wherever items are added.

### Roles
| Role | Access |
|---|---|
| `ADMIN` (Head Office) | Everything, all locations |
| `WAREHOUSE` | Stock-in, labels, vendors, dispatch, vendor exchange, stock and reports |
| `STORE` (company store / franchise staff) | POS, own invoices & returns, own stock, branch availability |

---

## Run locally (no MySQL install needed)

The backend has a **local mode**. It starts a throwaway embedded MySQL automatically (the binary downloads on
first run) and saves all data as JSON snapshots in `backend/local-data/`. The same SQL code runs as in production,
so local behaviour matches AWS.

```bash
# 1. Backend  (terminal 1)
cd backend
npm install
cp .env.local.example .env       # DB_MODE=local
npm run seed:demo                # optional: demo stores, vendors, stock and 60 days of sales
npm run dev:local                # API on http://localhost:4000/api

# 2. Frontend (terminal 2)
cd frontend
npm install
cp .env.example .env.local       # NEXT_PUBLIC_API_URL=http://localhost:4000/api
npm run dev                      # http://localhost:3000
```

Set `SEED_ADMIN_PASSWORD` (strong password, 10+ chars with uppercase, lowercase, digit, and symbol), `JWT_SECRET`, and `INVOICE_LINK_SECRET` in `backend/.env` before running seeds. Demo seeding (`npm run seed:demo`) is disabled in production and prints/uses its own password without hardcoding defaults.

Reset local data: `npm run local:reset` in `backend/`.
**On AWS, set `DB_MODE=mysql`** (the default), which switches local mode off completely.

---

## Deploy on AWS Lightsail

1. Create a Lightsail instance (Ubuntu 22.04/24.04, **at least 2 GB RAM**). Attach a static IP. In Networking, open ports 80 and 443.
2. SSH in, clone this repo to `/home/ubuntu/bourani`, then:
   ```bash
   sudo ./deploy/lightsail-setup.sh            # Node 20, MySQL 8, Nginx, PM2, Certbot, daily DB backups
   nano deploy/mysql-setup.sql                 # set a strong password
   sudo mysql < deploy/mysql-setup.sql
   cp backend/.env.example backend/.env && nano backend/.env
   #   DB_MODE=mysql, DB_USER=bourani, DB_PASSWORD=..., JWT_SECRET=<long random>, INVOICE_LINK_SECRET=<long random>
   #   CORS_ORIGIN=https://erp.yourdomain.com, PUBLIC_API_URL=https://api.yourdomain.com/api
   echo "NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api" > frontend/.env.production
   ./deploy/deploy.sh                          # migrate + seed + build + pm2
   ```
3. Nginx: `sudo cp deploy/nginx-bourani.conf /etc/nginx/sites-available/bourani`, edit the domains,
   `sudo ln -s /etc/nginx/sites-available/bourani /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx`.
4. HTTPS: `sudo certbot --nginx -d api.yourdomain.com -d erp.yourdomain.com`.
5. Sign in as the admin and **change the password immediately**. Then create locations and users.

*Frontend elsewhere?* The frontend can also be hosted on AWS Amplify (connect the repo, app root `frontend`, env
`NEXT_PUBLIC_API_URL`). Then run `./deploy/deploy.sh backend` on Lightsail.

Backups: `mysqldump` runs daily at 02:30 into `/var/backups/bourani` (14 days kept). Lightsail instance snapshots are also recommended.

---

## Project layout
```
backend/    Express API (src/routes, src/services), db/schema.sql, migrations & seeds, local mode (src/localdb)
frontend/   Next.js app (src/app/(app)/* pages, src/components, src/lib)
deploy/     Lightsail setup script, deploy script, PM2 + Nginx configs, MySQL user setup
docs/       API_CONTRACT.md — every endpoint and response shape
```
