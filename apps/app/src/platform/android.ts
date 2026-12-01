import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Network } from '@capacitor/network';
import { Share } from '@capacitor/share';
import { FastSQL, type SQLConnection } from '@capgo/capacitor-fast-sql';
import { AccessControl, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { PrivacyScreen } from '@capgo/capacitor-privacy-screen';
import type { PlatformCapabilities, SqlDriver, SqlParam } from './types.js';
import { APP_VERSION, SYNC_PROTOCOL_VERSION } from './web.js';

const TOKEN_KEY = 'recallstack.session.token';
const SQL_KEY_NAME = 'recallstack.sql.key';
const BIOMETRIC_PREF_KEY = 'recallstack.biometric.enabled';
const PRIVACY_PREF_KEY = 'recallstack.privacy_screen.enabled';
const MIN_ANDROID_WEBVIEW_CHROME = 117;

function detectOutdatedAndroidWebView(): string | null {
  if (typeof navigator === 'undefined') return null;
  const match = /Chrome\/(\d+)\./.exec(navigator.userAgent);
  if (!match?.[1]) return null;
  const major = Number(match[1]);
  if (Number.isFinite(major) && major > 0 && major < MIN_ANDROID_WEBVIEW_CHROME) {
    return `Android System WebView (Chrome ${major}) is outdated. Update Android System WebView via Google Play to Chrome ${MIN_ANDROID_WEBVIEW_CHROME}+ for encrypted local storage.`;
  }
  return null;
}

function isBiometryInvalidatedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string | number }).code;
  const msg = String((err as { message?: string }).message ?? '').toLowerCase();
  return String(code) === '21' || msg.includes('permanently invalidated');
}

function readBoolPref(key: string, defaultValue: boolean): boolean {
  if (typeof localStorage === 'undefined') return defaultValue;
  const saved = localStorage.getItem(key);
  return saved === null ? defaultValue : saved === 'true';
}

function writeBoolPref(key: string, value: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(key, value ? 'true' : 'false');
}

async function getOrCreateSqlKey(): Promise<string> {
  try {
    const existing = await NativeBiometric.getData({ key: SQL_KEY_NAME });
    if (existing.value) return existing.value;
  } catch {
    // Key absent on first install; generate fresh key below
  }

  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const generated = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

  await NativeBiometric.setData({
    key: SQL_KEY_NAME,
    value: generated,
    accessControl: AccessControl.NONE,
  });
  return generated;
}

function wrapFastSqlConnection(conn: SQLConnection): SqlDriver {
  const driver: SqlDriver = {
    async query(sql: string, params?: readonly SqlParam[]) {
      return await conn.query(sql, params ? [...params] : undefined);
    },
    async run(sql: string, params?: readonly SqlParam[]) {
      await conn.run(sql, params ? [...params] : undefined);
    },
    async transaction<T>(fn: (tx: SqlDriver) => Promise<T>): Promise<T> {
      return await conn.transaction(async (txConn) => fn(wrapFastSqlConnection(txConn)));
    },
  };
  return driver;
}

