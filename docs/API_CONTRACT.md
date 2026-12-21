# Bourani ERP — API Contract (single source of truth for backend + frontend)

Base URL: `${NEXT_PUBLIC_API_URL}` e.g. `http://localhost:4000/api`. All JSON. Auth: `Authorization: Bearer <jwt>`.

## Conventions
- Success: the resource JSON directly (no envelope). Lists that paginate: `{ data: [...], total, page, pageSize }` (query `page` default 1, `pageSize` default 25, max 200).
- Error: HTTP 4xx/5xx with `{ error: string, details?: any }`.
- Money: numbers (rupees, 2 decimals). Dates: ISO strings (UTC) from JSON; date filters use `from`/`to` as `YYYY-MM-DD` (IST calendar days, inclusive).
- Roles: `ADMIN` (head office, all locations), `WAREHOUSE` (warehouse staff), `STORE` (store/franchise staff — always scoped to their own `location_id`; any `location_id` param they send is overridden).
- Location types: `WAREHOUSE | COMPANY_STORE | FRANCHISE | WHOLESALE`.
- Item status: `IN_STOCK | SOLD | RETURNED_TO_VENDOR | DAMAGED`.
- Payment modes: `CASH | UPI | CARD | CREDIT_NOTE`.
- **Code input (scanner or manual)**: every endpoint taking a `code`/`codes[]` accepts either the full barcode (`S06500001234`, case-insensitive) OR the numeric short serial (`1234`, with or without leading `#`). Backend resolves: if matches `/^#?\d+$/` → lookup by `items.serial`, else by `items.barcode` (uppercased).
- Barcode format: `<categoryCode><price padded to 4 digits><serial padded to 7 digits>`, e.g. Saree ₹650 serial 12 → `S06500000012`.

## Shared object shapes
```ts
Slab = { id, category_id, category_code: 'S'|'C', category_name: 'Saree'|'Churidar', price: number, is_highlight: boolean, is_active: boolean, sort_order, label: string /* "Saree ₹650" */ }
Location = { id, code, name, type, owner_name, phone, email, gstin, address, city, is_active: boolean }
User = { id, name, email, phone, role, location_id, location_name, location_type, is_active: boolean, last_login_at }
Vendor = { id, code, name, contact_person, phone, email, gstin, address, city, exchange_window_days, notes, is_active: boolean }
ItemSummary = { id, serial, barcode, price_slab_id, slab_label, category_code, category_name, mrp, is_highlight, status, location_id, location_name, vendor_id, vendor_name, purchase_id, purchase_no, received_at, last_moved_at }
```

## Auth
- `POST /auth/login` `{ email, password }` → sets HttpOnly `bourani_session` cookie & returns `{ user: User, expires_at }` (DB-backed rate limit by IP and email)
- `POST /auth/logout` → revokes current session server-side and clears cookie
- `POST /auth/logout-all` → revokes all sessions for current user
- `GET /auth/me` → `User`
- `POST /auth/change-password` `{ current_password, new_password }` → `{ ok: true }` (10+ chars, upper/lower/digit/symbol; revokes other sessions)

## Meta (any logged-in user)
- `GET /meta` → `{ categories: [{id,code,name}], slabs: Slab[] (active+inactive, sorted by category then price), locations: Location[] (active only, minimal fields ok), settings: { company_name, company_address, company_phone, company_gstin, invoice_footer, dead_stock_days, exchange_alert_days, credit_note_validity_days } }`

## Settings (ADMIN)
- `GET /settings` → object of all keys (same keys as above + `whatsapp_enabled` boolean derived from env)
- `PUT /settings` partial object → updated object

## Price slabs (ADMIN write)
- `GET /slabs` → `Slab[]`
- `POST /slabs` `{ category_id, price, is_highlight? }` → `Slab`
- `PUT /slabs/:id` `{ is_active?, is_highlight?, sort_order? }` → `Slab`

