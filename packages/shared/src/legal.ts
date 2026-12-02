export const LEGAL_POLICY_VERSION = '2026-12-01';

export interface LegalSection {
  readonly id: string;
  readonly heading: string;
  readonly summary: string;
}

export interface LegalDocument {
  readonly title: string;
  readonly effectiveDate: string;
  readonly sections: readonly LegalSection[];
}

export interface LegalBundle {
  readonly version: string;
  readonly contactEmail: string;
  readonly repositoryUrl: string;
  readonly termsOfService: LegalDocument;
  readonly privacyPolicy: LegalDocument;
  readonly apkVerificationNotice: LegalDocument;
}

export const RECALLSTACK_LEGAL_DOCS: LegalBundle = {
  version: LEGAL_POLICY_VERSION,
  contactEmail: 'legal@recallstack.dev',
  repositoryUrl: 'https://github.com/Pavithran030/RecallStack',
  termsOfService: {
    title: 'Terms of Service & Acceptable Access',
    effectiveDate: 'December 1, 2026',
    sections: [
      {
        id: 'account-access',
        heading: '1. Email Account & Live Cloud Storage',
        summary:
          'RecallStack requires an authenticated email account to create, read, search, or review notes. All account records are stored directly on the live Neon Postgres cloud database; no device-local note database is maintained. Signing in with the same email on the web app or the official Android APK accesses the same live library.',
      },
      {
        id: 'ownership',
        heading: '2. Your Content Ownership',
        summary:
          'You retain 100% ownership and copyright over all notes, study cards, checklists, notebooks, and tags stored under your account. RecallStack processes your content solely to deliver storage, full-text/semantic search, and spaced-repetition scheduling.',
      },
      {
        id: 'acceptable-use',
        heading: '3. Responsible Use & Security Limits',
        summary:
          'Do not abuse API rate limits, upload illegal material, or attempt unauthorized cross-account access. Automated request quotas and per-account size limits protect service availability for all users.',
      },
      {
        id: 'portability-termination',
        heading: '4. Data Portability & Permanent Deletion',
        summary:
          'You may export your complete account data in Markdown (.md) or JSON (.json) at any time from Settings, or permanently hard-delete your email account and every associated record in Settings -> Delete Account Permanently.',
      },
    ],
  },
  privacyPolicy: {
    title: 'Privacy Policy & Data Protection',
    effectiveDate: 'December 1, 2026',
    sections: [
      {
        id: 'data-collected',
        heading: '1. Account & Note Data Processed',
        summary:
          'We process your display name, email address, hashed authentication credentials, notes, review history, and minimal error diagnostics (auto-pruned after 7 days) strictly to operate your RecallStack account.',
      },
      {
        id: 'tls-security',
        heading: '2. Zero Local Vault & Encrypted Transport',
        summary:
          'Notes are never stored in browser IndexedDB or on-device SQLite databases. All communication between your browser or verified Android APK and the cloud backend runs exclusively over HTTPS/TLS. Android session tokens are protected in hardware-backed Keystore storage.',
      },
      {
        id: 'private-ai-opt-out',
        heading: '3. Private Notes & AI Indexing Opt-Out',
        summary:
          'Any note marked "Private" and any content matching built-in secret patterns (API keys, private keys, tokens) are automatically excluded from Gemini semantic embedding indexing. Private notes are never sent to third-party AI providers.',
      },
      {
        id: 'legal-rights',
        heading: '4. Access, Correction, Export & Erasure Rights',
        summary:
          'Every authenticated account has self-serve legal access to view stored notes, edit or delete items individually, export a complete archive, and permanently erase the account and cascading Postgres records.',
      },
    ],
  },
  apkVerificationNotice: {
    title: 'Verified & Trusted Android APK Integrity',
    effectiveDate: 'December 1, 2026',
    sections: [
      {
        id: 'signing',
        heading: '1. Signed Release & SHA-256 Verification',
        summary:
          'Official RecallStack Android releases enforce APK Signature Scheme v1/v2/v3, disable Android debugging and clear-text HTTP traffic (network_security_config), disable automatic cloud backup of app credentials, and publish SHA-256 verification checksums alongside every release.',
      },
      {
        id: 'live-connection',
        heading: '2. Strict HTTPS Backend Verification',
        summary:
          'The verified Android APK connects exclusively over HTTPS to the configured RecallStack online API and uses Android Keystore-protected bearer tokens (with optional biometric lock) so your email login syncs live with the web application.',
      },
    ],
  },
};
