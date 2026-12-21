# Bourani Pvt. Ltd. ERP & POS — Changes Implemented

**Date:** December 21, 2026  
**Scope:** 7 functional specification fixes + 6 security hardening fixes aligned to the *Bourani Pvt. Ltd. Custom Warehouse Management & Franchise Billing Software — Project Proposal & Workflow* (SRS).

---

## Executive Summary

| # | Area | Requirement | Status |
|---|---|---|---|
| 1 | Spec | Automatic WhatsApp PDF invoicing & approved template configuration | Implemented (requires live Meta credentials to send) |
| 2 | Spec | Vendor exchange replacement receipt (goods out + replacement goods in) | Implemented |
| 3 | Spec | Wholesale dispatch exits company stock (vs. franchise plus-to-ledger) | Implemented |
| 4 | Spec | Warehouse scoped to own warehouse; billing/returns restricted to Admin & Store | Implemented |
| 5 | Spec | Dead stock aged from receipt date; visible through vendor exchange deadline | Implemented |
| 6 | Spec | Fixed price slabs locked; block duplicates & custom slabs; keep ₹650 highlight | Implemented |
| 7 | Spec | Credit notes equal exact amount paid in paise (lines sum to note total) | Implemented |
| 8 | Security | Remove placeholder secrets/published admin password; block demo users in prod | Implemented |
| 9 | Security | Expiring public invoice links; refuse to serve on placeholder signing secret | Implemented |
| 10 | Security | HttpOnly session cookies, server-side logout/revocation, strong passwords, shared DB rate limiter | Implemented |
| 11 | Security | Branch, customer, supplier & franchise-owner contact isolation for `STORE` users | Implemented |
| 12 | Security | Longer credit note codes, throttled lookup, minimal counter view, customer binding & cross-store ledger | Implemented |
| 13 | Security | Store dashboard shows only that store's stock (no central warehouse piece count) | Implemented |

---

## Detailed Specification Changes

### 1. Automatic WhatsApp PDF Invoicing & Approved Template

