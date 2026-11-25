import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { getAdminAnalytics } from '../services/analytics.service.js';
import { query } from '../db/pool.js';

const router = express.Router();

router.get('/dashboard', authenticate, requireRole('admin', 'staff'), async (req, res, next) => {
  try {
    const hospitalId = req.query.hospitalId || null;
    const analytics = await getAdminAnalytics(hospitalId);
    return res.json(analytics);
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT al.id, al.actor_role, al.action, al.entity_type, al.entity_id, al.details, al.created_at,
              u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT 50`
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/notifications', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, recipient_email, subject, body_preview, delivery_mode, status, created_at
       FROM notification_logs
       ORDER BY created_at DESC
       LIMIT 30`
    );
    return res.json({ items: result.rows });
  } catch (err) {
    return next(err);
  }
});

export default router;
