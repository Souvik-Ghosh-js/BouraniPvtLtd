import { z } from 'zod';
import { KNOWN_WEAK_PASSWORDS } from '../config.js';

export const PASSWORD_RULE_MESSAGE =
  'Password must be at least 10 characters and include uppercase, lowercase, a number, and a special character';

export function checkPasswordStrength(password) {
  const s = String(password ?? '');
  if (s.length < 10) return 'Password must be at least 10 characters';
  if (s.length > 200) return 'Password must be at most 200 characters';
  if (KNOWN_WEAK_PASSWORDS.has(s.toLowerCase())) return 'This password is too common or publicly known. Choose a stronger password.';
  if (!/[a-z]/.test(s)) return 'Password must contain at least one lowercase letter';
  if (!/[A-Z]/.test(s)) return 'Password must contain at least one uppercase letter';
  if (!/\d/.test(s)) return 'Password must contain at least one number';
  if (!/[^A-Za-z0-9]/.test(s)) return 'Password must contain at least one special character';
  return null;
}

export const strongPasswordSchema = z.string().superRefine((val, ctx) => {
  const err = checkPasswordStrength(val);
  if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
});
