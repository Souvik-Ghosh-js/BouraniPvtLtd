import crypto from 'node:crypto';
import { query } from '../db.js';
import { HttpError } from '../utils/http.js';

function normalizeKey(prefix, raw) {
  const safe = String(raw || 'unknown').trim().toLowerCase();
  const base = `${prefix}:${safe}`;
  if (base.length <= 128) return base;
  const h = crypto.createHash('sha256').update(base).digest('hex').slice(0, 32);
  return `${prefix}:h:${h}`;
}

/**
 * Increment a single persistent DB rate-limit bucket and throw 429 if exceeded.
 * Shared across API restarts and multiple worker processes via MySQL `auth_rate_limits`.
 */
export async function checkRateLimitBucket({ key, windowMs, limit, message }) {
  const windowSec = Math.max(1, Math.round(windowMs / 1000));
  await query(
    `INSERT INTO auth_rate_limits (rate_key, attempts, window_start, blocked_until)
     VALUES (?, 1, NOW(), NULL)
     ON DUPLICATE KEY UPDATE
       attempts = IF(window_start < DATE_SUB(NOW(), INTERVAL ? SECOND), 1, attempts + 1),
       window_start = IF(window_start < DATE_SUB(NOW(), INTERVAL ? SECOND), NOW(), window_start),
       blocked_until = IF(
         IF(window_start < DATE_SUB(NOW(), INTERVAL ? SECOND), 1, attempts + 1) > ?,
         DATE_ADD(NOW(), INTERVAL ? SECOND),
         NULL
       )`,
    [key, windowSec, windowSec, windowSec, limit, windowSec],
  );
  const [row] = await query(
    'SELECT attempts, blocked_until, TIMESTAMPDIFF(SECOND, NOW(), DATE_ADD(window_start, INTERVAL ? SECOND)) AS retry_after FROM auth_rate_limits WHERE rate_key = ?',
    [windowSec, key],
  );
  if (row && Number(row.attempts) > limit) {
    const err = new HttpError(429, message || 'Too many requests. Please try again shortly.');
    err.retryAfter = Math.max(1, Number(row.retry_after || windowSec));
    throw err;
  }
}

export async function clearRateLimitBucket(prefix, raw) {
  const key = normalizeKey(prefix, raw);
  await query('DELETE FROM auth_rate_limits WHERE rate_key = ?', [key]);
}

/**
 * Express middleware factory for persistent DB-backed rate limiting.
 * Supports one or more bucket checks per request via `buckets(req)`.
 */
export function dbRateLimit({ buckets, message }) {
  return async (req, res, next) => {
    try {
      const list = buckets(req).filter((b) => b && b.raw !== undefined && b.raw !== null && String(b.raw).trim() !== '');
      for (const b of list) {
        const key = normalizeKey(b.prefix, b.raw);
        await checkRateLimitBucket({
          key,
          windowMs: b.windowMs,
          limit: b.limit,
          message: b.message || message,
        });
      }
      next();
    } catch (err) {
      if (err && err.status === 429 && err.retryAfter) {
        res.setHeader('Retry-After', String(err.retryAfter));
      }
      next(err);
    }
  };
}
