import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { schema } from './schema.js';

/**
 * Create a stateless HTTP-backed Drizzle client configured for Neon Serverless Postgres.
 */
export function createDb(databaseUrl: string) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to initialize Neon database client.');
  }
  const sqlClient = neon(databaseUrl);
  return drizzle(sqlClient, { schema });
}

export type RecallDb = ReturnType<typeof createDb>;