## Locations (ADMIN write; read: ADMIN/WAREHOUSE all, STORE all active)
- `GET /locations?include_inactive=1` → `Location[]`
- `POST /locations` → `Location`;  `PUT /locations/:id` → `Location`

## Users (ADMIN)
- `GET /users` → `User[]`
- `POST /users` `{ name, email, phone?, password, role, location_id? }` (location_id required for STORE and WAREHOUSE) → `User`
- `PUT /users/:id` `{ name?, phone?, role?, location_id?, is_active?, password? }` → `User`

## Vendors (ADMIN/WAREHOUSE)
- `GET /vendors?q=&include_inactive=1` → `Vendor & { in_stock: number, total_purchased: number }` array
- `GET /vendors/:id` → `Vendor & { stats: { total_purchased, in_stock, sold, returned, stock_cost_value }, purchases: [last 20 purchases {id, purchase_no, vendor_invoice_no, total_qty, total_cost, created_at}] }`
- `POST /vendors` (code optional → auto `V0001`) → `Vendor`; `PUT /vendors/:id` → `Vendor`

## Purchases / Stock-In (ADMIN/WAREHOUSE)
- `GET /purchases?q=&vendor_id=&from=&to=&page=` → paginated `{ id, purchase_no, vendor_id, vendor_name, vendor_invoice_no, invoice_date, location_name, total_qty, total_cost, total_mrp, created_at, created_by_name }`
- `POST /purchases` `{ vendor_id, location_id? (default: user's location, else first WAREHOUSE), vendor_invoice_no?, invoice_date?, notes?, lines: [{ price_slab_id, qty (1..5000), unit_cost, design_ref?, color?, description? }] }` → creates purchase, lines, one `items` row per piece (serial from counter `ITEM_SERIAL`, barcode per format), ledger `PURCHASE` +qty per slab. Returns full purchase (same as GET :id).
- `GET /purchases/:id` → `{ ...purchase fields, vendor: Vendor, location: Location, lines: [{ id, price_slab_id, slab_label, price, is_highlight, qty, unit_cost, design_ref, color, description, first_serial, last_serial }], status_counts: { IN_STOCK, SOLD, RETURNED_TO_VENDOR, DAMAGED } }`
- `GET /purchases/:id/labels?line_id=` → `{ company_name, labels: [{ item_id, serial, barcode, slab_label, category_name, price, is_highlight, design_ref, color, vendor_code }] }`
- `POST /purchases/:id/labels/printed` `{ item_ids?: number[] }` → `{ ok: true }`

## Items / scanning
- `GET /items/lookup/:code` → `ItemSummary & { unit_cost (ADMIN/WAREHOUSE only, else null), vendor: Vendor|null (ADMIN/WAREHOUSE only), purchase: { id, purchase_no, vendor_invoice_no, invoice_date, created_at }, exchange_deadline: ISO date, exchange_days_left: number, age_days: number, history: [{ at, event: 'PURCHASED'|'TRANSFERRED'|'SOLD'|'RETURNED_BY_CUSTOMER'|'RETURNED_TO_VENDOR'|'ADJUSTED'|'SALE_CANCELLED', ref_no, ref_id, ref_type, from_location?, to_location?, note? }] }`. 404 `{error:'Item not found'}`.
- `GET /items/search?q=&location_id=&status=IN_STOCK&limit=10` → `ItemSummary[]` (q matches barcode prefix/contains or serial prefix) — used for manual-entry autocomplete.
- `POST /items/scan` `{ code, purpose: 'TRANSFER'|'SALE'|'VENDOR_RETURN', location_id? }` → validates the item for that purpose and returns `ItemSummary`, else 400/404 with human message. Rules: TRANSFER → status IN_STOCK at `location_id` (from location). SALE → IN_STOCK at location (STORE: own location). VENDOR_RETURN → IN_STOCK (any location for ADMIN; own location for WAREHOUSE).
- `POST /items/pick` `{ location_id, price_slab_id, qty, exclude_ids?: number[] }` → `ItemSummary[]` FIFO (oldest `received_at` first) IN_STOCK items at that location; 400 if not enough (`error` states how many available). **Manual backup when no scanner/labels.**
- `POST /items/:id/adjust` (ADMIN) `{ status: 'DAMAGED'|'IN_STOCK', reason }` → `ItemSummary` (ledger ADJUSTMENT −1/+1)

