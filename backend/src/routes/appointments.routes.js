import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, recordAuditLog, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  appointmentCreateSchema,
  appointmentUpdateSchema,
  idParamSchema,
} from '../utils/schemas.js';
import { enqueueJob } from '../services/jobQueue.service.js';

const router = express.Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { q, status, hospitalId, visitType, fromDate, toDate } = req.query;
    const conditions = [];
    const params = [];

    if (req.user.role === 'patient') {
      params.push(req.user.patientId);
      conditions.push(`a.patient_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`a.status = $${params.length}`);
    }
    if (hospitalId) {
      params.push(hospitalId);
      conditions.push(`a.hospital_id = $${params.length}`);
    }
    if (visitType) {
      params.push(visitType);
      conditions.push(`a.visit_type = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conditions.push(`a.scheduled_at >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`a.scheduled_at <= $${params.length}`);
    }
    if (q) {
      params.push(`%${String(q).trim()}%`);
      const idx = params.length;
      conditions.push(
        `(p.full_name ILIKE $${idx} OR a.doctor_name ILIKE $${idx} OR a.department ILIKE $${idx} OR a.chief_complaint ILIKE $${idx})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT a.*, p.full_name AS patient_name, p.external_mrn, h.name AS hospital_name, h.code AS hospital_code
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN hospitals h ON h.id = a.hospital_id
       ${where}
       ORDER BY a.scheduled_at DESC
       LIMIT 100`,
      params
    );

    return res.json({ items: result.rows, total: result.rows.length });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authenticate, validateParams(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.validatedParams;
    const result = await query(
      `SELECT a.*, p.full_name AS patient_name, h.name AS hospital_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN hospitals h ON h.id = a.hospital_id
       WHERE a.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return next(new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found'));
    }
    const row = result.rows[0];
    if (req.user.role === 'patient' && row.patient_id !== req.user.patientId) {
      return next(new AppError(403, 'FORBIDDEN', 'You can only view your own appointments'));
    }
    return res.json(row);
  } catch (err) {
    return next(err);
  }
});

router.post('/', authenticate, validateBody(appointmentCreateSchema), async (req, res, next) => {
  try {
    const b = req.validatedBody;
    const targetPatientId = req.user.role === 'patient' ? req.user.patientId : b.patientId;
    if (!targetPatientId) {
      return next(new AppError(400, 'PATIENT_REQUIRED', 'Patient profile is required to book an appointment'));
    }

    const result = await query(
      `INSERT INTO appointments (
        patient_id, hospital_id, doctor_name, department, scheduled_at,
        visit_type, status, chief_complaint, triage_notes, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,'scheduled',$7,$8,$9)
      RETURNING *`,
      [
        targetPatientId,
        b.hospitalId,
        b.doctorName,
        b.department,
        b.scheduledAt,
        b.visitType,
        b.chiefComplaint,
        b.triageNotes || null,
        req.user.id,
      ]
    );

    const appt = result.rows[0];
    await enqueueJob('SEND_EMAIL', {
      to: req.user.email,
      subject: `Appointment Confirmed with ${b.doctorName}`,
      text: `Your ${b.visitType} appointment in ${b.department} is scheduled for ${b.scheduledAt}.`,
    });

    await recordAuditLog({
      req,
      action: 'APPOINTMENT_CREATED',
      entityType: 'appointment',
      entityId: appt.id,
      details: { visitType: b.visitType, department: b.department },
    });

    return res.status(201).json(appt);
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id',
  authenticate,
  validateParams(idParamSchema),
  validateBody(appointmentUpdateSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const existing = await query('SELECT * FROM appointments WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return next(new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found'));
      }
      const appt = existing.rows[0];
      if (req.user.role === 'patient') {
        if (appt.patient_id !== req.user.patientId) {
          return next(new AppError(403, 'FORBIDDEN', 'Cannot modify another patient appointment'));
        }
        if (req.validatedBody.status && !['cancelled'].includes(req.validatedBody.status)) {
          return next(new AppError(403, 'FORBIDDEN', 'Patients can only cancel appointments'));
        }
      }

      const b = req.validatedBody;
      const fieldMap = {
        doctorName: 'doctor_name',
        department: 'department',
        scheduledAt: 'scheduled_at',
        visitType: 'visit_type',
        status: 'status',
        chiefComplaint: 'chief_complaint',
        triageNotes: 'triage_notes',
      };
      const sets = [];
      const params = [];
      for (const [k, col] of Object.entries(fieldMap)) {
        if (b[k] !== undefined) {
          params.push(b[k]);
          sets.push(`${col} = $${params.length}`);
        }
      }
      if (sets.length === 0) {
        return next(new AppError(400, 'NO_CHANGES', 'No valid fields provided'));
      }
      params.push(id);
      const updated = await query(
        `UPDATE appointments SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
        params
      );

      await recordAuditLog({
        req,
        action: 'APPOINTMENT_UPDATED',
        entityType: 'appointment',
        entityId: id,
        details: { status: b.status || appt.status },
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
  requireRole('staff', 'admin', 'patient'),
  validateParams(idParamSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const existing = await query('SELECT * FROM appointments WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return next(new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found'));
      }
      if (req.user.role === 'patient' && existing.rows[0].patient_id !== req.user.patientId) {
        return next(new AppError(403, 'FORBIDDEN', 'Cannot delete another patient appointment'));
      }
      await query('DELETE FROM appointments WHERE id = $1', [id]);
      await recordAuditLog({
        req,
        action: 'APPOINTMENT_DELETED',
        entityType: 'appointment',
        entityId: id,
      });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
