import crypto from 'node:crypto';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError } from '../utils/http.js';

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function setSessionCookie(res, rawToken) {
  res.cookie(config.session.cookieName, rawToken, {
    httpOnly: true,
    sameSite: config.session.sameSite,
    secure: config.session.secure,
    path: '/',
    maxAge: config.session.ttlMs,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.session.cookieName, {
    httpOnly: true,
    sameSite: config.session.sameSite,
    secure: config.session.secure,
    path: '/',
  });
}

/** Create a revocable server-side session row and return the opaque token. */
export async function createSession(user, req) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + config.session.ttlMs);
  const ip = String(req?.ip || req?.socket?.remoteAddress || '').slice(0, 64) || null;
  const ua = String(req?.headers?.['user-agent'] || '').slice(0, 255) || null;
  await query(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?)`,
    [tokenHash, user.id, expiresAt, ip, ua],
  );
  // Best-effort cleanup of long-expired sessions for this user.
  query('DELETE FROM user_sessions WHERE user_id = ? AND expires_at < DATE_SUB(NOW(), INTERVAL 7 DAY)', [user.id]).catch(() => {});
  return { token: rawToken, tokenHash, expiresAt };
}

export async function revokeSessionByHash(tokenHash) {
  if (!tokenHash) return;
  await query('UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = ? AND revoked_at IS NULL', [tokenHash]);
}

export async function revokeAllUserSessions(userId, { exceptTokenHash = null } = {}) {
  if (!userId) return;
  if (exceptTokenHash) {
    await query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL AND token_hash <> ?',
      [userId, exceptTokenHash],
    );
  } else {
    await query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
  }
}

export const USER_SELECT = `
  SELECT u.id, u.name, u.email, u.phone, u.role, u.location_id, l.name AS location_name, l.type AS location_type,
         u.is_active, u.last_login_at
    FROM users u
    LEFT JOIN locations l ON l.id = u.location_id`;

export function mapUser(r) {
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    role: r.role,
    location_id: r.location_id,
    location_name: r.location_name ?? null,
    location_type: r.location_type ?? null,
    is_active: !!r.is_active,
    last_login_at: r.last_login_at,
  };
}

export async function loadUser(id) {
  const rows = await query(`${USER_SELECT} WHERE u.id = ?`, [id]);
  return mapUser(rows[0]);
}

export function extractSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  const fromCookie = cookies[config.session.cookieName];
  if (fromCookie) return fromCookie;
  const h = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : null;
}

export async function requireAuth(req, res, next) {
  try {
    const rawToken = extractSessionToken(req);
    if (!rawToken) throw new HttpError(401, 'Please log in to continue');
    const tokenHash = hashSessionToken(rawToken);
    const rows = await query(
      `SELECT id, user_id, expires_at, revoked_at
         FROM user_sessions
        WHERE token_hash = ? LIMIT 1`,
      [tokenHash],
    );
    const session = rows[0];
    if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
      clearSessionCookie(res);
      throw new HttpError(401, 'Your session has expired. Please log in again.');
    }
    const user = await loadUser(session.user_id);
    if (!user) {
      clearSessionCookie(res);
      throw new HttpError(401, 'User no longer exists');
    }
    if (!user.is_active) {
      await revokeAllUserSessions(user.id);
      clearSessionCookie(res);
      throw new HttpError(401, 'Your account has been deactivated');
    }
    req.user = user;
    req.sessionTokenHash = tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have permission to do this'));
    next();
  };

/**
 * Resolve the effective location filter for a request.
 * STORE users are always forced to their own location.
 */
export function scopedLocation(req, requested) {
  if (req.user.role === 'STORE') return req.user.location_id;
  if (requested === undefined || requested === null || requested === '') return undefined;
  const n = Number(requested);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export const isStore = (req) => req.user?.role === 'STORE';
export const canSeeCost = (req) => req.user?.role === 'ADMIN' || req.user?.role === 'WAREHOUSE';
