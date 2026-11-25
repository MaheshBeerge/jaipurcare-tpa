import express from 'express';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticate, async (_req, res, next) => {
  try {
    const result = await query(
      'SELECT id, code, name, area, total_beds, icu_beds, phone FROM hospitals ORDER BY code ASC'
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return next(err);
  }
});

export default router;
