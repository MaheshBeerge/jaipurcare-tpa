import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'password',
      'password_hash',
      'refreshToken',
      'accessToken',
      'token',
      'smtp.pass',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'jaipurcare-tpa-api',
    env: env.nodeEnv,
  },
});
