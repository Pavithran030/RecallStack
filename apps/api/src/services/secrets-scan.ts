export interface SecretScanResult {
  detected: boolean;
  reason?: string;
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'AWS access key', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: 'GitHub token', regex: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { label: 'API secret key', regex: /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/ },
  { label: 'JSON Web Token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { label: 'Private key block', regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { label: 'Postgres connection URL with password', regex: /\bpostgres(?:ql)?:\/\/[^:\s]+:[^@\s]{6,}@/i },
];

/**
 * Scan note title/body/snippet before sending content to third-party Gemini embeddings (SEC-10).
 */
export function scanForSecrets(parts: readonly (string | null | undefined)[]): SecretScanResult {
  for (const part of parts) {
    if (!part) continue;
    for (const rule of SECRET_PATTERNS) {
      if (rule.regex.test(part)) {
        return { detected: true, reason: rule.label };
      }
    }
  }
  return { detected: false };
}
