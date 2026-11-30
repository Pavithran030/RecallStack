import { AccessControl, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { isNativePlatform } from './env.js';

const TOKEN_KEY = 'recallstack.session.token';
const BIOMETRIC_PREF_KEY = 'recallstack.biometric.enabled';

function isBiometryInvalidatedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string | number }).code;
  const msg = String((err as { message?: string }).message ?? '').toLowerCase();
  return String(code) === '21' || msg.includes('permanently invalidated');
}

export function isBiometricLockPreferred(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(BIOMETRIC_PREF_KEY) === 'true';
}

export function setBiometricLockPreferred(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(BIOMETRIC_PREF_KEY, enabled ? 'true' : 'false');
}

export async function isBiometricHardwareAvailable(): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    const res = await NativeBiometric.isAvailable();
    return Boolean(res.isAvailable);
  } catch {
    return false;
  }
}

/**
 * Persist session bearer token securely in native Android Keystore / iOS Keychain.
 * Web relies strictly on HttpOnly cookies issued by Better Auth.
 */
export async function saveNativeBearerToken(token: string, requireBiometry = isBiometricLockPreferred()): Promise<void> {
  if (!isNativePlatform()) return;
  await NativeBiometric.setData({
    key: TOKEN_KEY,
    value: token,
    accessControl: requireBiometry ? AccessControl.BIOMETRY_CURRENT_SET : AccessControl.NONE,
    title: 'Protect RecallStack Session',
    negativeButtonText: 'Cancel',
  });
}

/**
 * Retrieve stored bearer token on native platforms, invoking biometric prompt if enabled.
 * Automatically clears invalidated Keystore keys (error code 21) to force clean re-authentication.
 */
export async function readNativeBearerToken(): Promise<{ token: string | null; biometryInvalidated?: boolean }> {
  if (!isNativePlatform()) return { token: null };
  const requireBiometry = isBiometricLockPreferred();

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
      await clearNativeBearerToken();
      return { token: null, biometryInvalidated: true };
    }
    return { token: null };
  }
}

export async function clearNativeBearerToken(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await NativeBiometric.deleteData({ key: TOKEN_KEY });
  } catch {
    // Key might not exist yet
  }
}
