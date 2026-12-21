import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler } from '../utils/http.js';
import { SLAB_SELECT, SLAB_ORDER, mapSlab, LOCATION_COLS, mapLocation, mapLocationPublic } from '../utils/mappers.js';
import { getSettings, metaSubset } from '../services/settings.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [categories, slabs, locations, settings] = await Promise.all([
      query("SELECT id, code, name FROM categories ORDER BY code = 'S' DESC, code"),
      query(`${SLAB_SELECT} ${SLAB_ORDER}`),
      query(`SELECT ${LOCATION_COLS} FROM locations WHERE is_active = 1 ORDER BY type = 'WAREHOUSE' DESC, name`),
      getSettings(),
    ]);
    const isStore = req.user.role === 'STORE';
    res.json({
      categories,
      slabs: slabs.map(mapSlab),
      // Store staff only receive contact details for their own location.
      locations: locations.map((l) => (isStore && l.id !== req.user.location_id ? mapLocationPublic(l) : mapLocation(l))),
      settings: metaSubset(settings),
    });
  }),
);

export default router;
