import crypto from 'node:crypto';
import { q } from '../db.js';
import { HttpError, round2 } from '../utils/http.js';
import { LOCATION_COLS, mapLocation, slabLabel } from '../utils/mappers.js';
import { istDate, addDays, yymmdd } from '../utils/dates.js';
import { resolveItems } from './items.js';
import { nextInvoiceNo, nextSaleReturnNo } from './numbering.js';
import { writeLedger } from './ledger.js';
import { getSettings, companySubset } from './settings.js';
import { buildShare, tenDigitPhone } from './share.js';

const cleanPhone = (p) => {
  if (!p) return null;
  const ten = tenDigitPhone(p);
  if (ten) return ten;
  const d = String(p).replace(/[^\d+]/g, '');
  return d || null;
};

const customerLabel = (name, phone) => name || phone || 'Walk-in customer';

/**
 * Create a POS sale inside a transaction. Returns the sale id.
 * input: { location_id, item_ids, codes, customer_name, customer_phone, discount_amount, payments, notes }
 */
export async function createSale(conn, user, input, { at = new Date() } = {}) {
  const [loc] = await q(conn, 'SELECT id, code, name, is_active FROM locations WHERE id = ?', [input.location_id]);
  if (!loc) throw new HttpError(400, 'Location not found');
  if (!loc.is_active) throw new HttpError(400, `${loc.name} is inactive`);

  const items = await resolveItems(
    conn,
    { item_ids: input.item_ids, codes: input.codes },
    { purpose: 'SALE', location_id: loc.id, location_name: loc.name },
  );

  const gross = round2(items.reduce((a, it) => a + Number(it.mrp), 0));
  const discount = round2(input.discount_amount || 0);
  if (discount < 0) throw new HttpError(400, 'Discount cannot be negative');
  if (discount > gross) throw new HttpError(400, `Discount (Rs. ${discount}) cannot exceed the bill amount (Rs. ${gross})`);
  const net = round2(gross - discount);

  const payments = (input.payments || []).filter((p) => Number(p.amount) > 0);
  const paid = round2(payments.reduce((a, p) => a + Number(p.amount), 0));
  if (Math.abs(paid - net) > 0.01) {
    throw new HttpError(400, `Payments total Rs. ${paid.toFixed(2)} but the bill amount is Rs. ${net.toFixed(2)}`);
  }

  // Credit notes: aggregate per code, lock, validate policy & customer binding, deduct.
  const st = await getSettings(conn);
  const crossStoreAllowed = String(st.credit_note_cross_store_allowed) !== '0';
  const phone = cleanPhone(input.customer_phone);
  const today = istDate(at);
  const cnUse = new Map();
  for (const p of payments) {
    if (p.mode !== 'CREDIT_NOTE') continue;
    const code = String(p.credit_note_code || '').trim().toUpperCase();
    if (!code) throw new HttpError(400, 'Credit note code is required for CREDIT_NOTE payments');
    cnUse.set(code, round2((cnUse.get(code) || 0) + Number(p.amount)));
  }
  const cnMeta = new Map();
  for (const [code, amount] of cnUse) {
    const [cn] = await q(conn, 'SELECT * FROM credit_notes WHERE code = ? FOR UPDATE', [code]);
    if (!cn) throw new HttpError(400, `Credit note ${code} not found`);
    if (cn.status === 'REDEEMED') throw new HttpError(400, `Credit note ${code} has already been fully redeemed`);
    if (cn.status !== 'ACTIVE') throw new HttpError(400, `Credit note ${code} is ${cn.status}`);
    if (cn.expires_at && String(cn.expires_at) < today) {
      throw new HttpError(400, `Credit note ${code} expired on ${cn.expires_at}`);
    }
    if (!crossStoreAllowed && Number(cn.location_id) !== Number(loc.id)) {
      throw new HttpError(400, `Credit note ${code} can only be redeemed at its issuing store`);
    }
    // Bind redemption to the customer mobile when the credit note was issued to a specific customer.
    const cnPhone = tenDigitPhone(cn.customer_phone);
    if (cnPhone) {
      if (!phone) {
        throw new HttpError(400, `Enter the customer mobile number to redeem credit note ${code}`);
      }
      if (phone !== cnPhone) {
        throw new HttpError(400, `Credit note ${code} can only be redeemed by the customer it was issued to`);
      }
    }
    if (Number(cn.balance) + 0.001 < amount) {
      throw new HttpError(400, `Credit note ${code} has only Rs. ${Number(cn.balance).toFixed(2)} balance`);
    }
    const newBal = round2(Number(cn.balance) - amount);
    await q(
      conn,
      'UPDATE credit_notes SET balance = ?, status = ?, redeemed_location_id = ?, redeemed_at = ? WHERE id = ?',
      [newBal, newBal <= 0.001 ? 'REDEEMED' : 'ACTIVE', loc.id, at, cn.id],
    );
    cnMeta.set(code, { id: cn.id, issued_location_id: cn.location_id });
  }

  // Customer upsert by phone
  const custName = input.customer_name ? String(input.customer_name).trim() || null : null;
  let customerId = null;
  if (phone) {
    const r = await q(
      conn,
      `INSERT INTO customers (phone, name, created_at) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name), id = LAST_INSERT_ID(id)`,
      [phone, custName, at],
    );
    customerId = r.insertId;
  }

  const invoiceNo = await nextInvoiceNo(conn, loc.code, at);
  const res = await q(
    conn,
    `INSERT INTO sales (invoice_no, location_id, customer_id, customer_name, customer_phone, total_qty, gross_amount, discount_amount, net_amount, status, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
    [invoiceNo, loc.id, customerId, custName, phone, items.length, gross, discount, net, input.notes || null, user.id, at],
  );
  const saleId = res.insertId;
  await conn.query('INSERT INTO sale_items (sale_id, item_id, price_slab_id, price) VALUES ?', [
    items.map((it) => [saleId, it.id, it.price_slab_id, it.mrp]),
  ]);
  if (payments.length) {
    await conn.query('INSERT INTO sale_payments (sale_id, mode, amount, reference, credit_note_id) VALUES ?', [
      payments.map((p) => {
        const meta = p.mode === 'CREDIT_NOTE' ? cnMeta.get(String(p.credit_note_code).trim().toUpperCase()) : null;
        return [saleId, p.mode, round2(p.amount), p.reference || null, meta ? meta.id : null];
      }),
    ]);
    const redemptions = [];
    for (const [code, amount] of cnUse) {
      const meta = cnMeta.get(code);
      redemptions.push([meta.id, saleId, meta.issued_location_id, loc.id, round2(amount), 'APPLIED', user.id, at]);
    }
    if (redemptions.length) {
      await conn.query(
        `INSERT INTO credit_note_redemptions
           (credit_note_id, sale_id, issued_location_id, redeemed_location_id, amount, status, created_by, created_at)
         VALUES ?`,
        [redemptions],
      );
    }
  }
  await q(conn, "UPDATE items SET status = 'SOLD', sold_at = ? WHERE id IN (?)", [at, items.map((it) => it.id)]);
  await writeLedger(
    conn,
    items.map((it) => ({ location_id: loc.id, price_slab_id: it.price_slab_id, mrp: it.mrp })),
    {
      movement: 'SALE',
      sign: -1,
      ref_type: 'SALE',
      ref_id: saleId,
      ref_no: invoiceNo,
      counterparty: customerLabel(custName, phone),
      created_by: user.id,
      at,
    },
  );
  return saleId;
}

export const SALE_LIST_SELECT = `
  SELECT s.id, s.invoice_no, s.location_id, l.name AS location_name, s.customer_name, s.customer_phone,
         s.total_qty, s.gross_amount, s.discount_amount, s.net_amount, s.status,
         (SELECT GROUP_CONCAT(DISTINCT sp.mode ORDER BY sp.mode SEPARATOR ',') FROM sale_payments sp WHERE sp.sale_id = s.id) AS payment_modes,
         s.created_at, s.created_by, u.name AS created_by_name
    FROM sales s
    JOIN locations l ON l.id = s.location_id
    LEFT JOIN users u ON u.id = s.created_by`;

export function mapSaleRow(r) {
  return { ...r, payment_modes: r.payment_modes || '' };
}

export async function getSale(conn, id, { settings } = {}) {
  const [s] = await q(
    conn,
    `SELECT s.*, l.name AS location_name, u.name AS created_by_name, cu.name AS cancelled_by_name,
            (SELECT GROUP_CONCAT(DISTINCT sp.mode ORDER BY sp.mode SEPARATOR ',') FROM sale_payments sp WHERE sp.sale_id = s.id) AS payment_modes
       FROM sales s
       JOIN locations l ON l.id = s.location_id
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN users cu ON cu.id = s.cancelled_by
      WHERE s.id = ?`,
    [id],
  );
  if (!s) return null;
  const [location] = await q(conn, `SELECT ${LOCATION_COLS} FROM locations WHERE id = ?`, [s.location_id]);
  const items = await q(
    conn,
    `SELECT si.id, si.item_id, i.serial, i.barcode, c.name AS category_name, si.price, ps.price AS slab_price,
            ps.is_highlight, si.returned
       FROM sale_items si
       JOIN items i ON i.id = si.item_id
       JOIN price_slabs ps ON ps.id = si.price_slab_id
       JOIN categories c ON c.id = ps.category_id
      WHERE si.sale_id = ?
      ORDER BY si.id`,
    [id],
  );
  const payments = await q(
    conn,
    `SELECT sp.mode, sp.amount, sp.reference, cn.code AS credit_note_code
       FROM sale_payments sp LEFT JOIN credit_notes cn ON cn.id = sp.credit_note_id
      WHERE sp.sale_id = ? ORDER BY sp.id`,
    [id],
  );
  const returns = await q(
    conn,
    `SELECT sr.id, sr.return_no, sr.total_amount, sr.total_qty, cn.code AS credit_note_code, sr.created_at
       FROM sale_returns sr LEFT JOIN credit_notes cn ON cn.sale_return_id = sr.id
      WHERE sr.sale_id = ? ORDER BY sr.id`,
    [id],
  );
  const st = settings || (await getSettings(conn));
  const sale = {
    ...s,
    payment_modes: s.payment_modes || '',
    location: mapLocation(location),
    items: items.map((it) => ({
      id: it.id,
      item_id: it.item_id,
      serial: Number(it.serial),
      barcode: it.barcode,
      slab_label: slabLabel(it.category_name, it.slab_price),
      category_name: it.category_name,
      price: Number(it.price),
      is_highlight: !!it.is_highlight,
      returned: !!it.returned,
    })),
    payments: payments.map((p) => ({
      mode: p.mode,
      amount: Number(p.amount),
      reference: p.reference,
      credit_note_code: p.credit_note_code,
    })),
    returns,
    company: companySubset(st),
  };
  sale.share = buildShare(sale, st.company_name);
  return sale;
}

async function uniqueCreditNoteCode(conn, at) {
  // 12 unambiguous uppercase alphanumeric chars = 60 bits of entropy (20 chars total with CN + YYMMDD).
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 10; attempt++) {
    let rand = '';
    const bytes = crypto.randomBytes(12);
    for (const b of bytes) rand += alphabet[b % alphabet.length];
    const code = `CN${yymmdd(at)}${rand}`;
    const rows = await q(conn, 'SELECT id FROM credit_notes WHERE code = ?', [code]);
    if (!rows.length) return code;
  }
  throw new HttpError(500, 'Could not generate a credit note code, please retry');
}

export const CN_SELECT = `
  SELECT cn.id, cn.code, cn.customer_name, cn.customer_phone,
         cn.location_id, l.name AS location_name,
         cn.redeemed_location_id, rl.name AS redeemed_location_name, cn.redeemed_at,
         cn.amount, cn.balance, cn.status, cn.expires_at, cn.created_at, s.invoice_no AS sale_invoice_no
    FROM credit_notes cn
    JOIN locations l ON l.id = cn.location_id
    LEFT JOIN locations rl ON rl.id = cn.redeemed_location_id
    LEFT JOIN sale_returns sr ON sr.id = cn.sale_return_id
    LEFT JOIN sales s ON s.id = sr.sale_id`;

export function mapCreditNote(r) {
  if (!r) return null;
  let status = r.status;
  if (status === 'ACTIVE' && r.expires_at && String(r.expires_at) < istDate()) status = 'EXPIRED';
  return {
    id: r.id,
    code: r.code,
    customer_name: r.customer_name,
    customer_phone: r.customer_phone,
    location_id: r.location_id,
    location_name: r.location_name,
    redeemed_location_id: r.redeemed_location_id ?? null,
    redeemed_location_name: r.redeemed_location_name ?? null,
    redeemed_at: r.redeemed_at ?? null,
    amount: Number(r.amount),
    balance: Number(r.balance),
    status,
    expires_at: r.expires_at,
    created_at: r.created_at,
    sale_invoice_no: r.sale_invoice_no ?? null,
  };
}

/**
 * Exact paise-level proportional allocation of net_amount across ALL sale_items using
 * the largest-remainder method. Guarantees sum(item_paid_paise) === net_paise exactly,
 * regardless of return order.
 */
export function allocatePaidAmountsPaise(allItems, netAmount) {
  const netPaise = Math.round(Number(netAmount || 0) * 100);
  const pricePaiseList = allItems.map((it) => Math.round(Number(it.price || 0) * 100));
  const grossPaise = pricePaiseList.reduce((a, b) => a + b, 0);
  const result = new Map();
  if (allItems.length === 0) return result;
  if (grossPaise <= 0 || netPaise <= 0) {
    for (const it of allItems) result.set(Number(it.id), 0);
    return result;
  }

  const allocations = allItems.map((it, idx) => {
    const p = pricePaiseList[idx];
    const exact = (p * netPaise) / grossPaise;
    const base = Math.floor(exact);
    return { id: Number(it.id), base, rem: exact - base };
  });
  const baseSum = allocations.reduce((a, x) => a + x.base, 0);
  let leftover = netPaise - baseSum;
  // Deterministic tie-breaker by sale_item id ascending.
  const order = [...allocations].sort((a, b) => b.rem - a.rem || a.id - b.id);
  for (let i = 0; i < order.length && leftover > 0; i++) {
    order[i].base += 1;
    leftover -= 1;
  }
  for (const a of allocations) result.set(a.id, a.base);
  return result;
}

/**
 * Customer return of some sale items → items back in stock + credit note.
 * Returns { return: {id, return_no, total_amount}, credit_note }.
 */
export async function returnSale(conn, user, saleId, input, { at = new Date() } = {}) {
  const [sale] = await q(conn, 'SELECT * FROM sales WHERE id = ? FOR UPDATE', [saleId]);
  if (!sale) throw new HttpError(404, 'Sale not found');
  if (user.role === 'STORE' && Number(sale.location_id) !== Number(user.location_id)) {
    throw new HttpError(403, 'This invoice belongs to another location');
  }
  if (sale.status !== 'COMPLETED') throw new HttpError(400, `Invoice ${sale.invoice_no} is ${sale.status}`);

  const ids = [...new Set(input.sale_item_ids.map(Number))];
  if (ids.length !== input.sale_item_ids.length) throw new HttpError(400, 'An item was selected twice');
  const sis = await q(
    conn,
    `SELECT si.*, i.serial, i.barcode, i.status AS item_status
       FROM sale_items si JOIN items i ON i.id = si.item_id
      WHERE si.sale_id = ? AND si.id IN (?) FOR UPDATE`,
    [saleId, ids],
  );
  if (sis.length !== ids.length) throw new HttpError(400, `Some selected items do not belong to invoice ${sale.invoice_no}`);
  const problems = [];
  for (const si of sis) {
    if (si.returned) problems.push(`Item ${si.barcode} was already returned`);
    else if (si.item_status !== 'SOLD') problems.push(`Item ${si.barcode} is ${si.item_status}, cannot return`);
  }
  if (problems.length) throw new HttpError(400, problems.join('; '), problems);

  // Exact paise allocation across ALL items on the invoice so every line matches what
  // was actually paid and total_amount === credit_note.amount === sum(sale_return_items.amount).
  const allSaleItems = await q(conn, 'SELECT id, price FROM sale_items WHERE sale_id = ? ORDER BY id', [saleId]);
  const paidPaiseMap = allocatePaidAmountsPaise(allSaleItems, sale.net_amount);
  const linePaise = sis.map((si) => paidPaiseMap.get(Number(si.id)) ?? 0);
  const lineAmounts = linePaise.map((p) => p / 100);
  const totalPaise = linePaise.reduce((a, b) => a + b, 0);
  const total = totalPaise / 100;

  const returnNo = await nextSaleReturnNo(conn, at);
  const r = await q(
    conn,
    `INSERT INTO sale_returns (return_no, sale_id, location_id, total_qty, total_amount, reason, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [returnNo, saleId, sale.location_id, sis.length, total, input.reason || null, user.id, at],
  );
  const returnId = r.insertId;
  await conn.query('INSERT INTO sale_return_items (sale_return_id, sale_item_id, item_id, amount) VALUES ?', [
    sis.map((si, idx) => [returnId, si.id, si.item_id, lineAmounts[idx]]),
  ]);
  await q(conn, 'UPDATE sale_items SET returned = 1 WHERE id IN (?)', [ids]);
  await q(conn, "UPDATE items SET status = 'IN_STOCK', sold_at = NULL, location_id = ? WHERE id IN (?)", [
    sale.location_id,
    sis.map((si) => si.item_id),
  ]);
  await writeLedger(
    conn,
    sis.map((si) => ({ location_id: sale.location_id, price_slab_id: si.price_slab_id, mrp: si.price })),
    {
      movement: 'SALE_RETURN',
      sign: 1,
      ref_type: 'SALE_RETURN',
      ref_id: returnId,
      ref_no: returnNo,
      counterparty: customerLabel(sale.customer_name, sale.customer_phone),
      created_by: user.id,
      at,
    },
  );

  let creditNote = null;
  if (total > 0) {
    const st = await getSettings(conn);
    const code = await uniqueCreditNoteCode(conn, at);
    const expires = addDays(istDate(at), Number(st.credit_note_validity_days) || 180);
    const cr = await q(
      conn,
      `INSERT INTO credit_notes (code, customer_id, customer_name, customer_phone, location_id, sale_return_id, amount, balance, status, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
      [code, sale.customer_id, sale.customer_name, sale.customer_phone, sale.location_id, returnId, total, total, expires, user.id, at],
    );
    const [row] = await q(conn, `${CN_SELECT} WHERE cn.id = ?`, [cr.insertId]);
    creditNote = mapCreditNote(row);
  }
  return { return: { id: returnId, return_no: returnNo, total_amount: total }, credit_note: creditNote };
}

/** Cancel a sale (ADMIN). Items back in stock, ledger SALE_CANCEL, credit notes restored. */
export async function cancelSale(conn, user, saleId, input, { at = new Date() } = {}) {
  const [sale] = await q(conn, 'SELECT * FROM sales WHERE id = ? FOR UPDATE', [saleId]);
  if (!sale) throw new HttpError(404, 'Sale not found');
  if (sale.status === 'CANCELLED') throw new HttpError(400, `Invoice ${sale.invoice_no} is already cancelled`);
  const [ret] = await q(conn, 'SELECT COUNT(*) AS n FROM sale_returns WHERE sale_id = ?', [saleId]);
  if (Number(ret.n) > 0) {
    throw new HttpError(400, `Invoice ${sale.invoice_no} has customer returns (credit notes issued) and cannot be cancelled`);
  }
  const sis = await q(
    conn,
    `SELECT si.*, i.status AS item_status, i.barcode FROM sale_items si JOIN items i ON i.id = si.item_id
      WHERE si.sale_id = ? AND si.returned = 0 FOR UPDATE`,
    [saleId],
  );
  const bad = sis.filter((si) => si.item_status !== 'SOLD');
  if (bad.length) {
    throw new HttpError(400, `Cannot cancel: ${bad.map((b) => `${b.barcode} is ${b.item_status}`).join('; ')}`);
  }
  if (sis.length) {
    await q(conn, "UPDATE items SET status = 'IN_STOCK', sold_at = NULL, location_id = ? WHERE id IN (?)", [
      sale.location_id,
      sis.map((si) => si.item_id),
    ]);
    await writeLedger(
      conn,
      sis.map((si) => ({ location_id: sale.location_id, price_slab_id: si.price_slab_id, mrp: si.price })),
      {
        movement: 'SALE_CANCEL',
        sign: 1,
        ref_type: 'SALE',
        ref_id: saleId,
        ref_no: sale.invoice_no,
        counterparty: customerLabel(sale.customer_name, sale.customer_phone),
        created_by: user.id,
        at,
      },
    );
  }
  const cnPays = await q(
    conn,
    "SELECT credit_note_id, SUM(amount) AS amount FROM sale_payments WHERE sale_id = ? AND mode = 'CREDIT_NOTE' AND credit_note_id IS NOT NULL GROUP BY credit_note_id",
    [saleId],
  );
  for (const p of cnPays) {
    await q(conn, 'SELECT id FROM credit_notes WHERE id = ? FOR UPDATE', [p.credit_note_id]);
    await q(conn, "UPDATE credit_notes SET balance = LEAST(amount, balance + ?), status = 'ACTIVE' WHERE id = ?", [
      Number(p.amount),
      p.credit_note_id,
    ]);
  }
  await q(
    conn,
    "UPDATE credit_note_redemptions SET status = 'REVERSED', reversed_at = ? WHERE sale_id = ? AND status = 'APPLIED'",
    [at, saleId],
  );
  const note = `Cancelled: ${input.reason || ''}`.trim();
  await q(
    conn,
    `UPDATE sales SET status = 'CANCELLED', cancelled_at = ?, cancelled_by = ?,
            notes = LEFT(CONCAT_WS(' | ', NULLIF(notes, ''), ?), 255)
      WHERE id = ?`,
    [at, user.id, note, saleId],
  );
}
