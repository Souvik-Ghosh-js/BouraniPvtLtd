import { z } from 'zod';

/** Optional trimmed string; '' becomes null. */
export const optStr = (max = 255) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      const t = v.trim();
      return t === '' ? null : t.slice(0, max);
    });

export const id = z.coerce.number().int().positive();
export const optId = z
  .union([z.coerce.number().int().positive(), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const money = z.coerce.number().min(0).max(100000000);

export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));

export const idArray = z.array(z.coerce.number().int().positive()).max(5000).optional().default([]);
export const codeArray = z.array(z.string().trim().min(1).max(40)).max(5000).optional().default([]);

export const LOCATION_TYPES = ['WAREHOUSE', 'COMPANY_STORE', 'FRANCHISE', 'WHOLESALE'];
export const ROLES = ['ADMIN', 'WAREHOUSE', 'STORE'];
export const PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'CREDIT_NOTE'];
export const ITEM_STATUSES = ['IN_STOCK', 'SOLD', 'RETURNED_TO_VENDOR', 'DAMAGED', 'WHOLESALE_DISPATCHED'];

export const boolish = z
  .union([z.boolean(), z.literal(0), z.literal(1), z.literal('0'), z.literal('1'), z.literal('true'), z.literal('false')])
  .transform((v) => v === true || v === 1 || v === '1' || v === 'true');
