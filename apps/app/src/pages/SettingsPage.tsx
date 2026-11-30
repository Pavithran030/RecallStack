import { Download, Lock, LogOut, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRecall } from '../context/RecallContext.js';
import { apiClient, ApiError } from '../lib/api-client.js';
import { isNativePlatform } from '../platform/env.js';
import {
  isBiometricHardwareAvailable,
  isBiometricLockPreferred,
  saveNativeBearerToken,
  readNativeBearerToken,
  setBiometricLockPreferred,
} from '../platform/keystore.js';
import { applyPrivacyScreenPreference, isPrivacyScreenPreferred } from '../platform/privacy.js';
import { getLocalStore } from '../storage/store.js';

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Authentication (Better Auth on Neon), Portable Export, and Android Native Hardening settings.
 */
export function SettingsPage() {
  const { user, items, syncStatus, signIn, signUp, signOut, syncNow, showToast } = useRecall();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(isBiometricLockPreferred);
  const [privacyEnabled, setPrivacyEnabled] = useState(isPrivacyScreenPreferred);
  const native = isNativePlatform();

  useEffect(() => {
    void isBiometricHardwareAvailable().then(setBiometricAvailable);
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUp(name.trim() || email.split('@')[0] || 'Developer', email.trim(), password);
      } else {
        await signIn(email.trim(), password);
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Authentication failed. Check API URL & credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async (format: 'json' | 'markdown') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (user) {
      try {
        const text = await apiClient.downloadExport(format);
        triggerFileDownload(
          `recallstack-${dateStamp}.${format === 'json' ? 'json' : 'md'}`,
          text,
          format === 'json' ? 'application/json' : 'text/markdown',
        );
        showToast(`Exported ${format.toUpperCase()} from Neon`);
        return;
      } catch {
        // Fall through cleanly to local export
      }
    }

    if (format === 'json') {
      const json = JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2);
      triggerFileDownload(`recallstack-local-${dateStamp}.json`, json, 'application/json');
    } else {
      const md = [
        '# RecallStack Local Vault Export',
        ...items.map(
          (i) =>
            `## ${i.title}\n- Tags: ${i.tags.map((t) => `#${t}`).join(' ')}\n\n${i.content}${
              i.codeSnippet ? `\n\n\`\`\`${i.language ?? ''}\n${i.codeSnippet}\n\`\`\`` : ''
            }`,
        ),
      ].join('\n\n---\n\n');
      triggerFileDownload(`recallstack-local-${dateStamp}.md`, md, 'text/markdown');
    }
    showToast(`Exported local ${format.toUpperCase()}`);
  };

  const toggleBiometrics = async () => {
    const next = !biometricEnabled;
    setBiometricLockPreferred(next);
    setBiometricEnabled(next);
    if (native) {
      const { token } = await readNativeBearerToken();
      if (token) await saveNativeBearerToken(token, next);
    }
    showToast(next ? 'Biometric Keystore lock enabled' : 'Biometric lock disabled');
  };

  const togglePrivacyScreen = async () => {
    const next = !privacyEnabled;
    setPrivacyEnabled(next);
    await applyPrivacyScreenPreference(next);
    showToast(next ? 'Android FLAG_SECURE enabled' : 'Privacy screen disabled');
  };

  const handleResetLocalCache = async () => {
    await getLocalStore().clearAll();
    showToast('Cleared local offline cache. Reloading...');
    window.location.reload();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Sync &amp; Security</h1>
        <p className="text-xs text-ink-secondary">
          Better Auth session management, Neon Postgres sync, portable exports, and Android device protection.
        </p>
      </div>

      {/* Account & Neon Sync */}
      <section className="space-y-4 rounded-md border border-hairline bg-surface p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <span>Cloud Vault Sync (Neon DB + Better Auth)</span>
          </div>
          <span className="font-mono text-[11px] text-ink-muted">
            Outbox: {syncStatus.pendingCount} pending
          </span>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-hairline bg-canvas p-4">
            <div>
              <p className="text-sm font-medium text-ink">{user.name}</p>
              <p className="font-mono text-xs text-ink-secondary">{user.email}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void syncNow()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-hairline bg-surface px-3 py-1.5 text-xs text-ink hover:bg-elevated"
              >
                <RefreshCw className="h-3.5 w-3.5 text-tech" />
                <span>Sync Now</span>
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-forgot/40 bg-forgot/10 px-3 py-1.5 text-xs text-forgot"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3">
            <div className="flex gap-2">
              {(['signin', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setAuthMode(m);
                    setAuthError(null);
                  }}
                  className={`rounded border px-3 py-1 text-xs font-medium ${
                    authMode === m
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-hairline bg-canvas text-ink-secondary'
                  }`}
                >
                  {m === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              ))}
            </div>

            {authMode === 'signup' && (
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display Name"
                className="w-full rounded border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
              />
            )}

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@domain.com"
              className="w-full rounded border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 characters)"
              className="w-full rounded border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
            />

            {authError && <p className="text-xs text-forgot">{authError}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-10 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? 'Authenticating...' : authMode === 'signin' ? 'Sign In & Sync Vault' : 'Create Vault Account'}
            </button>
          </form>
        )}
      </section>

      {/* Portable Exports */}
      <section className="space-y-3 rounded-md border border-hairline bg-surface p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Download className="h-4 w-4 text-tech" />
          <span>Data Portability</span>
        </div>
        <p className="text-xs text-ink-secondary">
          Download your complete knowledge vault anytime without vendor lock-in.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExport('markdown')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded border border-hairline bg-canvas px-3.5 py-2 text-xs text-ink hover:bg-elevated"
          >
            <Download className="h-3.5 w-3.5 text-tech" />
            <span>Export Markdown (.md)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport('json')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded border border-hairline bg-canvas px-3.5 py-2 text-xs text-ink hover:bg-elevated"
          >
            <Download className="h-3.5 w-3.5 text-ink-secondary" />
            <span>Export JSON Snapshot</span>
          </button>
        </div>
      </section>

      {/* Native Android Security Controls */}
      <section className="space-y-4 rounded-md border border-hairline bg-surface p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Smartphone className="h-4 w-4 text-confident" />
          <span>Device &amp; Android Security</span>
        </div>

        <div className="flex items-center justify-between gap-4 border-b border-hairline pb-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
              <Lock className="h-3.5 w-3.5 text-accent" />
              Hardware Keystore Biometric Lock
            </p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              {native
                ? biometricAvailable
                  ? 'Protects session Bearer token with Android BiometricPrompt.'
                  : 'Biometric hardware not enrolled on this device.'
                : 'Available automatically in the Capacitor Android APK.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void toggleBiometrics()}
            className={`min-h-8 rounded border px-3 py-1 font-mono text-xs ${
              biometricEnabled
                ? 'border-confident/50 bg-confident/15 text-confident'
                : 'border-hairline bg-canvas text-ink-secondary'
            }`}
          >
            {biometricEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-b border-hairline pb-3">
          <div>
            <p className="text-xs font-medium text-ink">Privacy Screen (FLAG_SECURE)</p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              Blocks OS task-switcher thumbnails and unauthorized screenshots on Android.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void togglePrivacyScreen()}
            className={`min-h-8 rounded border px-3 py-1 font-mono text-xs ${
              privacyEnabled
                ? 'border-confident/50 bg-confident/15 text-confident'
                : 'border-hairline bg-canvas text-ink-secondary'
            }`}
          >
            {privacyEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-ink">Reset Local Cache</p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              Clears local SQLite/IndexedDB cache (synced cloud notes remain safe on Neon).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleResetLocalCache()}
            className="min-h-8 rounded border border-hairline bg-canvas px-3 py-1 text-xs text-ink-secondary hover:border-forgot hover:text-forgot"
          >
            Reset
          </button>
        </div>
      </section>
    </div>
  );
}
