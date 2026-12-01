import type { RecallDb } from '@recallstack/db';
import { schema } from '@recallstack/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';

/**
 * Create a self-hosted Better Auth instance backed by Neon Postgres and bearer token support.
 */
export function createAuth(options: {
  db: RecallDb;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  disableSignUp?: boolean;
}) {
  if (!options.secret || options.secret.length < 16) {
    throw new Error('BETTER_AUTH_SECRET must be set (>= 16 characters).');
  }

  return betterAuth({
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema,
    }),
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: '/api/auth',
    trustedOrigins: options.trustedOrigins,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      disableSignUp: options.disableSignUp ?? false,
    },
    plugins: [bearer()],
    advanced: {
      useSecureCookies: options.baseURL.startsWith('https://'),
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: options.baseURL.startsWith('https://'),
      },
    },
  });
}

export type RecallAuth = ReturnType<typeof createAuth>;
