import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/jaipurcare_tpa',
  databaseSsl: process.env.DATABASE_SSL === 'true' || (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL?.includes('localhost')),
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || (isTest ? 'test-access-secret-key-at-least-32-chars' : ''),
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || (isTest ? 'test-refresh-secret-key-at-least-32-chars' : ''),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 5) * 1024 * 1024,
  jobWorkerEnabled: process.env.JOB_WORKER_ENABLED !== 'false' && !isTest,
  jobPollIntervalMs: Number(process.env.JOB_POLL_INTERVAL_MS || 3000),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'noreply@jaipurcare-tpa.example',
  },
};

export function validateRuntimeEnv() {
  if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 16) {
    throw new Error('JWT_ACCESS_SECRET must be configured (at least 16 characters)');
  }
  if (!env.jwtRefreshSecret || env.jwtRefreshSecret.length < 16) {
    throw new Error('JWT_REFRESH_SECRET must be configured (at least 16 characters)');
  }
}
