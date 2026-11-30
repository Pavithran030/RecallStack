export interface ApiEnv {
  databaseUrl: string;
  betterAuthSecret: string;
  betterAuthUrl: string;
  geminiApiKey?: string;
  trustedOrigins: string[];
}

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:8787',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
];

/**
 * Parse runtime API environment configuration from process.env with safe local defaults.
 */
export function loadApiEnv(): ApiEnv {
  const extraOrigins = (process.env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
  const trustedOrigins = Array.from(
    new Set([
      ...DEFAULT_ORIGINS,
      ...extraOrigins,
      ...(vercelUrl ? [vercelUrl] : []),
      ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.trim()] : []),
    ]),
  );

  return {
    databaseUrl: process.env.DATABASE_URL ?? '',
    betterAuthSecret: process.env.BETTER_AUTH_SECRET ?? '',
    betterAuthUrl:
      process.env.BETTER_AUTH_URL ??
      (vercelUrl ? vercelUrl : 'http://localhost:8787'),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
    trustedOrigins,
  };
}