- **Previous behavior:** Nothing was sent automatically when a bill was saved. Staff had to press a button on the invoice, and with empty Cloud API credentials, only a manual `wa.me` link was returned.
- **Changes made:**
  - Configured `whatsapp.templateName` to default to `bourani_invoice_pdf` (overrideable via `WHATSAPP_TEMPLATE_NAME`) so business-initiated PDF sends always use an approved Meta utility template with a `DOCUMENT` header and work outside the 24-hour customer-started chat window.
  - Updated `whatsappEnabled()` to require all three: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_TEMPLATE_NAME`.
  - Updated `POST /sales` to automatically invoke `sendInvoiceWhatsApp()` immediately after a sale is committed whenever a valid 10-digit Indian mobile number is provided. On success, `sales.whatsapp_sent_at` is set. Failures never roll back the saved bill; the result is returned in `sale.whatsapp`.
  - Updated the POS **Sale completed** modal and Invoice detail page to display automatic WhatsApp delivery status (`sent`, `skipped`, `fallback_link`, or `error`) and `whatsapp_sent_at`.
  - Updated Settings page WhatsApp status card to show the configured template name and clearly indicate whether Cloud API credentials are connected or missing.
- **Files:**
  - `backend/src/config.js`
  - `backend/src/services/whatsapp.js`
  - `backend/src/services/settings.js`
  - `backend/src/routes/sales.js`
  - `frontend/src/app/(app)/pos/page.tsx`
  - `frontend/src/app/(app)/sales/[id]/page.tsx`
  - `frontend/src/app/(app)/settings/page.tsx`
  - `backend/.env.example`, `backend/.env.local.example`

---

### 2. Vendor Exchange Replacement Receipt

- **Previous behavior:** Both `RETURN` and `EXCHANGE` marked outgoing pieces `RETURNED_TO_VENDOR` and subtracted stock, with no workflow to record incoming replacement pieces against the exchange.
- **Changes made:**
  - Extended `vendor_returns` with:
    - `exchange_status` (`ENUM('NOT_APPLICABLE','PENDING','RECEIVED')`)
    - `replacement_purchase_id` (`INT NULL`, FK → `purchases.id`)
    - `received_at` (`DATETIME NULL`)
    - `received_by` (`INT NULL`)
  - New `EXCHANGE` notes start in `PENDING` status (`RETURN` notes use `NOT_APPLICABLE`).
  - Added `receiveVendorExchange()` service and `POST /vendor-returns/:id/receive` endpoint:
    - Locks the `vendor_returns` row and validates it is a `PENDING` `EXCHANGE`.
    - Restricts `WAREHOUSE` users to receiving replacement stock into their own warehouse (`403` otherwise).
    - Reuses `createPurchase()` inside the same transaction so replacement goods generate fresh serials/barcodes mapped to the vendor and selected price slabs, write positive `stock_ledger` entries, and link cleanly via `replacement_purchase_id`.
    - Transitions `exchange_status` to `RECEIVED`.
  - Updated Vendor Returns list and detail pages with exchange status badges, a **Receive replacement stock** modal (price slab, quantity, unit cost, optional design ref/color/vendor invoice no.), and a **Replacement goods received** section with links to the purchase record and barcode label printing.
- **Files:**
  - `backend/db/schema.sql`
  - `backend/db/lib/schema.js`
  - `backend/src/localdb/index.js`
  - `backend/src/services/vendorReturns.js`
  - `backend/src/routes/vendorReturns.js`
  - `frontend/src/components/ops/types.ts`
  - `frontend/src/components/ui/index.tsx`
  - `frontend/src/app/(app)/vendor-returns/page.tsx`
  - `frontend/src/app/(app)/vendor-returns/[id]/page.tsx`

---

### 3. Wholesale Dispatch Leaves Company Stock

- **Previous behavior:** Dispatching stock to a `WHOLESALE` buyer used the same transfer flow as a franchise, leaving those items marked `IN_STOCK` and counted in company inventory/valuation until billed.
- **Changes made:**
  - Added `WHOLESALE_DISPATCHED` to the `items.status` ENUM (with idempotent `ALTER TABLE` migration in `backend/db/lib/schema.js`).
  - Updated `createTransfer()`:
    - When `to.type === 'WHOLESALE'`: marks items `status = 'WHOLESALE_DISPATCHED'` (setting `sold_at = at`) and writes **only** `TRANSFER_OUT (-)` at the source warehouse. No `TRANSFER_IN (+)` is added to company inventory or valuation.
    - When dispatching to `FRANCHISE`, `COMPANY_STORE`, or `WAREHOUSE`: retains the existing `+` to destination ledger behavior.
  - Updated `itemProblem()` to report clearly when a piece was already dispatched to a wholesale buyer.
  - Excluded `WHOLESALE` external buyers from `GET /stock/availability`.
  - Added `is_wholesale` flag on transfer responses and clear notices on the New Dispatch and Delivery Challan detail pages.
- **Files:**
  - `backend/db/schema.sql`
  - `backend/db/lib/schema.js`
  - `backend/src/utils/schemas.js`
  - `backend/src/services/items.js`
  - `backend/src/services/transfers.js`
  - `backend/src/routes/stock.js`
  - `frontend/src/lib/types.ts`
  - `frontend/src/lib/format.ts`
  - `frontend/src/components/ops/types.ts`
  - `frontend/src/components/ui/index.tsx`
  - `frontend/src/app/(app)/transfers/new/page.tsx`
  - `frontend/src/app/(app)/transfers/[id]/page.tsx`

---

### 4. Warehouse Dispatch Scoping & Billing/Return Role Enforcement

- **Previous behavior:** A `WAREHOUSE` user could pass any `from_location_id` (including a franchise) to dispatch stock, and the API did not stop `WAREHOUSE` users from creating POS sales or customer returns at any store.
- **Changes made:**
  - `POST /transfers`: `WAREHOUSE` users may dispatch **only** from their own assigned `location_id` (`403` if another `from_location_id` is sent or if unassigned).
  - `POST /sales`: Enforced `requireRole('ADMIN', 'STORE')`; `STORE` users receive `403` if passing a different `location_id`.
  - `POST /sales/:id/returns`: Enforced `requireRole('ADMIN', 'STORE')`; `STORE` users are already blocked from returning another store's invoice (`403`).
  - `POST /items/scan` and `POST /items/pick`:
    - Blocked `WAREHOUSE` from `SALE` scanning (`403`).
    - Locked `WAREHOUSE` `TRANSFER` / `VENDOR_RETURN` scans and `POST /items/pick` to their own warehouse (`403` on any other location).
    - Locked `STORE` `SALE` scans and `POST /items/pick` to their own store (`403` on any other location).
- **Files:**
  - `backend/src/routes/transfers.js`
  - `backend/src/routes/sales.js`
  - `backend/src/routes/items.js`

---

### 5. Dead Stock Aged From Receipt Date

- **Previous behavior:** Dead-stock queries filtered and calculated age from `items.last_moved_at`, so transferring slow stock to a store reset the clock and hid it from dead-stock alerts.
- **Changes made:**
  - Updated `GET /alerts/dead-stock` and `GET /dashboard` dead-stock KPI to age and filter by `items.received_at`, so transfers never reset the clock and slow stock remains visible through (and beyond) the vendor's exchange deadline.
  - Added `aged_from: 'received_at'`, `exchange_deadline`, and `exchange_days_left` (visible to `ADMIN` / `WAREHOUSE` only) to `/alerts/dead-stock`.
  - Updated `POST /items/pick` FIFO ordering from `last_moved_at ASC` to `received_at ASC`.
  - Updated Dead Stock tab copy ("Received more than X days ago") and added the `Exchange by` column for head office/warehouse.
- **Files:**
  - `backend/src/routes/alerts.js`
  - `backend/src/routes/dashboard.js`
  - `backend/src/routes/items.js`
  - `frontend/src/components/reports/DeadStockTab.tsx`

---

### 6. Locked Fixed Price Slabs & ₹650 Highlight

- **Previous behavior:** Admins could add arbitrary new prices, attempt duplicate slabs, deactivate published slabs, or turn off the ₹650 signature highlight.
- **Changes made:**
  - Added `isPublishedSlab()` and `isHighlightSlab()` helpers backed by the published `SLAB_SEED` list:
    - **Saree (`S`):** ₹650★, ₹850, ₹1250, ₹1550, ₹1950, ₹2550, ₹3250, ₹4050, ₹5050
    - **Churidar (`C`):** ₹650★, ₹750, ₹1150, ₹1550, ₹1950, ₹2250
  - `runBaseSeed()` keeps all published slabs active and keeps `is_highlight = 1` on both ₹650 slabs.
  - `POST /slabs`: Explicitly blocks duplicate `(category_id, price)` (`409`) and rejects any slab outside the published list (`403`).
  - `PUT /slabs/:id`: Blocks deactivating published slabs, activating non-published slabs, turning off highlight on either ₹650 slab, or enabling highlight on non-₹650 slabs (`403`). Display `sort_order` remains editable.
  - Updated Settings UI to remove the "Add a price slab" form and replace active/highlight controls with locked indicators.
- **Files:**
  - `backend/db/lib/baseSeed.js`
  - `backend/src/routes/slabs.js`
  - `frontend/src/app/(app)/settings/page.tsx`

---

### 7. Exact Paise-Reconciled Credit Notes

- **Previous behavior:** Return line amounts were rounded to paise individually while the credit note total used `Math.round()`, causing mismatches (e.g., a ₹650 item with a ₹0.50 discount issuing a ₹650 note, or note totals differing from summed return lines).
- **Changes made:**
  - Added `allocatePaidAmountsPaise(allItems, netAmount)` using deterministic largest-remainder integer-paise allocation across **all** items on the invoice (tie-broken by `sale_item.id` ascending).
  - Guarantees `sum(all paid_amount_paise) === net_paise` regardless of return order, and `sale_returns.total_amount === credit_notes.amount === sum(sale_return_items.amount)`.
    - Example 1: ₹650 item with ₹0.50 discount → **₹649.50** credit note.
    - Example 2: Three ₹650 items with ₹100 discount (₹1,850 net) → **₹616.67**, **₹616.67**, **₹616.66** (total **₹1,850.00** exactly).
  - Updated the Return Items modal preview in the frontend to mirror the exact paise allocation formula instead of `Math.round`.
- **Files:**
  - `backend/src/services/sales.js`
  - `frontend/src/app/(app)/sales/[id]/page.tsx`

---

## Detailed Security Changes

### 8. Secrets, Admin Password & Demo User Guardrails

- **Previous behavior:** Placeholder values were used for `JWT_SECRET` and `INVOICE_LINK_SECRET`, `Admin@123` was hardcoded as the fallback seed password and documented in `.env.example`/README/API contract, and `Password@123` was hardcoded in `seed-demo.js`.
- **Changes made:**
  - Removed hardcoded defaults for `JWT_SECRET`, `INVOICE_LINK_SECRET`, and `SEED_ADMIN_PASSWORD` in `config.js`.
  - Added `isPlaceholderSecret()` (checks empty, `< 32` chars, or placeholder keywords) and `validateProductionConfig()`, called at server startup (`server.js`). In `NODE_ENV=production`, the API **refuses to start** if:
    - `DB_MODE=local`
    - `JWT_SECRET` or `INVOICE_LINK_SECRET` is missing, weak, or a placeholder
    - `JWT_SECRET === INVOICE_LINK_SECRET`
    - `CORS_ORIGIN` contains `*`
  - Updated `baseSeed.js` to require a strong `SEED_ADMIN_PASSWORD` from `.env` and reject known weak passwords.
  - Updated `seed-demo.js` to refuse execution in production (and on non-local MySQL unless `ALLOW_DEMO_SEED=1`), and to use `DEMO_USER_PASSWORD` or generate a random per-run password instead of `Password@123`.
  - Rotated local `backend/.env` `JWT_SECRET` and `INVOICE_LINK_SECRET` to fresh 64-character random hex strings, set `WHATSAPP_TEMPLATE_NAME=bourani_invoice_pdf`, and cleared `SEED_ADMIN_PASSWORD`.
  - Removed published credentials from `.env.example`, `.env.local.example`, `README.md`, `backend/README.md`, and `docs/API_CONTRACT.md`.
- **Files:**
  - `backend/src/config.js`
  - `backend/src/server.js`
  - `backend/src/app.js`
  - `backend/db/lib/baseSeed.js`
  - `backend/db/seed-demo.js`
  - `backend/.env`, `backend/.env.example`, `backend/.env.local.example`
  - `README.md`, `backend/README.md`, `docs/API_CONTRACT.md`

---

### 9. Expiring Public Invoice Links & Placeholder Secret Refusal

- **Previous behavior:** Public invoice PDF links never expired, carried only a truncated 16-char signature, and served even if the signing secret was a placeholder.
- **Changes made:**
  - Updated token format to `base64url("${saleId}.${expUnix}") + "." + full 256-bit HMAC-SHA256 base64url`.
  - Added configurable expiry (`INVOICE_LINK_TTL_DAYS`, default `7` days, max `30` days).
  - Updated `verifyInvoiceTokenDetailed()` and `GET /public/invoices/:file`:
    - Returns **HTTP 503** if `INVOICE_LINK_SECRET` is missing or a placeholder.
    - Returns **HTTP 410** if the token has expired.
    - Returns **HTTP 404** if invalid or tampered.
    - Sets `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
    - Applies persistent DB rate limiting (`60 / 5 min` per IP).
