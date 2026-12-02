import { createDb } from '@recallstack/db';
import { createApp } from './app.js';
import { createAuth } from './auth.js';
import { loadApiEnv } from './config.js';
import { createGeminiEmbedder } from './embeddings.js';
import { createPostgresDataAccess } from './repository.js';

/**
 * Assemble the production Hono application wired to Neon DB, Better Auth, and Gemini embeddings.
 */
export function createProductionApp(waitUntil: (promise: Promise<unknown>) => void) {
  const env = loadApiEnv();
  const db = createDb(env.databaseUrl);
  const auth = createAuth({
    db,
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: env.trustedOrigins,
    disableSignUp: !env.allowPublicSignup && !env.inviteCode,
  });

  return createApp({
    data: createPostgresDataAccess(db),
    embedder: createGeminiEmbedder(env.geminiApiKey),
    trustedOrigins: env.trustedOrigins,
    allowPublicSignup: env.allowPublicSignup,
    inviteCode: env.inviteCode,
    minSyncProtocol: env.minSyncProtocol,
    dailyEmbeddingLimit: env.dailyEmbeddingLimit,
    androidPackageName: env.androidPackageName,
    androidSha256Fingerprints: env.androidSha256Fingerprints,
    waitUntil,
    authHandler: (req) => auth.handler(req),
    getSession: async (headers) => {
      const session = await auth.api.getSession({ headers });
      if (!session?.user) return null;
      return {
        user: {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
        },
      };
    },
  });
}
