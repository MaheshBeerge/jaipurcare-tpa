import express from 'express';
import { query } from '../db/pool.js';
import { authenticate, recordAuditLog, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { idParamSchema, patientCreateSchema, patientUpdateSchema } from '../utils/schemas.js';

const router = express.Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const { q, hospitalId, duplicateOnly, gender } = req.query;
    const conditions = [];
    const params = [];

    if (req.user.role === 'patient') {
      params.push(req.user.patientId);
      conditions.push(`p.id = $${params.length}`);
    }

    if (q) {
      params.push(`%${String(q).trim()}%`);
      const idx = params.length;
      conditions.push(`(p.full_name ILIKE $${idx} OR p.external_mrn ILIKE $${idx} OR p.phone ILIKE $${idx} OR p.policy_number ILIKE $${idx} OR p.tpa_member_id ILIKE $${idx})`);
    }
    if (hospitalId) {
      params.push(hospitalId);
      conditions.push(`p.hospital_id = $${params.length}`);
    }
    if (gender) {
      params.push(gender);
      conditions.push(`p.gender = $${params.length}`);
    }
    if (duplicateOnly === 'true') {
      conditions.push('p.is_potential_duplicate = TRUE');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT p.*, h.name AS hospital_name, h.code AS hospital_code
      FROM patients p
      JOIN hospitals h ON h.id = p.hospital_id
      ${where}
      ORDER BY p.created_at DESC
      LIMIT 100
    `;
    const result = await query(sql, params);
    return res.json({ items: result.rows, total: result.rows.length });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authenticate, validateParams(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.validatedParams;
    if (req.user.role === 'patient' && req.user.patientId !== id) {
      return next(new AppError(403, 'FORBIDDEN', 'Patients can only view their own profile'));
    }

    const result = await query(
      `SELECT p.*, h.name AS hospital_name, h.code AS hospital_code
       FROM patients p
       JOIN hospitals h ON h.id = p.hospital_id
       WHERE p.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return next(new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found'));
    }
    return res.json(result.rows[0]);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRole('staff', 'admin'),
  validateBody(patientCreateSchema),
  async (req, res, next) => {
    try {
      const b = req.validatedBody;
      // Detect potential duplicate registration by phone or full_name + dob
      const dupCheck = await query(
        `SELECT id, duplicate_group_id FROM patients WHERE phone = $1 OR (LOWER(full_name) = LOWER($2) AND dob = $3) LIMIT 1`,
        [b.phone, b.fullName, b.dob]
      );
      const isPotentialDuplicate = dupCheck.rows.length > 0;
      const duplicateGroupId = isPotentialDuplicate
        ? dupCheck.rows[0].duplicate_group_id || `DUP-${dupCheck.rows[0].id.slice(0, 8)}`
        : null;

      if (isPotentialDuplicate && !dupCheck.rows[0].duplicate_group_id) {
        await query(
          'UPDATE patients SET is_potential_duplicate = TRUE, duplicate_group_id = $1 WHERE id = $2',
          [duplicateGroupId, dupCheck.rows[0].id]
        );
      }

      const result = await query(
        `INSERT INTO patients (
          external_mrn, hospital_id, full_name, dob, gender, phone, abha_id,
          policy_number, tpa_member_id, blood_group, address_jaipur,
          duplicate_group_id, is_potential_duplicate
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING *`,
        [
          b.externalMrn,
          b.hospitalId,
          b.fullName,
          b.dob,
          b.gender,
          b.phone,
          b.abhaId || null,
          b.policyNumber,
          b.tpaMemberId,
          b.bloodGroup || null,
          b.addressJaipur || null,
          duplicateGroupId,
          isPotentialDuplicate,
        ]
      );

      await recordAuditLog({
        req,
        action: 'PATIENT_CREATED',
        entityType: 'patient',
        entityId: result.rows[0].id,
        details: { isPotentialDuplicate },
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
  validateBody(patientUpdateSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validatedParams;
      const b = req.validatedBody;
      const fieldMap = {
        externalMrn: 'external_mrn',
        hospitalId: 'hospital_id',
        fullName: 'full_name',
        dob: 'dob',
        gender: 'gender',
        phone: 'phone',
        abhaId: 'abha_id',
        policyNumber: 'policy_number',
        tpaMemberId: 'tpa_member_id',
        bloodGroup: 'blood_group',
        addressJaipur: 'address_jaipur',
        isPotentialDuplicate: 'is_potential_duplicate',
        duplicateGroupId: 'duplicate_group_id',
        mergedIntoPatientId: 'merged_into_patient_id',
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
        return next(new AppError(400, 'NO_CHANGES', 'No valid fields provided for update'));
      }
      params.push(id);
      const result = await query(
        `UPDATE patients SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
        params
      );
      if (result.rows.length === 0) {
        return next(new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found'));
      }

      await recordAuditLog({
        req,
        action: 'PATIENT_UPDATED',
        entityType: 'patient',
        entityId: id,
        details: { fields: Object.keys(b) },
      });

      return res.json(result.rows[0]);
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
      const result = await query('DELETE FROM patients WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) {
        return next(new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found'));
      }
      await recordAuditLog({
        req,
        action: 'PATIENT_DELETED',
        entityType: 'patient',
        entityId: id,
      });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
