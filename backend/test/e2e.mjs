// End-to-end API test for Bourani ERP (needs: migrate + seed + seed:demo, API running).
// Usage: npm run test:e2e   or   node test/e2e.mjs http://localhost:4000/api
// NOTE: creates test records (vendor 'E2E Test Weavers', location FR09, user e2e.cashier@bourani.com) — run against a dev/demo database only, and only once per fresh database.
const BASE = process.argv[2] || 'http://localhost:4000/api';
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; failures.push(name); console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}

async function call(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, ct };
}
const get = (p, t) => call('GET', p, t);
const post = (p, t, b) => call('POST', p, t, b ?? {});
const put = (p, t, b) => call('PUT', p, t, b ?? {});

async function login(email, password) {
  const r = await post('/auth/login', null, { email, password });
  return r;
}

const sec = (s) => console.log(`\n== ${s}`);

(async () => {
  sec('Auth');
  const bad = await login('admin@bourani.com', 'wrong');
  ok(bad.status === 401, 'wrong password → 401', bad);
  const A = (await login('admin@bourani.com', 'Admin@123')).data;
  const W = (await login('warehouse@bourani.com', 'Password@123')).data;
  const S = (await login('store.a@bourani.com', 'Password@123')).data;
  const SB = (await login('store.b@bourani.com', 'Password@123')).data;
  ok(A.token && A.user.role === 'ADMIN', 'admin login');
  ok(W.token && W.user.role === 'WAREHOUSE', 'warehouse login');
  ok(S.token && S.user.role === 'STORE' && S.user.location_id, 'store A login', S.user);
  const a = A.token, w = W.token, s = S.token, sb = SB.token;
  const me = await get('/auth/me', s);
  ok(me.status === 200 && me.data.location_name, '/auth/me returns location', me.data);

  sec('Meta & settings');
  const meta = (await get('/meta', s)).data;
  ok(meta.slabs.length === 15, '15 price slabs seeded', meta.slabs.length);
  const hl = meta.slabs.filter((x) => x.is_highlight);
  ok(hl.length === 2 && hl.every((x) => x.price === 650), 'two ₹650 highlight slabs', hl);
  ok(meta.slabs[0].label && /₹/.test(meta.slabs[0].label), 'slab label has ₹', meta.slabs[0].label);
  const wh = meta.locations.find((l) => l.type === 'WAREHOUSE');
  const fr01 = meta.locations.find((l) => l.code === 'FR01');
  const fr02 = meta.locations.find((l) => l.code === 'FR02');
  ok(wh && fr01 && fr02, 'locations present');
  ok(S.user.location_id === fr01.id, 'store A belongs to FR01');
  const st = await get('/settings', a);
  ok(st.status === 200 && st.data.dead_stock_days === 90 && typeof st.data.whatsapp_enabled === 'boolean', 'GET /settings', st.data);
  const st2 = await put('/settings', a, { company_phone: '9800000000' });
  ok(st2.status === 200 && st2.data.company_phone === '9800000000', 'PUT /settings');
  ok((await get('/settings', s)).status === 403, 'store cannot read settings');

  const saree650 = meta.slabs.find((x) => x.category_code === 'S' && x.price === 650);
  const saree1550 = meta.slabs.find((x) => x.category_code === 'S' && x.price === 1550);
  const chur650 = meta.slabs.find((x) => x.category_code === 'C' && x.price === 650);

  sec('Read endpoints (all roles)');
  for (const [p, t, label] of [
    ['/dashboard', a, 'admin'], ['/dashboard', s, 'store'], ['/dashboard?location_id=' + fr02.id, a, 'admin filtered'],
    ['/stock/summary', a, ''], ['/stock/summary', s, 'store'], ['/stock/availability', s, 'store'],
    ['/stock/items?page=1', a, ''], ['/ledger/locations', a, ''], ['/ledger/locations', s, 'store'],
    ['/ledger/locations/' + fr01.id, a, ''], ['/reports/valuation', a, ''], ['/reports/collections', a, ''],
    ['/reports/collections', s, 'store'], ['/reports/slab-sales', a, ''], ['/alerts/dead-stock', a, ''],
    ['/alerts/dead-stock?days=1', a, 'days=1'], ['/alerts/vendor-exchange', a, ''], ['/alerts/vendor-exchange?within=365', a, 'within=365'],
    ['/vendors', w, ''], ['/purchases', w, ''], ['/transfers', a, ''], ['/transfers', s, 'store'],
    ['/sales', a, ''], ['/sales', s, 'store'], ['/credit-notes', a, ''], ['/vendor-returns', w, ''],
    ['/users', a, ''], ['/locations', a, ''], ['/slabs', a, ''],
  ]) {
    const r = await get(p, t);
    ok(r.status === 200, `GET ${p} ${label}`, r.data);
  }

  const dash = (await get('/dashboard', a)).data;
  ok(dash.sales_trend?.length === 14, 'dashboard 14-day trend', dash.sales_trend?.length);
  ok(dash.kpis && typeof dash.kpis.highlight.in_stock === 'number', 'dashboard highlight KPI', dash.kpis);
  ok(dash.recent_sales?.length > 0, 'dashboard recent sales');
  const sdash = (await get('/dashboard', s)).data;
  ok(!sdash.top_locations || sdash.top_locations.length === 0, 'store dashboard has no top_locations');

  const ssum = (await get('/stock/summary?location_id=' + fr02.id, s)).data;
  ok(ssum.location_id === fr01.id, 'store forced to own location in stock summary', ssum.location_id);
  ok(ssum.totals.stock_value_cost === null, 'store gets null cost values', ssum.totals);

  const avail = (await get('/stock/availability', s)).data;
  ok(avail.locations.length >= 4 && avail.slabs.length === 15, 'availability matrix shape');

  const ledger = (await get('/ledger/locations', a)).data;
  const lfr = ledger.find((l) => l.location_id === fr01.id);
  ok(lfr && lfr.received - lfr.sold + lfr.returned_by_customer - lfr.returned_to_vendor - lfr.dispatched >= 0, 'ledger FR01 row', lfr);

  const coll = (await get('/reports/collections?from=2026-01-01&to=2026-12-31', a)).data;
  const sumModes = coll.totals.CASH + coll.totals.UPI + coll.totals.CARD + coll.totals.CREDIT_NOTE;
  ok(Math.abs(sumModes - coll.totals.net) < 1, 'collections modes sum to net', coll.totals);

  sec('Permissions');
  ok((await get('/users', s)).status === 403, 'store cannot list users');
  ok((await get('/purchases', s)).status === 403, 'store cannot list purchases');
  ok((await post('/transfers', s, { to_location_id: fr02.id, codes: ['1'] })).status === 403, 'store cannot create transfer');
  ok((await get('/users', w)).status === 403, 'warehouse cannot list users');
  ok((await get('/meta')).status === 401, 'no token → 401');

  sec('Vendor + Stock-in (purchase)');
  const v = await post('/vendors', w, { name: 'E2E Test Weavers', phone: '9876543210', city: 'Surat', exchange_window_days: 30 });
  ok(v.status === 201 || v.status === 200, 'create vendor', v.data);
  const vendorId = v.data.id;
  ok(/^V\d{4}$/.test(v.data.code), 'vendor auto code', v.data.code);
  const v2 = await put(`/vendors/${vendorId}`, w, { contact_person: 'Ravi', gstin: null });
  ok(v2.status === 200 && v2.data.contact_person === 'Ravi', 'update vendor (null field ok)', v2.data);

  const pur = await post('/purchases', w, {
    vendor_id: vendorId, vendor_invoice_no: 'INV-E2E-1', invoice_date: '2026-12-18',
    lines: [
      { price_slab_id: saree650.id, qty: 6, unit_cost: 380, design_ref: 'D-650', color: 'Red' },
      { price_slab_id: saree1550.id, qty: 3, unit_cost: 900 },
      { price_slab_id: chur650.id, qty: 2, unit_cost: 350 },
    ],
  });
  ok(pur.status === 201 || pur.status === 200, 'create purchase', pur.data);
  const P = pur.data;
  ok(P.total_qty === 11 && P.lines.length === 3, 'purchase totals', { q: P.total_qty, l: P.lines?.length });
  ok(P.total_mrp === 6 * 650 + 3 * 1550 + 2 * 650, 'purchase MRP total', P.total_mrp);
  ok(/^PO\/\d{4}\/\d{5}$/.test(P.purchase_no), 'purchase number format', P.purchase_no);
  ok(P.status_counts?.IN_STOCK === 11, 'all pieces IN_STOCK', P.status_counts);

  const labels = (await get(`/purchases/${P.id}/labels`, w)).data;
  ok(labels.labels.length === 11, '11 labels', labels.labels.length);
  const L = labels.labels;
  ok(/^S0650\d{7}$/.test(L[0].barcode), 'barcode format S0650+serial', L[0].barcode);
  ok(Number(L[0].barcode.slice(-7)) === L[0].serial, 'barcode ends with serial');
  const lineLabels = (await get(`/purchases/${P.id}/labels?line_id=${P.lines[1].id}`, w)).data;
  ok(lineLabels.labels.length === 3, 'labels filtered by line');
  ok((await post(`/purchases/${P.id}/labels/printed`, w, {})).status === 200, 'mark labels printed');

  sec('Barcode lookup / manual entry');
  const s650 = L.filter((x) => x.price === 650 && x.category_name === 'Saree');
  const byBarcode = await get(`/items/lookup/${s650[0].barcode.toLowerCase()}`, w);
  ok(byBarcode.status === 200 && byBarcode.data.vendor?.name === 'E2E Test Weavers', 'lookup by barcode (lowercase) shows vendor', byBarcode.data);
  ok(byBarcode.data.exchange_days_left >= 29, 'exchange days left', byBarcode.data.exchange_days_left);
  const bySerial = await get(`/items/lookup/${s650[0].serial}`, w);
  ok(bySerial.status === 200 && bySerial.data.id === byBarcode.data.id, 'lookup by short serial');
  const byHash = await get(`/items/lookup/${encodeURIComponent('#' + s650[0].serial)}`, w);
  ok(byHash.status === 200, 'lookup by #serial');
  ok((await get('/items/lookup/S06509999999', w)).status === 404, 'unknown code → 404');
  const storeLookup = await get(`/items/lookup/${s650[0].serial}`, s);
  ok(storeLookup.status === 200 && storeLookup.data.unit_cost === null && storeLookup.data.vendor === null, 'store lookup hides cost & vendor', storeLookup.data);
  const search = (await get(`/items/search?q=${String(s650[0].serial).slice(0, 3)}&location_id=${wh.id}`, w)).data;
  ok(Array.isArray(search) && search.length > 0, 'search autocomplete', search.length);
  const searchAll = (await get(`/items/search?q=${s650[0].barcode.slice(0, 8)}&status=ALL`, w)).data;
  ok(Array.isArray(searchAll), 'search status=ALL');

  sec('Dispatch: warehouse → FR01 (scan + pick)');
  const before = (await get('/stock/summary?location_id=' + fr01.id, a)).data;
  const scanT = await post('/items/scan', w, { code: String(s650[0].serial), purpose: 'TRANSFER', location_id: wh.id });
  ok(scanT.status === 200 && scanT.data.id, 'scan for transfer', scanT.data);
  const scanWrong = await post('/items/scan', w, { code: s650[0].barcode, purpose: 'TRANSFER', location_id: fr01.id });
  ok(scanWrong.status === 400 && /not at|is at/i.test(scanWrong.data.error), 'scan rejects item at another location', scanWrong.data);
  const picked = await post('/items/pick', w, { location_id: wh.id, price_slab_id: saree1550.id, qty: 2, exclude_ids: [] });
  ok(picked.status === 200 && picked.data.length === 2, 'FIFO pick 2 × ₹1550', picked.data);
  const tooMany = await post('/items/pick', w, { location_id: wh.id, price_slab_id: saree1550.id, qty: 99999 });
  ok(tooMany.status === 400, 'pick more than available → 400', tooMany.data);
  const dupT = await post('/transfers', w, { to_location_id: fr01.id, codes: [s650[0].barcode, String(s650[0].serial)] });
  ok(dupT.status === 400, 'duplicate item in transfer rejected', dupT.data);
  const tr = await post('/transfers', w, {
    to_location_id: fr01.id,
    codes: s650.slice(0, 4).map((x) => x.barcode),
    item_ids: picked.data.map((x) => x.id),
    vehicle_no: 'WB01AB1234',
  });
  ok(tr.status === 201 || tr.status === 200, 'create transfer', tr.data);
  ok(tr.data.total_qty === 6 && /^CH\/\d{4}\/\d{5}$/.test(tr.data.challan_no), 'challan qty & number', { q: tr.data.total_qty, n: tr.data.challan_no });
  ok(tr.data.slab_summary?.length === 2 && tr.data.items?.length === 6, 'challan slab summary + items');
  const after = (await get('/stock/summary?location_id=' + fr01.id, a)).data;
  ok(after.totals.in_stock === before.totals.in_stock + 6, 'FR01 stock +6 (Plus system)', { b: before.totals.in_stock, a: after.totals.in_stock });
  ok((await get(`/transfers/${tr.data.id}`, s)).status === 200, 'store A can view incoming challan');
  ok((await get(`/transfers/${tr.data.id}`, sb)).status === 403 || (await get(`/transfers/${tr.data.id}`, sb)).status === 404, 'store B cannot view FR01 challan');
  const resend = await post('/transfers', w, { to_location_id: fr02.id, codes: [s650[0].barcode] });
  ok(resend.status === 400, 'cannot dispatch item already at FR01', resend.data);

  sec('POS sale at FR01 (Minus system)');
  const ssBefore = (await get('/stock/summary', s)).data;
  const scanS = await post('/items/scan', s, { code: String(s650[0].serial), purpose: 'SALE' });
  ok(scanS.status === 200, 'store scans item for sale', scanS.data);
  const scanOther = await post('/items/scan', sb, { code: String(s650[0].serial), purpose: 'SALE' });
  ok(scanOther.status === 400, 'store B cannot sell FR01 item', scanOther.data);
  const gross = 650 * 3 + 1550;
  const mismatch = await post('/sales', s, { codes: s650.slice(0, 3).map((x) => x.barcode).concat([picked.data[0].barcode]), discount_amount: 100, payments: [{ mode: 'CASH', amount: 10 }] });
  ok(mismatch.status === 400 && /Payments total/.test(mismatch.data.error), 'payment mismatch rejected', mismatch.data);
  const sale = await post('/sales', s, {
    codes: s650.slice(0, 3).map((x) => String(x.serial)).concat([picked.data[0].barcode]),
    customer_name: 'Priya Sharma', customer_phone: '+91 98300 12345', discount_amount: 100,
    payments: [{ mode: 'CASH', amount: 1000 }, { mode: 'UPI', amount: gross - 100 - 1000, reference: 'UPI123' }],
  });
  ok(sale.status === 201 || sale.status === 200, 'create sale (split cash+UPI, discount)', sale.data);
  const SALE = sale.data;
  ok(SALE.net_amount === gross - 100 && SALE.gross_amount === gross, 'sale amounts', { g: SALE.gross_amount, n: SALE.net_amount });
  ok(/^FR01\/\d{2}-\d{2}\/\d{6}$/.test(SALE.invoice_no), 'invoice no per store & FY', SALE.invoice_no);
  ok(SALE.customer_phone === '9830012345', 'phone normalised', SALE.customer_phone);
  ok(SALE.share?.public_url && SALE.share?.whatsapp_link?.startsWith('https://wa.me/919830012345'), 'share links', SALE.share);
  const ssAfter = (await get('/stock/summary', s)).data;
  ok(ssAfter.totals.in_stock === ssBefore.totals.in_stock - 4, 'FR01 stock −4 after sale', { b: ssBefore.totals.in_stock, a: ssAfter.totals.in_stock });
  const resell = await post('/sales', s, { codes: [s650[0].barcode], payments: [{ mode: 'CASH', amount: 650 }] });
  ok(resell.status === 400 && /SOLD/i.test(resell.data.error), 'cannot sell a SOLD item', resell.data);
  const pdf = await get(`/sales/${SALE.id}/pdf`, s);
  ok(pdf.status === 200 && pdf.ct.includes('pdf') && pdf.data.byteLength > 1000, 'invoice PDF (auth)', { s: pdf.status, ct: pdf.ct });
  const pubPath = SALE.share.public_url.replace(/^.*\/api/, '');
  const pub = await get(pubPath, null);
  ok(pub.status === 200 && pub.ct.includes('pdf'), 'public invoice PDF link', pub.status);
  ok((await get(pubPath.replace(/\.[^.]+\.pdf$/, '.AAAAAAAAAAAAAAAA.pdf'), null)).status === 404, 'tampered public link → 404');
  const wa = await post(`/sales/${SALE.id}/whatsapp`, s, {});
  ok(wa.status === 200 && wa.data.sent === false && wa.data.whatsapp_link, 'WhatsApp fallback link', wa.data);
  const saleList = (await get('/sales?q=Priya', s)).data;
  ok(saleList.data.some((x) => x.id === SALE.id) && saleList.summary, 'sales list search + summary', saleList.summary);
  ok((await get(`/sales/${SALE.id}`, sb)).status !== 200, 'store B cannot view FR01 invoice');

  sec('Customer return → credit note → redeem');
  const sd = (await get(`/sales/${SALE.id}`, s)).data;
  const retItem = sd.items.find((i) => i.price === 650);
  const ret = await post(`/sales/${SALE.id}/returns`, s, { sale_item_ids: [retItem.id], reason: 'Colour exchange' });
  ok(ret.status === 201 || ret.status === 200, 'customer return', ret.data);
  const CN = ret.data.credit_note;
  const expectCn = Math.round(650 * (SALE.net_amount / SALE.gross_amount));
  ok(CN && CN.amount === expectCn && CN.status === 'ACTIVE', 'credit note amount (discount-proportional)', { got: CN?.amount, expectCn });
  ok(/^CN\d{6}[A-Z0-9]{4}$/.test(CN.code), 'credit note code format', CN.code);
  const again = await post(`/sales/${SALE.id}/returns`, s, { sale_item_ids: [retItem.id] });
  ok(again.status === 400, 'cannot return same item twice', again.data);
  const lk = (await get(`/items/lookup/${retItem.barcode}`, a)).data;
  ok(lk.status === 'IN_STOCK' && lk.location_id === fr01.id, 'returned item back in FR01 stock', lk.status);
  ok(lk.history.some((h) => h.event === 'RETURNED_BY_CUSTOMER') && lk.history.some((h) => h.event === 'SOLD') && lk.history.some((h) => h.event === 'TRANSFERRED') && lk.history.some((h) => h.event === 'PURCHASED'), 'item history timeline complete', lk.history.map((h) => h.event));
  const cnGet = await get(`/credit-notes/${CN.code}`, sb);
  ok(cnGet.status === 200 && cnGet.data.balance === CN.amount, 'credit note visible at another store', cnGet.data);

  // Redeem at FR01 against a ₹650 item (the returned piece), pay remainder by card
  const redeem = await post('/sales', s, {
    codes: [retItem.barcode], customer_phone: '9830012345',
    payments: [{ mode: 'CREDIT_NOTE', amount: CN.amount, credit_note_code: CN.code.toLowerCase() }, { mode: 'CARD', amount: 650 - CN.amount }],
  });
  ok(redeem.status === 201 || redeem.status === 200, 'sale redeeming credit note', redeem.data);
  const cnAfter = (await get(`/credit-notes/${CN.code}`, s)).data;
  ok(cnAfter.balance === 0 && cnAfter.status === 'REDEEMED', 'credit note fully redeemed', cnAfter);
  const reuse = await post('/sales', s, { item_ids: [], codes: [s650[3].barcode], payments: [{ mode: 'CREDIT_NOTE', amount: 650, credit_note_code: CN.code }] });
  ok(reuse.status === 400, 'redeemed credit note cannot be reused', reuse.data);

  sec('Cancel sale (admin) restores stock + credit note');
  ok((await post(`/sales/${redeem.data.id}/cancel`, s, { reason: 'x' })).status === 403, 'store cannot cancel');
  const cancel = await post(`/sales/${redeem.data.id}/cancel`, a, { reason: 'Billing mistake' });
  ok(cancel.status === 200 && cancel.data.status === 'CANCELLED', 'admin cancels sale', cancel.data);
  const cnRestored = (await get(`/credit-notes/${CN.code}`, s)).data;
  ok(cnRestored.balance === CN.amount && cnRestored.status === 'ACTIVE', 'credit note balance restored', cnRestored);
  const lk2 = (await get(`/items/lookup/${retItem.barcode}`, a)).data;
  ok(lk2.status === 'IN_STOCK', 'cancelled sale item back in stock');
  ok((await post(`/sales/${SALE.id}/cancel`, a, { reason: 'x' })).status === 400, 'cannot cancel sale with returns');

  sec('Vendor exchange');
  const whItem = L.find((x) => x.price === 650 && x.category_name === 'Churidar');
  const otherVendorItem = (await get(`/stock/items?location_id=${wh.id}&status=IN_STOCK&page=1&pageSize=200`, w)).data.data.find((i) => i.vendor_id !== vendorId);
  const vrScan = await post('/items/scan', w, { code: whItem.barcode, purpose: 'VENDOR_RETURN' });
  ok(vrScan.status === 200 && vrScan.data.vendor_name === 'E2E Test Weavers', 'scan for vendor return shows vendor', vrScan.data);
  const vrMixed = await post('/vendor-returns', w, { vendor_id: vendorId, type: 'EXCHANGE', codes: [whItem.barcode, otherVendorItem.barcode] });
  ok(vrMixed.status === 400, 'mixed-vendor return rejected', vrMixed.data);
  const vr = await post('/vendor-returns', w, { vendor_id: vendorId, type: 'EXCHANGE', codes: [whItem.barcode], notes: 'Defect' });
  ok(vr.status === 201 || vr.status === 200, 'create vendor exchange', vr.data);
  ok(/^VR\/\d{4}\/\d{5}$/.test(vr.data.return_no) && vr.data.items?.length === 1, 'vendor return number + items', vr.data.return_no);
  const lk3 = (await get(`/items/lookup/${whItem.barcode}`, a)).data;
  ok(lk3.status === 'RETURNED_TO_VENDOR', 'item marked RETURNED_TO_VENDOR');
  const vd = (await get(`/vendors/${vendorId}`, w)).data;
  ok(vd.stats.total_purchased === 11 && vd.stats.returned === 1 && vd.stats.sold === 2, 'vendor stats (1 of 4 billed pieces was FIFO-picked from another vendor)', vd.stats);

  sec('Admin adjust, users, locations, slabs');
  const adj = await post(`/items/${lk2.id}/adjust`, a, { status: 'DAMAGED', reason: 'Torn' });
  ok(adj.status === 200 && adj.data.status === 'DAMAGED', 'mark damaged', adj.data);
  const adj2 = await post(`/items/${lk2.id}/adjust`, a, { status: 'IN_STOCK', reason: 'Repaired' });
  ok(adj2.status === 200 && adj2.data.status === 'IN_STOCK', 'restore to stock');
  const loc = await post('/locations', a, { code: 'FR09', name: 'E2E Franchise', type: 'FRANCHISE', city: 'Kolkata' });
  ok(loc.status === 201 || loc.status === 200, 'create location', loc.data);
  const u = await post('/users', a, { name: 'E2E Cashier', email: 'e2e.cashier@bourani.com', password: 'Secret123', role: 'STORE', location_id: loc.data.id });
  ok(u.status === 201 || u.status === 200, 'create store user', u.data);
  const noLoc = await post('/users', a, { name: 'X', email: 'x.e2e@bourani.com', password: 'Secret123', role: 'STORE' });
  ok(noLoc.status === 400, 'store user requires location', noLoc.data);
  const dupEmail = await post('/users', a, { name: 'Y', email: 'e2e.cashier@bourani.com', password: 'Secret123', role: 'STORE', location_id: loc.data.id });
  ok(dupEmail.status === 409 || dupEmail.status === 400, 'duplicate email rejected', dupEmail.data);
  const newLogin = await login('e2e.cashier@bourani.com', 'Secret123');
  ok(newLogin.status === 200, 'new user can log in');
  const cp = await post('/auth/change-password', newLogin.data.token, { current_password: 'Secret123', new_password: 'Secret456' });
  ok(cp.status === 200, 'change password');
  await put(`/users/${u.data.id}`, a, { is_active: false });
  ok((await login('e2e.cashier@bourani.com', 'Secret456')).status !== 200, 'deactivated user cannot log in');
  const slab = await post('/slabs', a, { category_id: saree650.category_id, price: 6050 });
  ok(slab.status === 201 || slab.status === 200, 'add new slab', slab.data);
  const slabOff = await put(`/slabs/${slab.data.id}`, a, { is_active: false });
  ok(slabOff.status === 200 && slabOff.data.is_active === false, 'deactivate slab');

  sec('Ledger movements & final consistency');
  const lm = (await get(`/ledger/locations/${fr01.id}?page=1`, a)).data;
  ok(lm.movements.data.length > 0 && lm.slabs.length > 0, 'ledger detail movements');
  const types = new Set(lm.movements.data.map((m) => m.movement));
  ok(types.has('SALE') && types.has('TRANSFER_IN') && types.has('SALE_RETURN') && types.has('SALE_CANCEL'), 'ledger has all movement types', [...types]);
  const net = (await get('/stock/summary', a)).data;
  const fromSlabs = net.slabs.reduce((acc, x) => acc + x.in_stock, 0);
  ok(fromSlabs === net.totals.in_stock, 'summary totals = sum of slabs');
  const val = (await get('/reports/valuation', a)).data;
  ok(val.totals.qty === net.totals.in_stock, 'valuation qty = network stock', { v: val.totals.qty, n: net.totals.in_stock });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log('FAILED:\n - ' + failures.join('\n - '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
