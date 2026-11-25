import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, recordAuditLog, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  idParamSchema,
  prescriptionCreateSchema,
  prescriptionUpdateSchema,
} from '../utils/schemas.js';
import { enqueueJob } from '../services/jobQueue.service.js';
import { suggestIcdCode } from '../services/dataQuality.service.js';

const router = express.Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { q, status, hospitalId, uncodedOnly } = req.query;
    const conditions = [];
    const params = [];

    if (req.user.role === 'patient') {
      params.push(req.user.patientId);
      conditions.push(`rx.patient_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`rx.status = $${params.length}`);
    }
    if (hospitalId) {
      params.push(hospitalId);
      conditions.push(`rx.hospital_id = $${params.length}`);
    }
    if (uncodedOnly === 'true') {
      conditions.push('rx.diagnosis_code IS NULL');
    }
    if (q) {
      params.push(`%${String(q).trim()}%`);
      const idx = params.length;
      conditions.push(
        `(p.full_name ILIKE $${idx} OR rx.doctor_name ILIKE $${idx} OR rx.diagnosis_text ILIKE $${idx} OR COALESCE(rx.diagnosis_code, '') ILIKE $${idx})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT rx.*, p.full_name AS patient_name, p.external_mrn, h.name AS hospital_name, h.code AS hospital_code
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       JOIN hospitals h ON h.id = rx.hospital_id
       ${where}
       ORDER BY rx.issued_at DESC
       LIMIT 100`,
      params
    );

    const items = result.rows.map((row) => ({
      ...row,
      suggestedIcd: !row.diagnosis_code ? suggestIcdCode(row.diagnosis_text) : null,
    }));

    return res.json({ items, total: items.length });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authenticate, validateParams(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.validatedParams;
    const result = await query(
      `SELECT rx.*, p.full_name AS patient_name, p.tpa_member_id, h.name AS hospital_name
       FROM prescriptions rx
       JOIN patients p ON p.id = rx.patient_id
       JOIN hospitals h ON h.id = rx.hospital_id
       WHERE rx.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return next(new AppError(404, 'PRESCRIPTION_NOT_FOUND', 'E-Prescription not found'));
    }
    const rx = result.rows[0];
    if (req.user.role === 'patient' && rx.patient_id !== req.user.patientId) {
      return next(new AppError(403, 'FORBIDDEN', 'Patients can only view their own prescriptions'));
    }
    return res.json(rx);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRole('staff', 'admin'),
  validateBody(prescriptionCreateSchema),
  async (req, res, next) => {
    try {
      const b = req.validatedBody;
      const normalized = Boolean(b.diagnosisCode && b.diagnosisCode.trim());

      const result = await query(
        `INSERT INTO prescriptions (
          appointment_id, patient_id, hospital_id, doctor_name,
          diagnosis_code, diagnosis_text, diagnosis_normalized,
          medications, lab_orders, notes, status, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12)
        RETURNING *`,
        [
          b.appointmentId || null,
          b.patientId,
          b.hospitalId,
          b.doctorName,
          b.diagnosisCode || null,
          b.diagnosisText,
          normalized,
          JSON.stringify(b.medications),
          JSON.stringify(b.labOrders || []),
          b.notes || null,
          b.status || 'issued',
          req.user.id,
        ]
      );

      const created = result.rows[0];
      await enqueueJob('GENERATE_RX_SUMMARY', { prescriptionId: created.id });

      const userRow = await query('SELECT email FROM users WHERE patient_id = $1 LIMIT 1', [b.patientId]);
      if (userRow.rows[0]?.email) {
        await enqueueJob('SEND_EMAIL', {
          to: userRow.rows[0].email,
          subject: `New E-Prescription from ${b.doctorName}`,
          text: `Your e-prescription for "${b.diagnosisText}" has been issued with ${b.medications.length} medication(s).`,
        });
      }

      await recordAuditLog({
        req,
        action: 'PRESCRIPTION_CREATED',
        entityType: 'prescription',
        entityId: created.id,
        details: { diagnosisCode: created.diagnosis_code, hasFreeTextOnly: !normalized },
      });

      return res.status(201).json(created);
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authenticate,
  requireRole('staff', 'admin'),
  validateParams(idParamSchema),
  validateBody(prescriptionUpdateSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const b = req.validatedBody;
      const sets = [];
      const params = [];

      if (b.diagnosisCode !== undefined) {
        params.push(b.diagnosisCode || null);
        sets.push(`diagnosis_code = $${params.length}`);
        params.push(Boolean(b.diagnosisCode && b.diagnosisCode.trim()));
        sets.push(`diagnosis_normalized = $${params.length}`);
      }
      if (b.diagnosisText !== undefined) {
        params.push(b.diagnosisText);
        sets.push(`diagnosis_text = $${params.length}`);
      }
      if (b.medications !== undefined) {
        params.push(JSON.stringify(b.medications));
        sets.push(`medications = $${params.length}::jsonb`);
      }
      if (b.labOrders !== undefined) {
        params.push(JSON.stringify(b.labOrders));
        sets.push(`lab_orders = $${params.length}::jsonb`);
      }
      if (b.notes !== undefined) {
        params.push(b.notes);
        sets.push(`notes = $${params.length}`);
      }
      if (b.status !== undefined) {
        params.push(b.status);
        sets.push(`status = $${params.length}`);
      }
      if (sets.length === 0) {
        return next(new AppError(400, 'NO_CHANGES', 'No valid fields provided'));
      }

      params.push(id);
      const updated = await query(
        `UPDATE prescriptions SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
        params
      );
      if (updated.rows.length === 0) {
        return next(new AppError(404, 'PRESCRIPTION_NOT_FOUND', 'E-Prescription not found'));
      }

      await recordAuditLog({
        req,
        action: 'PRESCRIPTION_UPDATED',
        entityType: 'prescription',
        entityId: id,
        details: { fields: Object.keys(b) },
      });

      return res.json(updated.rows[0]);
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  '/:id',
  authenticate,
  requireRole('admin'),
  validateParams(idParamSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const result = await query('DELETE FROM prescriptions WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) {
        return next(new AppError(404, 'PRESCRIPTION_NOT_FOUND', 'E-Prescription not found'));
      }
      await recordAuditLog({
        req,
        action: 'PRESCRIPTION_DELETED',
        entityType: 'prescription',
        entityId: id,
      });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
