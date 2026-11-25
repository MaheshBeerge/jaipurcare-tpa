import { createApp } from './app.js';
import { env, validateRuntimeEnv } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { startJobWorker, stopJobWorker } from './services/jobQueue.service.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  validateRuntimeEnv();
  await runMigrations();
  await seedDatabaseIfEmpty();

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info({ port: env.port }, 'JaipurCare TPA API listening');
    startJobWorker();
  });

  const shutdown = () => {
    logger.info('Shutting down server gracefully');
    stopJobWorker();
    server.close(() => process.exit(0));
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  logger.error({ err: err.message }, 'Failed to start JaipurCare TPA API');
  process.exit(1);
});
