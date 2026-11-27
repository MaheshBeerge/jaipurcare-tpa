import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newDb, DataType } from 'pg-mem';
import { setPool } from '../../src/db/pool.js';
import { seedDatabase } from '../../src/db/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function setupTestDatabase() {
  if (process.env.TEST_USE_REAL_PG === 'true' && process.env.DATABASE_URL) {
    await seedDatabase({ force: false });
    return;
  }

  const db = newDb({ autoCreateForeignKeyIndices: true });
  db.public.registerFunction({
    name: 'gen_random_uuid',
    returns: DataType.uuid,
    implementation: () => crypto.randomUUID(),
    impure: true,
  });

  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  setPool(pool);

  const schemaSql = await fs.readFile(
    path.resolve(__dirname, '../../src/db/migrations/001_init.sql'),
    'utf8'
  );
  await pool.query(schemaSql);
  await seedDatabase({ force: false });
}
