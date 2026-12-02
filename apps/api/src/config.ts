export interface ApiEnv {
  databaseUrl: string;
  betterAuthSecret: string;
  betterAuthUrl: string;
  geminiApiKey?: string;
  trustedOrigins: string[];
  allowPublicSignup: boolean;
  inviteCode?: string;
  minSyncProtocol: number;
  dailyEmbeddingLimit: number;
  androidPackageName: string;
  androidSha256Fingerprints: string[];
}

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:8787',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
];

function normalizeOriginUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Parse runtime API environment configuration from process.env with safe online defaults.
 */
export function loadApiEnv(): ApiEnv {
  const extraOrigins = (process.env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const vercelUrl = normalizeOriginUrl(process.env.VERCEL_URL);
  const vercelProdUrl = normalizeOriginUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const configuredAuthUrl = normalizeOriginUrl(process.env.BETTER_AUTH_URL);

  const trustedOrigins = Array.from(
    new Set([
      ...DEFAULT_ORIGINS,
      ...extraOrigins,
      ...(vercelUrl ? [vercelUrl] : []),
      ...(vercelProdUrl ? [vercelProdUrl] : []),
      ...(configuredAuthUrl ? [configuredAuthUrl] : []),
    ]),
  );

  const inviteCode = process.env.INVITE_CODE?.trim() || undefined;
  const rawSignup = process.env.ALLOW_PUBLIC_SIGNUP?.trim().toLowerCase();
  const allowPublicSignup =
    rawSignup === 'true' ? true : rawSignup === 'false' ? false : !inviteCode;

  const androidSha256Fingerprints = (process.env.ANDROID_SHA256_FINGERPRINT ?? '')
    .split(',')
    .map((fp) => fp.trim().toUpperCase())
    .filter(Boolean);

  return {
    databaseUrl: process.env.DATABASE_URL?.trim() ?? '',
    betterAuthSecret: process.env.BETTER_AUTH_SECRET?.trim() ?? '',
    betterAuthUrl:
      configuredAuthUrl ||
      vercelProdUrl ||
      vercelUrl ||
      'http://localhost:8787',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
    trustedOrigins,
    allowPublicSignup,
    inviteCode,
    minSyncProtocol: Math.max(1, Number(process.env.MIN_SYNC_PROTOCOL ?? 1) || 1),
    dailyEmbeddingLimit: Math.max(1, Number(process.env.DAILY_EMBEDDING_LIMIT ?? 500) || 500),
    androidPackageName: process.env.ANDROID_PACKAGE_NAME?.trim() || 'dev.recallstack.app',
    androidSha256Fingerprints,
  };
}
