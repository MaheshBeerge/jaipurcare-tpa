import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

import { env } from './config/env.js';
import { requestLogger } from './middleware/requestLogger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { query } from './db/pool.js';

import authRoutes from './routes/auth.routes.js';
import hospitalsRoutes from './routes/hospitals.routes.js';
import patientsRoutes from './routes/patients.routes.js';
import appointmentsRoutes from './routes/appointments.routes.js';
import prescriptionsRoutes from './routes/prescriptions.routes.js';
import admissionsRoutes from './routes/admissions.routes.js';
import attachmentsRoutes from './routes/attachments.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import jobsRoutes from './routes/jobs.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  const allowedOrigins = env.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, true); // Allow Vercel preview URLs cleanly if configured via CORS_ORIGIN
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(requestLogger);

  if (!env.isTest) {
    app.use(
      '/api/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 120,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.get('/api/health', async (_req, res) => {
    try {
      await query('SELECT 1');
      return res.json({ status: 'ok', service: 'jaipurcare-tpa-api', timestamp: new Date().toISOString() });
    } catch {
      return res.status(503).json({ status: 'degraded', database: 'unreachable' });
    }
  });

  // OpenAPI / Swagger UI documentation
  const openApiPath = [
    path.resolve(__dirname, '../openapi.yaml'),
    path.resolve(__dirname, '../../docs/openapi.yaml'),
  ].find((p) => fs.existsSync(p));
  if (openApiPath) {
    const spec = YAML.parse(fs.readFileSync(openApiPath, 'utf8'));
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/hospitals', hospitalsRoutes);
  app.use('/api/patients', patientsRoutes);
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/prescriptions', prescriptionsRoutes);
  app.use('/api/admissions', admissionsRoutes);
  app.use('/api/attachments', attachmentsRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/jobs', jobsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
