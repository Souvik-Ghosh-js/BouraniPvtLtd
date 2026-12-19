/**
 * Validate req.body (or another part) against a zod schema; replaces it with the parsed value.
 * ZodErrors are forwarded to the error middleware (→ 400).
 */
export const validate =
  (schema, part = 'body') =>
  (req, _res, next) => {
    const r = schema.safeParse(req[part] ?? {});
    if (!r.success) return next(r.error);
    if (part === 'query') {
      req.validatedQuery = r.data;
    } else {
      req[part] = r.data;
    }
    next();
  };
