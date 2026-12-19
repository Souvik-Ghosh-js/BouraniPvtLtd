import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, signToken, loadUser } from '../middleware/auth.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in a few minutes.' },
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(120),
  password: z.string().min(1).max(200),
});

router.post(
  '/login',
  loginLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const rows = await query('SELECT id, password_hash, is_active FROM users WHERE email = ?', [email]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(password, u.password_hash))) {
      throw new HttpError(401, 'Invalid email or password');
    }
    if (!u.is_active) throw new HttpError(403, 'Your account has been deactivated. Contact head office.');
    await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [u.id]);
    const user = await loadUser(u.id);
    res.json({ token: signToken(user), user });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(req.user);
  }),
);

const changeSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(6, 'New password must be at least 6 characters').max(200),
});

router.post(
  '/change-password',
  requireAuth,
  validate(changeSchema),
  asyncHandler(async (req, res) => {
    const [u] = await query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!u || !(await bcrypt.compare(req.body.current_password, u.password_hash))) {
      throw new HttpError(400, 'Current password is incorrect');
    }
    const hash = await bcrypt.hash(req.body.new_password, 10);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ ok: true });
  }),
);

export default router;
