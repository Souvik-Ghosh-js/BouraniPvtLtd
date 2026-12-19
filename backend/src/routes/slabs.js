import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { SLAB_SELECT, SLAB_ORDER, mapSlab } from '../utils/mappers.js';
import { id as idSchema, boolish } from '../utils/schemas.js';

const router = Router();

async function getSlab(id) {
  const rows = await query(`${SLAB_SELECT} WHERE s.id = ?`, [id]);
  return rows[0] ? mapSlab(rows[0]) : null;
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await query(`${SLAB_SELECT} ${SLAB_ORDER}`);
    res.json(rows.map(mapSlab));
  }),
);

const createSchema = z.object({
  category_id: idSchema,
  price: z.coerce.number().int('Price must be a whole number of rupees').positive().max(99999),
  is_highlight: boolish.optional(),
});

router.post(
  '/',
  requireRole('ADMIN'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { category_id, price, is_highlight } = req.body;
    const [cat] = await query('SELECT id FROM categories WHERE id = ?', [category_id]);
    if (!cat) throw new HttpError(400, 'Category not found');
    const r = await query('INSERT INTO price_slabs (category_id, price, is_highlight, sort_order) VALUES (?, ?, ?, ?)', [
      category_id,
      price,
      is_highlight ? 1 : 0,
      price,
    ]);
    res.status(201).json(await getSlab(r.insertId));
  }),
);

const updateSchema = z.object({
  is_active: boolish.optional(),
  is_highlight: boolish.optional(),
  sort_order: z.coerce.number().int().optional(),
});

router.put(
  '/:id',
  requireRole('ADMIN'),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await getSlab(id);
    if (!existing) throw new HttpError(404, 'Price slab not found');
    const sets = [];
    const params = [];
    for (const k of ['is_active', 'is_highlight']) {
      if (req.body[k] !== undefined) {
        sets.push(`${k} = ?`);
        params.push(req.body[k] ? 1 : 0);
      }
    }
    if (req.body.sort_order !== undefined) {
      sets.push('sort_order = ?');
      params.push(req.body.sort_order);
    }
    if (sets.length) await query(`UPDATE price_slabs SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    res.json(await getSlab(id));
  }),
);

export default router;