## Stock
- `GET /stock/summary?location_id=` (omit = whole network; STORE forced to own) → `{ location_id|null, slabs: [{ price_slab_id, slab_label, category_code, category_name, price, is_highlight, received, dispatched, sold, returned_by_customer, returned_to_vendor, adjusted, in_stock, stock_value_mrp, stock_value_cost (null for STORE) }], totals: { received, dispatched, sold, in_stock, stock_value_mrp, stock_value_cost } }`. `received` = PURCHASE + TRANSFER_IN qty; `dispatched` = |TRANSFER_OUT|; `sold` = |SALE| − SALE_RETURN − SALE_CANCEL; `in_stock` = live count from items.
- `GET /stock/availability?price_slab_id=` (all roles) → `{ locations: [{id, code, name, type}], slabs: [{ price_slab_id, slab_label, category_code, price, is_highlight, total, by_location: { [location_id]: qty } }] }` — inter-franchise visibility.
- `GET /stock/items?location_id=&price_slab_id=&status=&vendor_id=&q=&page=` → paginated `ItemSummary`.

## Transfers / Dispatch challans (ADMIN/WAREHOUSE create; STORE can list/view transfers involving own location)
- `GET /transfers?location_id=&direction=in|out&from=&to=&page=` → paginated `{ id, challan_no, from_location_id, from_location_name, to_location_id, to_location_name, total_qty, total_mrp, vehicle_no, created_at, created_by_name }`
- `POST /transfers` `{ from_location_id? (default user's location / first warehouse), to_location_id, item_ids?: number[], codes?: string[], vehicle_no?, notes? }` → validates every item IN_STOCK at from, moves `items.location_id`, sets `last_moved_at`, inserts transfer_items, ledger TRANSFER_OUT (−) at from & TRANSFER_IN (+) at to grouped by slab. Returns full transfer (GET :id shape). Number: `CH/<YYMM>/<00001>`.
- `GET /transfers/:id` → `{ ...transfer, from_location: Location, to_location: Location, slab_summary: [{ price_slab_id, slab_label, price, is_highlight, qty, amount }], items: [{ item_id, serial, barcode, slab_label, mrp }] }`

