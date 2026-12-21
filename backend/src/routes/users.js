import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole, USER_SELECT, mapUser, loadUser, revokeAllUserSessions } from '../middleware/auth.js';
import { optStr, optId, boolish, ROLES } from '../utils/schemas.js';
import { strongPasswordSchema } from '../utils/passwords.js';

const router = Router();
router.use(requireRole('ADMIN'));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await query(`${USER_SELECT} ORDER BY FIELD(u.role, 'ADMIN', 'WAREHOUSE', 'STORE'), u.name`);
    res.json(rows.map(mapUser));
  }),
);

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(120),
  phone: optStr(20),
  password: strongPasswordSchema,
  role: z.enum(ROLES),
  location_id: optId,
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: optStr(20),
  role: z.enum(ROLES).optional(),
  location_id: optId,
  is_active: boolish.optional(),
  password: strongPasswordSchema.optional().or(z.literal('').transform(() => undefined)),
});

async function checkLocation(role, locationId) {
  if ((role === 'STORE' || role === 'WAREHOUSE') && !locationId) {
    throw new HttpError(400, `A location is required for ${role} users`);
  }
  if (locationId) {
    const [l] = await query('SELECT id, type FROM locations WHERE id = ?', [locationId]);
    if (!l) throw new HttpError(400, 'Location not found');
  }
}

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const b = req.body;
    await checkLocation(b.role, b.location_id);
    const hash = await bcrypt.hash(b.password, 12);
    const r = await query(
      'INSERT INTO users (name, email, phone, password_hash, role, location_id) VALUES (?, ?, ?, ?, ?, ?)',
      [b.name, b.email, b.phone ?? null, hash, b.role, b.location_id ?? null],
    );
    res.status(201).json(await loadUser(r.insertId));
  }),
);

router.put(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await loadUser(id);
    if (!existing) throw new HttpError(404, 'User not found');
    const b = req.body;
    const role = b.role ?? existing.role;
    const locationId = b.location_id !== undefined ? b.location_id : existing.location_id;
    await checkLocation(role, locationId);
    if (id === req.user.id && (b.is_active === false || (b.role && b.role !== 'ADMIN'))) {
      throw new HttpError(400, 'You cannot deactivate or demote your own account');
    }
    const sets = [];
    const params = [];
    if (b.name !== undefined) (sets.push('name = ?'), params.push(b.name));
    if (b.phone !== undefined) (sets.push('phone = ?'), params.push(b.phone));
    if (b.role !== undefined) (sets.push('role = ?'), params.push(b.role));
    if (b.location_id !== undefined) (sets.push('location_id = ?'), params.push(b.location_id));
    if (b.is_active !== undefined) (sets.push('is_active = ?'), params.push(b.is_active ? 1 : 0));
    if (b.password) (sets.push('password_hash = ?'), params.push(await bcrypt.hash(b.password, 12)));
    if (sets.length) await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    if (b.is_active === false || b.password) {
      await revokeAllUserSessions(id);
    }
    res.json(await loadUser(id));
  }),
);

export default router;
