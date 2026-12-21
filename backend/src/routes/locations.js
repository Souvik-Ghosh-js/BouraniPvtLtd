import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { LOCATION_COLS, mapLocation, mapLocationPublic } from '../utils/mappers.js';
import { optStr, boolish, LOCATION_TYPES } from '../utils/schemas.js';

const router = Router();

async function getLocation(id) {
  const rows = await query(`SELECT ${LOCATION_COLS} FROM locations WHERE id = ?`, [id]);
  return rows[0] ? mapLocation(rows[0]) : null;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.include_inactive === '1' && req.user.role !== 'STORE';
    const rows = await query(
      `SELECT ${LOCATION_COLS} FROM locations ${includeInactive ? '' : 'WHERE is_active = 1'}
        ORDER BY type = 'WAREHOUSE' DESC, name`,
    );
    // Keep franchise owner / contact details private to head office and warehouse.
    if (req.user.role === 'STORE') {
      return res.json(rows.map((r) => (r.id === req.user.location_id ? mapLocation(r) : mapLocationPublic(r))));
    }
    res.json(rows.map(mapLocation));
  }),
);

const base = {
  name: z.string().trim().min(1).max(120),
  type: z.enum(LOCATION_TYPES),
  owner_name: optStr(120),
  phone: optStr(20),
  email: optStr(120),
  gstin: optStr(20),
  address: optStr(255),
  city: optStr(80),
  is_active: boolish.optional(),
};
const createSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may contain letters, digits, - and _ only')
    .transform((s) => s.toUpperCase()),
  ...base,
});
const updateSchema = createSchema.partial();

const FIELDS = ['code', 'name', 'type', 'owner_name', 'phone', 'email', 'gstin', 'address', 'city'];

router.post(
  '/',
  requireRole('ADMIN'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const r = await query(
      `INSERT INTO locations (code, name, type, owner_name, phone, email, gstin, address, city, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.code, b.name, b.type, b.owner_name ?? null, b.phone ?? null, b.email ?? null, b.gstin ?? null, b.address ?? null, b.city ?? null, b.is_active === false ? 0 : 1],
    );
    res.status(201).json(await getLocation(r.insertId));
  }),
);

router.put(
  '/:id',
  requireRole('ADMIN'),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await getLocation(id))) throw new HttpError(404, 'Location not found');
    const sets = [];
    const params = [];
    for (const f of FIELDS) {
      if (req.body[f] !== undefined) {
        sets.push(`${f} = ?`);
        params.push(req.body[f]);
      }
    }
    if (req.body.is_active !== undefined) {
      sets.push('is_active = ?');
      params.push(req.body.is_active ? 1 : 0);
    }
    if (sets.length) await query(`UPDATE locations SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    res.json(await getLocation(id));
  }),
);

export default router;