## Sales / POS
- `POST /sales` `{ location_id? (STORE forced; ADMIN must pass), item_ids?: number[], codes?: string[], customer_name?, customer_phone?, discount_amount? (>=0, <= gross), payments: [{ mode, amount, reference?, credit_note_code? }], notes? }`. Validates items IN_STOCK at location, sum(payments) must equal net_amount (±0.01), credit notes ACTIVE, not expired, balance sufficient (deduct balance; status REDEEMED when 0). Upserts customer by phone. Items → SOLD, sold_at. Ledger SALE (−) per slab. Invoice no `<LOCCODE>/<FY e.g. 26-27>/<000001>` (counter per location per FY; FY starts 1 April). Returns full sale (GET :id shape) + `share: { public_url, whatsapp_link }`.
- `GET /sales?location_id=&from=&to=&mode=&q=&status=&page=` → paginated `{ id, invoice_no, location_id, location_name, customer_name, customer_phone, total_qty, gross_amount, discount_amount, net_amount, status, payment_modes: string /* "UPI,CASH" */, created_at, created_by_name }` plus top-level `summary: { count, net_amount, by_mode: { CASH, UPI, CARD, CREDIT_NOTE } }` for the filtered set.
- `GET /sales/:id` → `{ ...sale, location: Location, created_by_name, items: [{ id (sale_item_id), item_id, serial, barcode, slab_label, category_name, price, is_highlight, returned: boolean }], payments: [{ mode, amount, reference, credit_note_code }], returns: [{ id, return_no, total_amount, credit_note_code, created_at }], company: settings subset, share: { public_url, whatsapp_link } }`
- `GET /sales/:id/pdf` (auth) → `application/pdf` invoice.
- `GET /public/invoices/:token.pdf` (no auth; expiring HMAC-SHA256 token) → PDF (HTTP 503 if `INVOICE_LINK_SECRET` is a placeholder, 410 if expired, 404 if tampered).
- `POST /sales/:id/whatsapp` `{ phone? }` → uses configured approved WhatsApp template (`WHATSAPP_TEMPLATE_NAME`) so PDF sends work outside 24h window. Also invoked automatically on `POST /sales` when a valid 10-digit mobile number is present.
- `POST /sales/:id/cancel` (ADMIN) `{ reason }` → items back IN_STOCK at the sale's location, ledger SALE_CANCEL (+), credit notes used are restored. Returns sale.
- `POST /sales/:id/returns` `{ sale_item_ids: number[], reason? }` → items back IN_STOCK at the sale location (STORE: must be own location), `sale_items.returned=1`, ledger SALE_RETURN (+), creates `sale_returns` + a credit note (amount = sum of item prices × (net/gross) proportional to discount, rounded to rupee) with code `CN<YYMMDD><4 random A-Z0-9>` and expiry = today + credit_note_validity_days. Returns `{ return: {id, return_no, total_amount}, credit_note: CreditNote }`.

## Credit notes
- `GET /credit-notes?q=&status=&location_id=&page=` → paginated `CreditNote = { id, code, customer_name, customer_phone, location_id, location_name, amount, balance, status, expires_at, created_at, sale_invoice_no }`
- `GET /credit-notes/:code` → rate-limited (20/5min). For `ADMIN`/`WAREHOUSE`: full `CreditNote` + `redemptions`. For `STORE`: minimal counter response `{ code, status, balance, expires_at, same_store, cross_store_allowed, customer_verification_required }` (no customer PII, original amount, or issuing branch identity).

## Vendor returns / exchanges (ADMIN/WAREHOUSE)
- `GET /vendor-returns?vendor_id=&page=` → paginated `{ id, return_no, vendor_id, vendor_name, location_name, type, total_qty, total_cost, created_at, created_by_name }`
- `POST /vendor-returns` `{ vendor_id, type: 'RETURN'|'EXCHANGE', item_ids?: number[], codes?: string[], notes? }` → all items must be IN_STOCK and belong to vendor_id. Items → RETURNED_TO_VENDOR; ledger VENDOR_RETURN (−). For `EXCHANGE`, sets `exchange_status: 'PENDING'`. Number `VR/<YYMM>/<00001>`.
- `POST /vendor-returns/:id/receive` `{ location_id?, vendor_invoice_no?, invoice_date?, notes?, lines: [{ price_slab_id, qty, unit_cost, design_ref?, color?, description? }] }` → records replacement goods coming in against a `PENDING` vendor exchange (creates linked purchase, new barcodes mapped to vendor & slab, `+` ledger entries, transitions `exchange_status` → `'RECEIVED'`).
- `GET /vendor-returns/:id` → `{ ...vr, vendor: Vendor, items: [{ item_id, serial, barcode, slab_label, unit_cost, purchase_no, received_at }] }`

## Ledger (franchise-wise live ledger; ADMIN/WAREHOUSE all; STORE own only)
- `GET /ledger/locations` → `[{ location_id, code, name, type, received, dispatched, sold, returned_by_customer, returned_to_vendor, in_stock, stock_value_mrp, today_sales_amount, today_sales_qty, last_activity_at }]`
- `GET /ledger/locations/:id?from=&to=&movement=&page=` → `{ location: Location, slabs: (same as /stock/summary slabs), movements: { data: [{ id, created_at, movement, slab_label, price, is_highlight, qty, amount, ref_type, ref_id, ref_no, counterparty, created_by_name }], total, page, pageSize } }`

