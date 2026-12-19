// LOCAL DEV MODE ONLY: after every successful non-GET request, schedule a (debounced) JSON snapshot.
import { markDirty } from './snapshot.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function snapshotOnWrite(req, res, next) {
  if (!READ_METHODS.has(req.method)) {
    res.on('finish', () => {
      if (res.statusCode < 400) markDirty();
    });
  }
  next();
}
