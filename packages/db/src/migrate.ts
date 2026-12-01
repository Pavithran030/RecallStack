import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { schema } from './schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });

  console.log('Ensuring pgvector and pg_trgm extensions exist...');
  await pool.query('CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  console.log('Running unified Drizzle SQL migrations...');
  await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });

  await pool.end();
  console.log('Database migration completed cleanly.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