## Dashboard
- `GET /dashboard?location_id=` (STORE forced own) → `{ kpis: { today_sales: number, today_bills: number, today_qty: number, month_sales: number, month_qty: number, stock_qty: number, stock_value_mrp: number, warehouse_stock_qty: number, warehouse_stock_value_cost: number|null, highlight: { today_sold: number, month_sold: number, in_stock: number } }, sales_trend: [{ date: 'YYYY-MM-DD', amount, qty }] (last 14 days incl. zeros), payment_split_today: { CASH, UPI, CARD, CREDIT_NOTE }, slab_stock: [{ price_slab_id, slab_label, category_code, price, is_highlight, in_stock, sold_30d }], top_locations: [{ location_id, name, type, month_sales, month_qty }] (omit/empty for STORE), alerts: { dead_stock: number, exchange_due: number }, recent_sales: [last 8 sales list rows] }`

## Reports (ADMIN/WAREHOUSE; STORE limited to own location for collections & slab-sales)
- `GET /reports/valuation?location_id=` → `{ rows: [{ location_id, location_name, location_type, price_slab_id, slab_label, category_code, price, is_highlight, qty, cost_value, mrp_value }], by_location: [{ location_id, location_name, location_type, qty, cost_value, mrp_value }], totals: { qty, cost_value, mrp_value } }`
- `GET /reports/collections?from=&to=&location_id=` → `{ rows: [{ location_id, location_name, bills, qty, CASH, UPI, CARD, CREDIT_NOTE, discount, net }], daily: [{ date, CASH, UPI, CARD, CREDIT_NOTE, net }], totals: { bills, qty, CASH, UPI, CARD, CREDIT_NOTE, discount, net } }` (excludes CANCELLED)
- `GET /reports/slab-sales?from=&to=&location_id=` → `{ rows: [{ price_slab_id, slab_label, category_code, price, is_highlight, sold_qty, sold_amount, in_stock }], totals: { sold_qty, sold_amount } }`

## Alerts (ADMIN/WAREHOUSE; STORE own location)
- `GET /alerts/dead-stock?days=&location_id=` (days default setting `dead_stock_days`) → `{ days, aged_from: 'received_at', groups: [{ location_id, location_name, vendor_id (null for STORE), vendor_name (null for STORE), price_slab_id, slab_label, is_highlight, qty, oldest_received_at, max_age_days, exchange_deadline (null for STORE), exchange_days_left (null for STORE), cost_value (null for STORE) }], total_qty }` (IN_STOCK items with `received_at` older than days — stays visible through vendor exchange deadline)
- `GET /alerts/vendor-exchange?within=` (within default setting `exchange_alert_days`) → `{ within, groups: [{ vendor_id, vendor_name, vendor_phone, purchase_id, purchase_no, received_at, exchange_deadline, days_left, qty_unsold, cost_value, by_location: [{location_name, qty}] }] }` (IN_STOCK items whose received_at + vendor.exchange_window_days is between today and today+within; also include already-expired ones with days_left < 0 for last 30 days)

## Seed data (db/seed.js)
- Categories S Saree, C Churidar. Slabs: Saree 650★, 850, 1250, 1550, 1950, 2550, 3250, 4050, 5050; Churidar 650★, 750, 1150, 1550, 1950, 2250 (★ = is_highlight).
- Location `WH01` "Central Warehouse" (WAREHOUSE); admin user from env `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (no default password — strong password required before seeding).
- `npm run seed:demo` is strictly disabled in production (`NODE_ENV=production`) and only runs on local dev databases (with a random or `DEMO_USER_PASSWORD` password, never hardcoded).
