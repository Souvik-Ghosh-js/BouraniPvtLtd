import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import {
  requireAuth,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  extractSessionToken,
  hashSessionToken,
  revokeSessionByHash,
  revokeAllUserSessions,
  loadUser,
} from '../middleware/auth.js';
import { dbRateLimit, clearRateLimitBucket } from '../middleware/rateLimit.js';
import { strongPasswordSchema } from '../utils/passwords.js';

const router = Router();

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(120),
  password: z.string().min(1).max(200),
});

// Shared persistent DB limiter: throttles both by IP and by target email so
// restarting the API or spoofing X-Forwarded-For cannot reset/bypass throttling.
const loginLimiter = dbRateLimit({
  message: 'Too many login attempts. Please try again in a few minutes.',
  buckets: (req) => [
    { prefix: 'login:ip', raw: req.ip, windowMs: LOGIN_WINDOW_MS, limit: 20 },
    {
      prefix: 'login:email',
      raw: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '',
      windowMs: LOGIN_WINDOW_MS,
      limit: 10,
    },
  ],
});

router.post(
  '/login',
  validate(loginSchema),
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const rows = await query('SELECT id, password_hash, is_active FROM users WHERE email = ?', [email]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(password, u.password_hash))) {
      throw new HttpError(401, 'Invalid email or password');
    }
    if (!u.is_active) throw new HttpError(403, 'Your account has been deactivated. Contact head office.');
    await clearRateLimitBucket('login:email', email);
    await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [u.id]);
    const user = await loadUser(u.id);
    const { token, expiresAt } = await createSession(user, req);
    setSessionCookie(res, token);
    // Browser apps rely strictly on the HttpOnly cookie; no bearer token is needed in localStorage.
    res.json({ user, expires_at: expiresAt.toISOString() });
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const rawToken = extractSessionToken(req);
    if (rawToken) await revokeSessionByHash(hashSessionToken(rawToken));
    clearSessionCookie(res);
    res.json({ ok: true });
  }),
);

router.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await revokeAllUserSessions(req.user.id);
    clearSessionCookie(res);
    res.json({ ok: true });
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
  new_password: strongPasswordSchema,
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
    const hash = await bcrypt.hash(req.body.new_password, 12);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    // Revoke all other sessions for this user immediately.
    await revokeAllUserSessions(req.user.id, { exceptTokenHash: req.sessionTokenHash });
    res.json({ ok: true });
  }),
);

export default router;
