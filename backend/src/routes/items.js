import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction, q } from '../db.js';
import { asyncHandler, HttpError, optInt } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole, canSeeCost, scopedLocation } from '../middleware/auth.js';
import { ITEM_SELECT, mapItem, VENDOR_COLS, mapVendor, slabLabel } from '../utils/mappers.js';
import { istDate, addDays, diffDays } from '../utils/dates.js';
import { id as idSchema, optId, ITEM_STATUSES } from '../utils/schemas.js';
import { findItemByCode, itemProblem, parseCode } from '../services/items.js';
import { writeLedger } from '../services/ledger.js';

const router = Router();

async function locationRow(conn, id) {
  const [l] = await q(conn, 'SELECT id, code, name, type FROM locations WHERE id = ?', [id]);
  return l || null;
}

async function firstWarehouse() {
  const [wh] = await query("SELECT id FROM locations WHERE type = 'WAREHOUSE' AND is_active = 1 ORDER BY id LIMIT 1");
  return wh?.id;
}

// ---------------------------------------------------------------- lookup
async function itemHistory(itemId) {
  const events = [];
  const [p] = await query(
    `SELECT p.id, p.purchase_no, p.created_at, l.name AS to_location, v.name AS vendor_name
       FROM items i JOIN purchases p ON p.id = i.purchase_id JOIN locations l ON l.id = p.location_id
       JOIN vendors v ON v.id = p.vendor_id WHERE i.id = ?`,
    [itemId],
  );
  if (p) {
    events.push({ at: p.created_at, event: 'PURCHASED', ref_no: p.purchase_no, ref_id: p.id, ref_type: 'PURCHASE', to_location: p.to_location, note: `From vendor ${p.vendor_name}` });
  }
  const transfers = await query(
    `SELECT t.id, t.challan_no, t.created_at, lf.name AS from_location, lt.name AS to_location
       FROM transfer_items ti JOIN transfers t ON t.id = ti.transfer_id
       JOIN locations lf ON lf.id = t.from_location_id JOIN locations lt ON lt.id = t.to_location_id
      WHERE ti.item_id = ?`,
    [itemId],
  );
  for (const t of transfers) {
    events.push({ at: t.created_at, event: 'TRANSFERRED', ref_no: t.challan_no, ref_id: t.id, ref_type: 'TRANSFER', from_location: t.from_location, to_location: t.to_location });
  }
  const sales = await query(
    `SELECT s.id, s.invoice_no, s.created_at, s.status, s.cancelled_at, s.customer_name, s.customer_phone, l.name AS location
       FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN locations l ON l.id = s.location_id
      WHERE si.item_id = ?`,
    [itemId],
  );
  for (const s of sales) {
    const cust = s.customer_name || s.customer_phone;
    events.push({ at: s.created_at, event: 'SOLD', ref_no: s.invoice_no, ref_id: s.id, ref_type: 'SALE', from_location: s.location, note: cust ? `Customer: ${cust}` : undefined });
    if (s.status === 'CANCELLED') {
      events.push({ at: s.cancelled_at || s.created_at, event: 'SALE_CANCELLED', ref_no: s.invoice_no, ref_id: s.id, ref_type: 'SALE', to_location: s.location });
    }
  }
  const returns = await query(
    `SELECT sr.id, sr.return_no, sr.created_at, sr.reason, l.name AS location
       FROM sale_return_items sri JOIN sale_returns sr ON sr.id = sri.sale_return_id JOIN locations l ON l.id = sr.location_id
      WHERE sri.item_id = ?`,
    [itemId],
  );
  for (const r of returns) {
    events.push({ at: r.created_at, event: 'RETURNED_BY_CUSTOMER', ref_no: r.return_no, ref_id: r.id, ref_type: 'SALE_RETURN', to_location: r.location, note: r.reason || undefined });
  }
  const vrs = await query(
    `SELECT vr.id, vr.return_no, vr.created_at, vr.type, v.name AS vendor_name
       FROM vendor_return_items vri JOIN vendor_returns vr ON vr.id = vri.vendor_return_id JOIN vendors v ON v.id = vr.vendor_id
      WHERE vri.item_id = ?`,
    [itemId],
  );
  for (const r of vrs) {
    events.push({ at: r.created_at, event: 'RETURNED_TO_VENDOR', ref_no: r.return_no, ref_id: r.id, ref_type: 'VENDOR_RETURN', note: `${r.type === 'EXCHANGE' ? 'Exchange' : 'Return'} to ${r.vendor_name}` });
  }
  const adjs = await query(
    `SELECT a.id, a.created_at, a.from_status, a.to_status, a.reason, l.name AS location
       FROM item_adjustments a JOIN locations l ON l.id = a.location_id WHERE a.item_id = ?`,
    [itemId],
  );
  for (const a of adjs) {
    events.push({ at: a.created_at, event: 'ADJUSTED', ref_no: `ADJ-${a.id}`, ref_id: a.id, ref_type: 'ADJUSTMENT', from_location: a.location, note: `${a.from_status} → ${a.to_status}${a.reason ? `: ${a.reason}` : ''}` });
  }
  const order = { PURCHASED: 0, TRANSFERRED: 1, SOLD: 2, SALE_CANCELLED: 3, RETURNED_BY_CUSTOMER: 3, ADJUSTED: 4, RETURNED_TO_VENDOR: 5 };
  events.sort((a, b) => new Date(a.at) - new Date(b.at) || order[a.event] - order[b.event]);
  return events;
}

