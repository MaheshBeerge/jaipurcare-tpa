import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, recordAuditLog } from '../middleware/auth.js';
import { uploadMiddleware } from '../middleware/upload.js';
import { validateParams } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { idParamSchema } from '../utils/schemas.js';

const router = express.Router();
const VALID_ENTITY_TYPES = new Set(['patient', 'appointment', 'prescription', 'admission']);
const VALID_CATEGORIES = new Set(['lab_report', 'prescription_scan', 'insurance_card', 'discharge_summary']);

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { entityType, entityId } = req.query;
    const conditions = [];
    const params = [];

    if (entityType) {
      params.push(entityType);
      conditions.push(`entity_type = $${params.length}`);
    }
    if (entityId) {
      params.push(entityId);
      conditions.push(`entity_id = $${params.length}`);
    }
    if (req.user.role === 'patient') {
      params.push(req.user.id);
      params.push(req.user.patientId);
      conditions.push(`(uploaded_by = $${params.length - 1} OR (entity_type = 'patient' AND entity_id = $${params.length}))`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT id, entity_type, entity_id, uploaded_by, original_filename, mime_type, size_bytes, category, created_at
       FROM attachments
       ${where}
       ORDER BY created_at DESC
       LIMIT 50`,
      params
    );

    return res.json({ items: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/', authenticate, uploadMiddleware.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return next(new AppError(400, 'FILE_REQUIRED', 'Please select a file to upload'));
    }

    const entityType = req.body.entityType || 'patient';
    const entityId = req.body.entityId || req.user.patientId;
    const category = VALID_CATEGORIES.has(req.body.category) ? req.body.category : 'lab_report';

    if (!VALID_ENTITY_TYPES.has(entityType)) {
      return next(new AppError(400, 'INVALID_ENTITY_TYPE', 'Invalid attachment entityType'));
    }
    if (!entityId) {
      return next(new AppError(400, 'ENTITY_ID_REQUIRED', 'entityId is required'));
    }
    if (req.user.role === 'patient' && entityType === 'patient' && entityId !== req.user.patientId) {
      return next(new AppError(403, 'FORBIDDEN', 'Patients can only upload files to their own profile'));
    }

    const result = await query(
      `INSERT INTO attachments (entity_type, entity_id, uploaded_by, original_filename, mime_type, size_bytes, category, file_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, entity_type, entity_id, original_filename, mime_type, size_bytes, category, created_at`,
      [
        entityType,
        entityId,
        req.user.id,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        category,
        req.file.buffer,
      ]
    );

    await recordAuditLog({
      req,
      action: 'FILE_UPLOADED',
      entityType,
      entityId,
      details: { filename: req.file.originalname, mimeType: req.file.mimetype, sizeBytes: req.file.size },
    });

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/download', authenticate, validateParams(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.validatedParams;
    const result = await query('SELECT * FROM attachments WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return next(new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found'));
    }
    const file = result.rows[0];
    if (
      req.user.role === 'patient' &&
      file.uploaded_by !== req.user.id &&
      !(file.entity_type === 'patient' && file.entity_id === req.user.patientId)
    ) {
      return next(new AppError(403, 'FORBIDDEN', 'You cannot access this attachment'));
    }

    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${file.original_filename.replace(/"/g, '')}"`);
    return res.send(file.file_data);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', authenticate, validateParams(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.validatedParams;
    const existing = await query('SELECT id, uploaded_by FROM attachments WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return next(new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found'));
    }
    if (req.user.role === 'patient' && existing.rows[0].uploaded_by !== req.user.id) {
      return next(new AppError(403, 'FORBIDDEN', 'Cannot delete another user attachment'));
    }
    await query('DELETE FROM attachments WHERE id = $1', [id]);
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
});

export default router;
