import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, paging, optInt } from '../utils/http.js';
import { scopedLocation, canSeeCost } from '../middleware/auth.js';
import { ITEM_SELECT, mapItem, mapItemForStore, slabLabel } from '../utils/mappers.js';
import { ITEM_STATUSES } from '../utils/schemas.js';
import { slabSummary } from '../services/stock.js';

const router = Router();

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const loc = scopedLocation(req, req.query.location_id) || null;
    const { slabs, totals } = await slabSummary(null, loc, { showCost: canSeeCost(req) });
    res.json({ location_id: loc, slabs, totals });
  }),
);

router.get(
  '/availability',
  asyncHandler(async (req, res) => {
    const slabId = optInt(req.query.price_slab_id);
    const locations = await query(
      "SELECT id, code, name, type FROM locations WHERE is_active = 1 AND type <> 'WHOLESALE' ORDER BY type = 'WAREHOUSE' DESC, name",
    );
    const params = [];
    let slabWhere = 'WHERE s.is_active = 1';
    if (slabId) {
      slabWhere = 'WHERE s.id = ?';
      params.push(slabId);
    }
    const slabs = await query(
      `SELECT s.id, c.code AS category_code, c.name AS category_name, s.price, s.is_highlight
         FROM price_slabs s JOIN categories c ON c.id = s.category_id ${slabWhere}
        ORDER BY c.code = 'S' DESC, c.code, s.price`,
      params,
    );
    const counts = await query(
      `SELECT price_slab_id, location_id, COUNT(*) AS n FROM items
        WHERE status = 'IN_STOCK' ${slabId ? 'AND price_slab_id = ?' : ''}
        GROUP BY price_slab_id, location_id`,
      slabId ? [slabId] : [],
    );
    const bySlab = new Map();
    for (const c of counts) {
      if (!bySlab.has(c.price_slab_id)) bySlab.set(c.price_slab_id, {});
      bySlab.get(c.price_slab_id)[c.location_id] = Number(c.n);
    }
    res.json({
      locations,
      slabs: slabs.map((s) => {
        const by_location = bySlab.get(s.id) || {};
        return {
          price_slab_id: s.id,
          slab_label: slabLabel(s.category_name, s.price),
          category_code: s.category_code,
          price: Number(s.price),
          is_highlight: !!s.is_highlight,
          total: Object.values(by_location).reduce((a, b) => a + b, 0),
          by_location,
        };
      }),
    });
  }),
);

router.get(
  '/items',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset, limit } = paging(req.query);
    const where = [];
    const params = [];
    const loc = scopedLocation(req, req.query.location_id);
    if (loc) {
      where.push('i.location_id = ?');
      params.push(loc);
    }
    const slabId = optInt(req.query.price_slab_id);
    if (slabId) {
      where.push('i.price_slab_id = ?');
      params.push(slabId);
    }
    if (req.query.status && ITEM_STATUSES.includes(String(req.query.status))) {
      where.push('i.status = ?');
      params.push(String(req.query.status));
    }
    const vendorId = req.user.role === 'STORE' ? undefined : optInt(req.query.vendor_id);
    if (vendorId) {
      where.push('i.vendor_id = ?');
      params.push(vendorId);
    }
    const qs = String(req.query.q || '').trim().replace(/^#/, '');
    if (qs) {
      if (/^\d+$/.test(qs)) {
        where.push('(CAST(i.serial AS CHAR) LIKE ? OR i.barcode LIKE ?)');
        params.push(`${qs}%`, `%${qs}%`);
      } else if (req.user.role === 'STORE') {
        where.push('i.barcode LIKE ?');
        params.push(`%${qs.toUpperCase()}%`);
      } else {
        where.push('(i.barcode LIKE ? OR p.purchase_no LIKE ? OR v.name LIKE ?)');
        params.push(`%${qs.toUpperCase()}%`, `%${qs}%`, `%${qs}%`);
      }
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [cnt] = await query(
      `SELECT COUNT(*) AS n FROM items i JOIN purchases p ON p.id = i.purchase_id JOIN vendors v ON v.id = i.vendor_id ${w}`,
      params,
    );
    const rows = await query(`${ITEM_SELECT} ${w} ORDER BY i.serial DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    res.json({ data: rows.map(req.user.role === 'STORE' ? mapItemForStore : mapItem), total: Number(cnt.n), page, pageSize });
  }),
);

export default router;