router.get(
  '/lookup/:code',
  asyncHandler(async (req, res) => {
    const { row } = await findItemByCode(null, req.params.code);
    if (!row) throw new HttpError(404, 'Item not found');
    const showCost = canSeeCost(req);
    const [vendor] = showCost ? await query(`SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`, [row.vendor_id]) : [];
    const [purchase] = await query(
      'SELECT id, purchase_no, vendor_invoice_no, invoice_date, created_at FROM purchases WHERE id = ?',
      [row.purchase_id],
    );
    const [win] = await query('SELECT exchange_window_days FROM vendors WHERE id = ?', [row.vendor_id]);
    const today = istDate();
    const receivedDay = istDate(new Date(row.received_at));
    const deadline = addDays(receivedDay, Number(win?.exchange_window_days ?? 90));
    res.json({
      ...mapItem(row),
      unit_cost: showCost ? Number(row.unit_cost) : null,
      vendor: showCost ? mapVendor(vendor) : null,
      purchase: purchase || null,
      exchange_deadline: deadline,
      exchange_days_left: diffDays(today, deadline),
      age_days: diffDays(receivedDay, today),
      history: await itemHistory(row.id),
    });
  }),
);

// ---------------------------------------------------------------- search (manual-entry autocomplete)
router.get(
  '/search',
  asyncHandler(async (req, res) => {
    const raw = String(req.query.q || '').trim().replace(/^#/, '');
    let limit = optInt(req.query.limit) || 10;
    limit = Math.min(Math.max(limit, 1), 50);
    const where = [];
    const params = [];
    if (raw) {
      if (/^\d+$/.test(raw)) {
        where.push('(CAST(i.serial AS CHAR) LIKE ? OR i.barcode LIKE ?)');
        params.push(`${raw}%`, `%${raw}%`);
      } else {
        where.push('i.barcode LIKE ?');
        params.push(`%${raw.toUpperCase()}%`);
      }
    }
    const loc = scopedLocation(req, req.query.location_id);
    if (loc) {
      where.push('i.location_id = ?');
      params.push(loc);
    }
    const status = req.query.status === undefined ? 'IN_STOCK' : String(req.query.status);
    if (status && status !== 'ALL' && ITEM_STATUSES.includes(status)) {
      where.push('i.status = ?');
      params.push(status);
    }
    const rows = await query(
      `${ITEM_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.serial LIMIT ?`,
      [...params, limit],
    );
    res.json(rows.map(mapItem));
  }),
);

// ---------------------------------------------------------------- scan validation
const scanSchema = z.object({
  code: z.string().trim().min(1, 'Enter a barcode or serial number').max(40),
  purpose: z.enum(['TRANSFER', 'SALE', 'VENDOR_RETURN']),
  location_id: optId,
});

router.post(
  '/scan',
  validate(scanSchema),
  asyncHandler(async (req, res) => {
    const { code, purpose } = req.body;
    const user = req.user;
    let locationId = null;
    if (purpose === 'VENDOR_RETURN') {
      if (user.role === 'STORE') throw new HttpError(403, 'Only head office or warehouse can return items to a vendor');
      if (user.role === 'WAREHOUSE') locationId = user.location_id || null;
      else locationId = req.body.location_id || null;
    } else if (user.role === 'STORE') {
      locationId = user.location_id;
    } else {
      locationId = req.body.location_id || user.location_id || (purpose === 'TRANSFER' ? await firstWarehouse() : null);
      if (!locationId) throw new HttpError(400, 'Please select a location');
    }
    if (!parseCode(code)) throw new HttpError(400, `"${code}" is not a valid barcode or serial number`);
    const { parsed, row } = await findItemByCode(null, code);
    if (!row) throw new HttpError(404, `Item ${parsed.display} not found`);
    const loc = locationId ? await locationRow(null, locationId) : null;
    const problem = await itemProblem(null, row, parsed, purpose, {
      location_id: loc?.id,
      location_name: loc?.name,
    });
    if (problem) throw new HttpError(400, problem);
    res.json(mapItem(row));
  }),
);

// ---------------------------------------------------------------- FIFO pick (manual backup without scanner)
const pickSchema = z.object({
  location_id: optId,
  price_slab_id: idSchema,
  qty: z.coerce.number().int().min(1).max(5000),
  exclude_ids: z.array(z.coerce.number().int().positive()).max(10000).optional().default([]),
});

router.post(
  '/pick',
  validate(pickSchema),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const locationId = req.user.role === 'STORE' ? req.user.location_id : b.location_id || req.user.location_id;
    if (!locationId) throw new HttpError(400, 'Please select a location');
    const loc = await locationRow(null, locationId);
    if (!loc) throw new HttpError(400, 'Location not found');
    const params = [locationId, b.price_slab_id];
    let excl = '';
    if (b.exclude_ids.length) {
      excl = 'AND i.id NOT IN (?)';
      params.push(b.exclude_ids);
    }
    const rows = await query(
      `${ITEM_SELECT} WHERE i.location_id = ? AND i.price_slab_id = ? AND i.status = 'IN_STOCK' ${excl}
        ORDER BY i.last_moved_at ASC, i.serial ASC LIMIT ?`,
      [...params, b.qty],
    );
    if (rows.length < b.qty) {
      const [s] = await query(
        'SELECT c.name AS category_name, s.price FROM price_slabs s JOIN categories c ON c.id = s.category_id WHERE s.id = ?',
        [b.price_slab_id],
      );
      const label = s ? slabLabel(s.category_name, s.price) : 'this slab';
      throw new HttpError(
        400,
        `Only ${rows.length} piece(s) of ${label} available at ${loc.name}${b.exclude_ids.length ? ' (excluding items already added)' : ''}; you asked for ${b.qty}`,
        { available: rows.length },
      );
    }
    res.json(rows.map(mapItem));
  }),
);