export async function createAndroidPlatform(): Promise<PlatformCapabilities> {
  const kind = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
  if (typeof document !== 'undefined') {
    document.documentElement.classList.add(`plt-${kind}`);
  }

  // Apply saved PrivacyScreen preference at runtime (A-02)
  const initialPrivacy = readBoolPref(PRIVACY_PREF_KEY, true);
  if (initialPrivacy) {
    try {
      await PrivacyScreen.enable({ android: { dimBackground: true } });
    } catch {
      // Ignore on unsupported test harnesses
    }
  }

  const clearToken = async () => {
    try {
      await NativeBiometric.deleteData({ key: TOKEN_KEY });
    } catch {
      // Absent token is fine
    }
  };

  return {
    kind,
    isNative: true,
    appVersion: APP_VERSION,
    syncProtocol: SYNC_PROTOCOL_VERSION,
    webViewWarning: kind === 'android' ? detectOutdatedAndroidWebView() : null,
    auth: {
      mode: 'bearer',
      async getToken() {
        const requireBiometry = readBoolPref(BIOMETRIC_PREF_KEY, false);
        try {
          if (requireBiometry) {
            const res = await NativeBiometric.getSecureData({
              key: TOKEN_KEY,
              title: 'Unlock RecallStack',
              subtitle: 'Authenticate to access your technical vault',
              negativeButtonText: 'Cancel',
            });
            return { token: res.value ?? null };
          }
          const res = await NativeBiometric.getData({ key: TOKEN_KEY });
          return { token: res.value ?? null };
        } catch (err) {
          if (isBiometryInvalidatedError(err)) {
            await clearToken();
            return { token: null, biometryInvalidated: true };
          }
          return { token: null };
        }
      },
      async setToken(token: string) {
        const requireBiometry = readBoolPref(BIOMETRIC_PREF_KEY, false);
        await NativeBiometric.setData({
          key: TOKEN_KEY,
          value: token,
          accessControl: requireBiometry ? AccessControl.BIOMETRY_CURRENT_SET : AccessControl.NONE,
          title: 'Protect RecallStack Session',
          negativeButtonText: 'Cancel',
        });
      },
      clearToken,
    },
    openSqlDb: async () => {
      const encryptionKey = await getOrCreateSqlKey();
      const conn = await FastSQL.connect({
        database: 'recallstack_v2',
        encrypted: true,
        encryptionKey,
        walMode: true,
        performancePresets: true,
      });
      return wrapFastSqlConnection(conn);
    },
    fileExport: async (filename: string, content: string) => {
      const { uri } = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: filename,
        url: uri,
        dialogTitle: 'Export RecallStack Vault',
      });
    },
    biometrics: {
      async isAvailable() {
        try {
          const res = await NativeBiometric.isAvailable();
          return Boolean(res.isAvailable);
        } catch {
          return false;
        }
      },
      async isEnabled() {
        return readBoolPref(BIOMETRIC_PREF_KEY, false);
      },
      async setEnabled(enabled: boolean) {
        writeBoolPref(BIOMETRIC_PREF_KEY, enabled);
      },
    },
    privacyScreen: {
      async isEnabled() {
        return readBoolPref(PRIVACY_PREF_KEY, true);
      },
      async setEnabled(enabled: boolean) {
        writeBoolPref(PRIVACY_PREF_KEY, enabled);
        try {
          if (enabled) {
            await PrivacyScreen.enable({ android: { dimBackground: true } });
          } else {
            await PrivacyScreen.disable();
          }
          return true;
        } catch {
          return false;
        }
      },
    },
    network: {
      async isOnline() {
        try {
          const status = await Network.getStatus();
          return status.connected;
        } catch {
          return typeof navigator === 'undefined' ? true : navigator.onLine;
        }
      },
      subscribe(onChange: (online: boolean) => void) {
        let removed = false;
        let handleRef: { remove: () => Promise<void> } | null = null;
        void Network.addListener('networkStatusChange', (status) => {
          onChange(status.connected);
        }).then((h) => {
          if (removed) void h.remove();
          else handleRef = h;
        });
        return () => {
          removed = true;
          void handleRef?.remove();
        };
      },
    },
    onResume(handler: () => void) {
      let removed = false;
      let handleRef: { remove: () => Promise<void> } | null = null;
      void App.addListener('resume', () => {
        handler();
      }).then((h) => {
        if (removed) void h.remove();
        else handleRef = h;
      });
      return () => {
        removed = true;
        void handleRef?.remove();
      };
    },
    setSystemBarStyle: async (mode: 'light' | 'dark') => {
      try {
        await SystemBars.setStyle({
          style: mode === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
        });
      } catch {
        // Ignore on older emulators
      }
    },
    registerBackButton: (onBack: () => boolean, onDoubleBackHint?: () => void) => {
      let removed = false;
      let handleRef: { remove: () => Promise<void> } | null = null;
      let lastBackAt = 0;

      void App.addListener('backButton', ({ canGoBack }) => {
        const handled = onBack();
        if (handled) return;
        if (canGoBack) {
          window.history.back();
          return;
        }
        const now = Date.now();
        if (now - lastBackAt < 2000) {
          void App.exitApp();
          return;
        }
        lastBackAt = now;
        onDoubleBackHint?.();
      }).then((h) => {
        if (removed) void h.remove();
        else handleRef = h;
      });

      return () => {
        removed = true;
        void handleRef?.remove();
      };
    },
  };
}
