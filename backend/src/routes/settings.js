import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { getSettingsWithFlags, updateSettings } from '../services/settings.js';

const router = Router();
router.use(requireRole('ADMIN'));

const str = z.union([z.string().max(1000), z.null()]).optional();
const days = z.coerce.number().int().min(1).max(3650).optional();

const schema = z
  .object({
    company_name: z.string().trim().min(1).max(150).optional(),
    company_address: str,
    company_phone: str,
    company_gstin: str,
    invoice_footer: str,
    dead_stock_days: days,
    exchange_alert_days: days,
    credit_note_validity_days: days,
  })
  .passthrough();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await getSettingsWithFlags());
  }),
);

router.put(
  '/',
  validate(schema),
  asyncHandler(async (req, res) => {
    const patch = { ...req.body };
    delete patch.whatsapp_enabled;
    res.json(await updateSettings(patch));
  }),
);

export default router;