// ---------------------------------------------------------------- adjust (ADMIN)
const adjustSchema = z.object({
  status: z.enum(['DAMAGED', 'IN_STOCK']),
  reason: z.string().trim().min(1, 'Reason is required').max(255),
});

router.post(
  '/:id/adjust',
  requireRole('ADMIN'),
  validate(adjustSchema),
  asyncHandler(async (req, res) => {
    const itemId = Number(req.params.id);
    const { status, reason } = req.body;
    const item = await withTransaction(async (conn) => {
      const [row] = await q(conn, `${ITEM_SELECT} WHERE i.id = ? FOR UPDATE OF i`, [itemId]);
      if (!row) throw new HttpError(404, 'Item not found');
      if (row.status === status) throw new HttpError(400, `Item ${row.barcode} is already ${status}`);
      if (!['IN_STOCK', 'DAMAGED'].includes(row.status)) {
        throw new HttpError(400, `Item ${row.barcode} is ${row.status} and cannot be adjusted`);
      }
      const at = new Date();
      const r = await q(
        conn,
        'INSERT INTO item_adjustments (item_id, location_id, from_status, to_status, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [row.id, row.location_id, row.status, status, reason, req.user.id, at],
      );
      await q(conn, 'UPDATE items SET status = ? WHERE id = ?', [status, row.id]);
      await writeLedger(conn, [{ location_id: row.location_id, price_slab_id: row.price_slab_id, mrp: row.mrp }], {
        movement: 'ADJUSTMENT',
        sign: status === 'DAMAGED' ? -1 : 1,
        ref_type: 'ADJUSTMENT',
        ref_id: r.insertId,
        ref_no: `ADJ-${r.insertId}`,
        counterparty: reason,
        created_by: req.user.id,
        at,
      });
      const [updated] = await q(conn, `${ITEM_SELECT} WHERE i.id = ?`, [row.id]);
      return mapItem(updated);
    });
    res.json(item);
  }),
);

export default router;
