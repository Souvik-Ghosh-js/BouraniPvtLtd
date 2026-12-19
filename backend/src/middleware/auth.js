import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError } from '../utils/http.js';

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role, location_id: user.location_id ?? null }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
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

export async function requireAuth(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(h);
    if (!m) throw new HttpError(401, 'Please log in to continue');
    let payload;
    try {
      payload = jwt.verify(m[1], config.jwt.secret);
    } catch {
      throw new HttpError(401, 'Your session has expired. Please log in again.');
    }
    const user = await loadUser(payload.id);
    if (!user) throw new HttpError(401, 'User no longer exists');
    if (!user.is_active) throw new HttpError(401, 'Your account has been deactivated');
    req.user = user;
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
