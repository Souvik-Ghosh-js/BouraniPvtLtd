import { ZodError } from 'zod';
import { HttpError } from '../utils/http.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function zodMessage(err) {
  const first = err.issues[0];
  if (!first) return 'Invalid request';
  const path = first.path.join('.');
  return path ? `${path}: ${first.message}` : first.message;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: zodMessage(err), details: err.issues });
  }
  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.details !== undefined) body.details = err.details;
    return res.status(err.status).json(body);
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }
  if (err && err.code === 'ER_DUP_ENTRY') {
    const m = /for key '([^']+)'/.exec(err.sqlMessage || '');
    const key = m ? m[1].split('.').pop() : '';
    let what = 'record';
    if (/email/i.test(key)) what = 'email';
    else if (/code/i.test(key)) what = 'code';
    else if (/phone/i.test(key)) what = 'phone number';
    else if (/uq_slab/i.test(key)) what = 'price slab';
    return res.status(409).json({ error: `A ${what} with the same value already exists` });
  }
  if (err && err.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ error: 'A referenced record does not exist' });
  }
  if (err && (err.code === 'ECONNREFUSED' || err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ER_ACCESS_DENIED_ERROR')) {
    console.error('[db]', err.code, err.message);
    return res.status(503).json({ error: 'Database is unavailable. Please try again shortly.' });
  }
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Something went wrong on the server' });
}
