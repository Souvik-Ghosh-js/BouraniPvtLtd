export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const forbidden = (msg = 'You do not have permission to do this') => new HttpError(403, msg);
export const conflict = (msg, details) => new HttpError(409, msg, details);

/** Wrap an async route handler so rejections reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/** Parse pagination query params. */
export function paging(query) {
  let page = parseInt(query.page, 10);
  let pageSize = parseInt(query.pageSize, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(pageSize) || pageSize < 1) pageSize = 25;
  if (pageSize > 200) pageSize = 200;
  return { page, pageSize, offset: (page - 1) * pageSize, limit: pageSize };
}

export const bool = (v) => v === 1 || v === true || v === '1';

/** Optional integer from a query string (undefined when empty/invalid). */
export function optInt(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) ? n : undefined;
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