- **Files:**
  - `backend/src/config.js`
  - `backend/src/services/share.js`
  - `backend/src/routes/public.js`

---

### 10. HttpOnly Session Cookies, Server-Side Revocation, Strong Passwords & Shared Rate Limiter

- **Previous behavior:** Stateless 12h JWTs stored in `localStorage` (readable by XSS, unrevocable on logout), in-memory login throttling (reset on restart and bypassable via spoofed forwarded IP), and 6-character minimum passwords.
- **Changes made:**
  - **Revocable server-side sessions (`user_sessions` table):** Opaque 32-byte random tokens stored as SHA-256 hashes with `expires_at`, `revoked_at`, `ip`, and `user_agent`.
  - **HttpOnly session cookies:** `POST /auth/login` sets `bourani_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in production). Browser client no longer touches `localStorage`.
  - **Immediate revocation:** Added `POST /auth/logout` (revokes current session & clears cookie) and `POST /auth/logout-all`. Changing a password revokes all other sessions for that user. Deactivating a user or resetting their password via `PUT /users/:id` revokes all their sessions immediately.
  - **Persistent shared rate limiter (`auth_rate_limits` table):** Created `backend/src/middleware/rateLimit.js`. Login throttles **both** by IP (`20 / 15 min`) and by normalized email (`10 / 15 min`), surviving API restarts and multi-process deployments. Configurable `TRUST_PROXY`.
  - **Stronger password rule:** Created `backend/src/utils/passwords.js` enforcing **10+ characters** with uppercase, lowercase, a digit, and a special character, rejecting known weak/published passwords, and increasing `bcrypt` cost to `12`. Applied to backend routes and frontend modals.
  - **Frontend auth refactor:** Removed `tokenStore` / `localStorage` from `api.ts`; all API requests and authenticated file downloads now pass `credentials: 'include'`.
- **Files:**
  - `backend/db/schema.sql`
  - `backend/src/middleware/rateLimit.js`
  - `backend/src/middleware/auth.js`
  - `backend/src/routes/auth.js`
  - `backend/src/routes/users.js`
  - `backend/src/utils/passwords.js`
  - `frontend/src/lib/api.ts`
  - `frontend/src/lib/auth.tsx`
  - `frontend/src/components/layout/ChangePasswordModal.tsx`
  - `frontend/src/app/(app)/users/page.tsx`

---

### 11. Branch, Customer, Supplier & Franchise-Owner Isolation for `STORE` Users

- **Previous behavior:** Any `STORE` user could look up any branch's barcode (seeing customer name/phone, vendor, PO invoice, and exchange date), receive every branch owner's contact details/GSTIN/address from `/locations` and `/meta`, and view vendor names/phones in dead-stock and exchange alerts.
- **Changes made:**
  - Added `mapLocationPublic()` (exposes only `id, code, name, type, city, is_active`) and applied it in `GET /locations`, `GET /meta`, and `GET /transfers/:id` for other branches when requested by a `STORE` user.
  - Added `mapItemForStore()` (strips `vendor_id`, `vendor_name`, `purchase_id`, `purchase_no`) and applied it in `GET /items/search`, `POST /items/scan`, `POST /items/pick`, and `GET /stock/items` for `STORE` users.
  - Updated `GET /items/lookup/:code`:
    - If a `STORE` user looks up a piece at another branch, returns **only** `cross_branch: true` with price-slab availability counts (`availability_by_branch`)—no serial/barcode, customer, vendor, purchase, exchange date, or history.
    - If the piece is at their own store, hides vendor/PO/cost/exchange date and filters `history` strictly to events at their own store (omitting `PURCHASED`, `RETURNED_TO_VENDOR`, and other branches' events).
  - Updated `GET /alerts/dead-stock` and `GET /alerts/vendor-exchange` to omit `vendor_id`, `vendor_name`, `vendor_phone`, `purchase_id`, `purchase_no`, and `cost_value` for `STORE` users (and avoid grouping dead stock by vendor for stores).
  - Updated `itemProblem()` to suppress cross-branch invoice numbers and location names for `STORE` users.
  - Updated lookup, dead-stock, and vendor-exchange frontend screens to render these scoped responses cleanly.
- **Files:**
  - `backend/src/utils/mappers.js`
  - `backend/src/services/items.js`
  - `backend/src/services/transfers.js`
  - `backend/src/routes/locations.js`
  - `backend/src/routes/meta.js`
  - `backend/src/routes/items.js`
  - `backend/src/routes/stock.js`
  - `backend/src/routes/alerts.js`
  - `frontend/src/lib/types.ts`
  - `frontend/src/lib/insights.ts`
  - `frontend/src/app/(app)/inventory/lookup/page.tsx`
  - `frontend/src/components/reports/DeadStockTab.tsx`
  - `frontend/src/components/reports/VendorExchangeTab.tsx`

---

### 12. Credit Notes: Longer Codes, Throttled Lookup, Minimal Counter View, Customer Binding & Cross-Store Ledger

- **Previous behavior:** Short codes (`CN` + date + 4 chars), unthrottled lookup exposing customer phone/name/amount/branch to any logged-in user, no customer check at redemption, and no record of which store honoured a cross-store voucher.
- **Changes made:**
  - Increased random code suffix from **4 characters to 12 characters** (~60 bits of entropy, `CN<YYMMDD><12 chars>`).
  - Added `credit_note_redemptions` ledger table (`credit_note_id`, `sale_id`, `issued_location_id`, `redeemed_location_id`, `amount`, `status`, `created_at`, `reversed_at`) plus `redeemed_location_id` and `redeemed_at` on `credit_notes`.
  - Added explicit `credit_note_cross_store_allowed` setting (default enabled network-wide with full cross-store ledger tracking; toggleable to `false` in Settings to restrict notes strictly to the issuing store).
  - Enforced **customer phone binding** in `createSale()`: when a credit note has a customer phone, the redeeming bill must provide that exact matching 10-digit mobile number.
  - Marked matching `credit_note_redemptions` rows `REVERSED` on `cancelSale()`.
  - Applied DB-backed rate limiting on `GET /credit-notes/:code` (`20 / 5 min` per user, `40 / 5 min` per IP).
  - Restricted `STORE` responses from `GET /credit-notes/:code` to **only** `{ code, status, balance, expires_at, same_store, cross_store_allowed, customer_verification_required }`.
  - Scoped `GET /credit-notes` for `STORE` users to notes issued at or redeemed at their store, masking customer PII on cross-store redemptions.
  - Returned `redemptions` history on `GET /credit-notes/:code` (HO/warehouse) and `credit_note_redemptions` on `GET /ledger/locations/:id`.
  - Updated POS to stop auto-filling customer PII from credit-note lookup and added an **Honoured at** column on the Credit Notes page.
- **Files:**
  - `backend/db/schema.sql`
  - `backend/db/lib/schema.js`
  - `backend/src/services/sales.js`
  - `backend/src/services/settings.js`
  - `backend/src/routes/settings.js`
  - `backend/src/routes/creditNotes.js`
  - `backend/src/routes/ledger.js`
  - `frontend/src/lib/types.ts`
  - `frontend/src/lib/insights.ts`
  - `frontend/src/app/(app)/pos/page.tsx`
  - `frontend/src/app/(app)/credit-notes/page.tsx`
  - `frontend/src/app/(app)/settings/page.tsx`

---

### 13. Store Dashboard Hides Central Warehouse Piece Count

- **Previous behavior:** `GET /dashboard` always queried and returned `warehouse_stock_qty` across all warehouses even for `STORE` users (only cost was hidden).
- **Changes made:**
  - Skipped the warehouse aggregate query when `req.user.role === 'STORE'` and returned `warehouse_stock_qty: null` and `warehouse_stock_value_cost: null`. Store dashboards show only that store's stock (`stock_qty`, `stock_value_mrp`); network quantities stay on `/availability`.
- **Files:**
  - `backend/src/routes/dashboard.js`
  - `frontend/src/lib/insights.ts`

---

## Database Schema & Migration Summary

All upgrades are included in `backend/db/schema.sql` and applied idempotently on existing databases by `ensureMigrations()` in `backend/db/lib/schema.js`:

- **`items.status`**: added `'WHOLESALE_DISPATCHED'` ENUM value.
- **`vendor_returns`**: added `exchange_status`, `replacement_purchase_id`, `received_at`, `received_by`.
- **`credit_notes`**: added `redeemed_location_id`, `redeemed_at`.
- **New table `credit_note_redemptions`**: tracks issuing store, honouring/redeeming store, sale reference, amount, and reversal status.
- **New table `user_sessions`**: stores SHA-256 hashes of opaque session tokens for server-side revocation.
- **New table `auth_rate_limits`**: shared persistent rate-limit buckets across restarts and processes.
- **New setting `credit_note_cross_store_allowed`**: explicit policy toggle (`'1'` default allowed, `'0'` issuing store only).

---

## New & Updated Environment Variables

| Variable | Purpose | Notes |
|---|---|---|
| `JWT_SECRET` | Auth secret validation | Required `>= 32` random chars in prod; local `.env` rotated |
| `INVOICE_LINK_SECRET` | Signing key for expiring invoice PDFs | Must be separate from `JWT_SECRET`, `>= 32` random chars; local `.env` rotated |
| `INVOICE_LINK_TTL_DAYS` | Public invoice link lifetime | Default `7` days (max `30`) |
| `SESSION_COOKIE_NAME` | HttpOnly cookie name | Default `bourani_session` |
| `SESSION_TTL_HOURS` | Session duration | Default `12` hours |
| `COOKIE_SECURE` | HTTPS-only cookie flag | `true` in production, `false` for local HTTP |
| `COOKIE_SAMESITE` | Cookie SameSite policy | Default `lax` |
| `TRUST_PROXY` | Express proxy trust config | Default `1` (behind single nginx proxy) |
| `WHATSAPP_TOKEN` | Meta Cloud API bearer token | Required for live auto-send |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp phone number ID | Required for live auto-send |
| `WHATSAPP_TEMPLATE_NAME` | Approved utility template name | Defaults to `bourani_invoice_pdf` (DOCUMENT header) |
| `WHATSAPP_TEMPLATE_LANG` | Template language code | Default `en` |
| `SEED_ADMIN_PASSWORD` | Initial admin password | Required strong password on first seed; no default |

---

## Verification Performed

1. **Backend syntax validation (`node --check`)**: Passed for all modified and newly created backend files.
2. **Backend module load**: `backend/src/app.js` imports cleanly without errors.
3. **Unit checks** (Node assertions):
   - Exact paise credit-note allocation (`₹650` w/ `₹0.50` discount → `₹649.50`; `₹1,850` across 3×`₹650` → `₹616.67 + ₹616.67 + ₹616.66 = ₹1,850.00`).
   - Published fixed slab list & ₹650 highlight lock helpers.
   - Expiring invoice token signing, verification, tamper rejection, expiry detection, and placeholder-secret refusal (`unconfigured`).
   - Password strength policy (rejects short/common/weak passwords, accepts strong passwords).
4. **Frontend type checking (`npm --prefix frontend run typecheck`)**: Passed with 0 TypeScript errors.
5. **Reference audit**: Scanned source/docs for leftover `bourani_token`, `Admin@123`, `Password@123`, and dead-stock `last_moved_at` references; updated root `README.md` and `docs/API_CONTRACT.md` accordingly.

---

## Pre-Deployment / Operational Checklist

- [ ] Configure live Meta `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and confirm an approved utility template with a `DOCUMENT` header matching `WHATSAPP_TEMPLATE_NAME`.
- [ ] Run `npm run migrate` against the target MySQL database so new columns/tables (`user_sessions`, `auth_rate_limits`, `credit_note_redemptions`, `WHOLESALE_DISPATCHED`, `vendor_returns.exchange_status`) are applied.
- [ ] Rotate any previously seeded local accounts in `backend/local-data/users.json` (or run `npm run local:reset` after setting a strong `SEED_ADMIN_PASSWORD` in `backend/.env`).
- [ ] Set production `NODE_ENV=production`, `DB_MODE=mysql`, `COOKIE_SECURE=true`, explicit `CORS_ORIGIN` (not `*`), and unique 64-char random `JWT_SECRET` and `INVOICE_LINK_SECRET` values.
- [ ] Update `backend/test/e2e.mjs` to authenticate via cookies and non-hardcoded test credentials before running it against a dev database.
