import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { schema } from './schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });

  console.log('Ensuring pgvector and pg_trgm extensions exist...');
  await pool.query('CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  console.log('Running Drizzle SQL migrations...');
  await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });

  const sqlFiles = ['0001_extensions_and_triggers.sql', '0002_rpc_functions.sql'];
  for (const file of sqlFiles) {
    console.log(`Applying custom SQL: ${file}`);
    const content = readFileSync(resolve(__dirname, '../sql', file), 'utf8');
    await pool.query(content);
  }

  await pool.end();
  console.log('Neon database migration completed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
