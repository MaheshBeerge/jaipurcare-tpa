import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { enqueueJob, processNextJob } from '../services/jobQueue.service.js';

const router = express.Router();

router.get('/', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, job_type, payload, status, attempts, last_error, created_at, completed_at
       FROM background_jobs
       ORDER BY created_at DESC
       LIMIT 40`
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/data-quality-scan', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const job = await enqueueJob('DATA_QUALITY_SCAN', { triggeredBy: 'admin_dashboard' });
    const processed = await processNextJob();
    return res.status(202).json({ job, processed });
  } catch (err) {
    return next(err);
  }
});

export default router;
