import { verifyAccessToken } from '../services/token.service.js';
import { query } from '../db/pool.js';
import { logger } from '../utils/logger.js';
import { AppError } from './errorHandler.js';

export function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header'));
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const payload = verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      patientId: payload.patientId || null,
      hospitalId: payload.hospitalId || null,
    };
    return next();
  } catch (err) {
    logger.warn({ requestId: req.requestId, reason: err.name }, 'JWT verification failed');
    return next(new AppError(401, 'TOKEN_INVALID', 'Access token is invalid or expired'));
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      logger.warn(
        { requestId: req.requestId, userId: req.user.id, role: req.user.role, allowedRoles },
        'RBAC access denied'
      );
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
    }
    return next();
  };
}

export async function recordAuditLog({ req, action, entityType, entityId = null, details = {} }) {
  try {
    await query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        req.user?.id || null,
        req.user?.role || 'anonymous',
        action,
        entityType,
        entityId ? String(entityId) : null,
        JSON.stringify(details),
        req.ip || null,
      ]
    );
  } catch (err) {
    logger.error({ err: err.message, action, entityType }, 'Failed to write audit log');
  }
}
