import express from 'express';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../db/pool.js';
import { validateBody } from '../middleware/validate.js';
import { authenticate, recordAuditLog } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { loginSchema, refreshSchema, registerSchema } from '../utils/schemas.js';
import {
  computeRefreshExpiryDate,
  generateRefreshToken,
  hashToken,
  signAccessToken,
} from '../services/token.service.js';
import { enqueueJob } from '../services/jobQueue.service.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

async function issueTokenPair(user) {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();
  const refreshHash = hashToken(refreshToken);
  const expiresAt = computeRefreshExpiryDate();

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, refreshHash, expiresAt.toISOString()]
  );

  return { accessToken, refreshToken };
}

router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, fullName, phone, hospitalId, dob, gender, addressJaipur } = req.validatedBody;
    const normalizedEmail = email.toLowerCase();

    const existing = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return next(new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists'));
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const created = await withTransaction(async (client) => {
      let resolvedHospitalId = hospitalId;
      if (!resolvedHospitalId) {
        const hRes = await client.query('SELECT id FROM hospitals ORDER BY code ASC LIMIT 1');
        resolvedHospitalId = hRes.rows[0]?.id || null;
      }

      let patientId = null;
      if (resolvedHospitalId) {
        const mrn = `JPR-PAT-${Date.now().toString().slice(-6)}`;
        const tpaMemberId = `TPA-JPR-${Math.floor(100000 + Math.random() * 900000)}`;
        const pRes = await client.query(
          `INSERT INTO patients (external_mrn, hospital_id, full_name, dob, gender, phone, policy_number, tpa_member_id, address_jaipur)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            mrn,
            resolvedHospitalId,
            fullName,
            dob || '1992-01-01',
            gender || 'Other',
            phone || '9829000000',
            `POL-JPR-${Math.floor(10000 + Math.random() * 90000)}`,
            tpaMemberId,
            addressJaipur || 'Jaipur, Rajasthan',
          ]
        );
        patientId = pRes.rows[0].id;
      }

      const uRes = await client.query(
        `INSERT INTO users (email, password_hash, full_name, role, hospital_id, patient_id)
         VALUES ($1, $2, $3, 'patient', $4, $5)
         RETURNING id, email, full_name, role, hospital_id, patient_id, created_at`,
        [normalizedEmail, passwordHash, fullName, resolvedHospitalId, patientId]
      );
      return uRes.rows[0];
    });

    const tokens = await issueTokenPair(created);
    await enqueueJob('SEND_EMAIL', {
      to: created.email,
      subject: 'Welcome to JaipurCare TPA Clinic Portal',
      text: `Namaste ${created.full_name}, your JaipurCare TPA patient portal account is active.`,
    });

    logger.info({ userId: created.id, role: created.role }, 'New patient user registered');
    await recordAuditLog({
      req: { ...req, user: created },
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: created.id,
    });

    return res.status(201).json({
      user: {
        id: created.id,
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        hospitalId: created.hospital_id,
        patientId: created.patient_id,
      },
      ...tokens,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validatedBody;
    const normalizedEmail = email.toLowerCase();

    const uRes = await query(
      `SELECT id, email, password_hash, full_name, role, hospital_id, patient_id, is_active
       FROM users WHERE email = $1`,
      [normalizedEmail]
    );
    const user = uRes.rows[0];
    if (!user || !user.is_active) {
      logger.warn({ email: normalizedEmail }, 'Failed login attempt (unknown or inactive account)');
      return next(new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      logger.warn({ userId: user.id }, 'Failed login attempt (bad password)');
      return next(new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));
    }

    const tokens = await issueTokenPair(user);
    await recordAuditLog({
      req: { ...req, user },
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: user.id,
    });

    return res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        hospitalId: user.hospital_id,
        patientId: user.patient_id,
      },
      ...tokens,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/refresh', validateBody(refreshSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.validatedBody;
    const incomingHash = hashToken(refreshToken);

    const tokenRes = await query(
      `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at,
              u.email, u.full_name, u.role, u.hospital_id, u.patient_id, u.is_active
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1`,
      [incomingHash]
    );

    const row = tokenRes.rows[0];
    if (!row || !row.is_active) {
      return next(new AppError(401, 'REFRESH_INVALID', 'Invalid refresh token'));
    }

    if (row.revoked_at) {
      // Token reuse detected -> revoke all active tokens for user
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        row.user_id,
      ]);
      logger.warn({ userId: row.user_id }, 'Refresh token reuse detected; revoked session family');
      return next(new AppError(401, 'REFRESH_REVOKED', 'Refresh token has been revoked'));
    }

    if (new Date(row.expires_at) <= new Date()) {
      return next(new AppError(401, 'REFRESH_EXPIRED', 'Refresh token has expired'));
    }

    const user = {
      id: row.user_id,
      email: row.email,
      full_name: row.full_name,
      role: row.role,
      hospital_id: row.hospital_id,
      patient_id: row.patient_id,
    };

    const newRefresh = generateRefreshToken();
    const newHash = hashToken(newRefresh);
    const expiresAt = computeRefreshExpiryDate();

    await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3) RETURNING id`,
        [user.id, newHash, expiresAt.toISOString()]
      );
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $1 WHERE id = $2`,
        [inserted.rows[0].id, row.id]
      );
    });

    const accessToken = signAccessToken(user);
    return res.json({
      accessToken,
      refreshToken: newRefresh,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        hospitalId: user.hospital_id,
        patientId: user.patient_id,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const refreshToken = req.body?.refreshToken;
    if (refreshToken) {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND user_id = $2', [
        hashToken(refreshToken),
        req.user.id,
      ]);
    } else {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        req.user.id,
      ]);
    }
    await recordAuditLog({
      req,
      action: 'USER_LOGOUT',
      entityType: 'user',
      entityId: req.user.id,
    });
    return res.json({ message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const uRes = await query(
      `SELECT id, email, full_name, role, hospital_id, patient_id, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (uRes.rows.length === 0) {
      return next(new AppError(404, 'USER_NOT_FOUND', 'User not found'));
    }
    const u = uRes.rows[0];
    return res.json({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      hospitalId: u.hospital_id,
      patientId: u.patient_id,
      createdAt: u.created_at,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
