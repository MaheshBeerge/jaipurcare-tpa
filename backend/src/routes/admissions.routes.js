import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, recordAuditLog, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { admissionCreateSchema, admissionUpdateSchema, idParamSchema } from '../utils/schemas.js';
import { computeAdmissionQualityFlags } from '../services/dataQuality.service.js';

const router = express.Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { q, hospitalId, dischargeStatus, billingStatus, messyOnly } = req.query;
    const conditions = [];
    const params = [];

    if (req.user.role === 'patient') {
      params.push(req.user.patientId);
      conditions.push(`adm.patient_id = $${params.length}`);
    }
    if (hospitalId) {
      params.push(hospitalId);
      conditions.push(`adm.hospital_id = $${params.length}`);
    }
    if (dischargeStatus) {
      params.push(dischargeStatus);
      conditions.push(`adm.discharge_status = $${params.length}`);
    }
    if (billingStatus) {
      params.push(billingStatus);
      conditions.push(`adm.billing_status = $${params.length}`);
    }
    if (messyOnly === 'true') {
      conditions.push(`(adm.diagnosis_code IS NULL OR adm.discharge_status = 'missing_discharge' OR p.is_potential_duplicate = TRUE)`);
    }
    if (q) {
      params.push(`%${String(q).trim()}%`);
      const idx = params.length;
      conditions.push(
        `(p.full_name ILIKE $${idx} OR adm.ward ILIKE $${idx} OR adm.diagnosis_text ILIKE $${idx} OR COALESCE(adm.diagnosis_code, '') ILIKE $${idx})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT adm.*, p.full_name AS patient_name, p.external_mrn, p.is_potential_duplicate,
              h.name AS hospital_name, h.code AS hospital_code
       FROM admissions adm
       JOIN patients p ON p.id = adm.patient_id
       JOIN hospitals h ON h.id = adm.hospital_id
       ${where}
       ORDER BY adm.admitted_at DESC
       LIMIT 150`,
      params
    );

    return res.json({ items: result.rows, total: result.rows.length });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRole('staff', 'admin'),
  validateBody(admissionCreateSchema),
  async (req, res, next) => {
    try {
      const b = req.validatedBody;
      const pRes = await query('SELECT is_potential_duplicate FROM patients WHERE id = $1', [b.patientId]);
      if (pRes.rows.length === 0) {
        return next(new AppError(404, 'PATIENT_NOT_FOUND', 'Patient does not exist'));
      }

      const flags = computeAdmissionQualityFlags({
        diagnosisCode: b.diagnosisCode,
        diagnosisText: b.diagnosisText,
        admittedAt: b.admittedAt,
        dischargeDate: b.dischargeDate,
        dischargeStatus: b.dischargeStatus,
        isPotentialDuplicate: pRes.rows[0].is_potential_duplicate,
      });

      const result = await query(
        `INSERT INTO admissions (
          patient_id, hospital_id, admission_type, ward, bed_number,
          admitted_at, discharge_date, discharge_status, diagnosis_code, diagnosis_text,
          lab_tests, billed_amount_inr, approved_tpa_amount_inr, billing_status, data_quality_flags
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15::jsonb)
        RETURNING *`,
        [
          b.patientId,
          b.hospitalId,
          b.admissionType,
          b.ward,
          b.bedNumber || null,
          b.admittedAt,
          b.dischargeDate || null,
          b.dischargeStatus,
          b.diagnosisCode || null,
          b.diagnosisText,
          JSON.stringify(b.labTests || []),
          b.billedAmountInr,
          b.approvedTpaAmountInr,
          b.billingStatus,
          JSON.stringify(flags),
        ]
      );

      await recordAuditLog({
        req,
        action: 'ADMISSION_CREATED',
        entityType: 'admission',
        entityId: result.rows[0].id,
        details: { flags },
      });

      return res.status(201).json(result.rows[0]);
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
  validateBody(admissionUpdateSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const existingRes = await query(
        `SELECT adm.*, p.is_potential_duplicate
         FROM admissions adm JOIN patients p ON p.id = adm.patient_id
         WHERE adm.id = $1`,
        [id]
      );
      if (existingRes.rows.length === 0) {
        return next(new AppError(404, 'ADMISSION_NOT_FOUND', 'Admission record not found'));
      }
      const existing = existingRes.rows[0];
      const b = req.validatedBody;

      const merged = {
        diagnosisCode: b.diagnosisCode !== undefined ? b.diagnosisCode : existing.diagnosis_code,
        diagnosisText: b.diagnosisText !== undefined ? b.diagnosisText : existing.diagnosis_text,
        admittedAt: b.admittedAt !== undefined ? b.admittedAt : existing.admitted_at,
        dischargeDate: b.dischargeDate !== undefined ? b.dischargeDate : existing.discharge_date,
        dischargeStatus: b.dischargeStatus !== undefined ? b.dischargeStatus : existing.discharge_status,
        isPotentialDuplicate: existing.is_potential_duplicate,
      };
      const flags = computeAdmissionQualityFlags(merged);

      const fieldMap = {
        ward: 'ward',
        bedNumber: 'bed_number',
        admittedAt: 'admitted_at',
        dischargeDate: 'discharge_date',
        dischargeStatus: 'discharge_status',
        diagnosisCode: 'diagnosis_code',
        diagnosisText: 'diagnosis_text',
        billedAmountInr: 'billed_amount_inr',
        approvedTpaAmountInr: 'approved_tpa_amount_inr',
        billingStatus: 'billing_status',
      };

      const sets = [];
      const params = [];
      for (const [k, col] of Object.entries(fieldMap)) {
        if (b[k] !== undefined) {
          params.push(b[k]);
          sets.push(`${col} = $${params.length}`);
        }
      }
      if (b.labTests !== undefined) {
        params.push(JSON.stringify(b.labTests));
        sets.push(`lab_tests = $${params.length}::jsonb`);
      }
      params.push(JSON.stringify(flags));
      sets.push(`data_quality_flags = $${params.length}::jsonb`);
      params.push(id);

      const updated = await query(
        `UPDATE admissions SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
        params
      );

      await recordAuditLog({
        req,
        action: 'ADMISSION_UPDATED',
        entityType: 'admission',
        entityId: id,
        details: { flags },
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
      const result = await query('DELETE FROM admissions WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) {
        return next(new AppError(404, 'ADMISSION_NOT_FOUND', 'Admission record not found'));
      }
      await recordAuditLog({
        req,
        action: 'ADMISSION_DELETED',
        entityType: 'admission',
        entityId: id,
      });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
