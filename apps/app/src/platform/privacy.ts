import { PrivacyScreen } from '@capgo/capacitor-privacy-screen';
import { isNativePlatform } from './env.js';

const PRIVACY_PREF_KEY = 'recallstack.privacy_screen.enabled';

export function isPrivacyScreenPreferred(): boolean {
  if (typeof localStorage === 'undefined') return true;
  const saved = localStorage.getItem(PRIVACY_PREF_KEY);
  return saved === null ? true : saved === 'true';
}

/**
 * Toggle Android FLAG_SECURE & app-switcher privacy screen on native platforms.
 */
export async function applyPrivacyScreenPreference(enabled: boolean): Promise<boolean> {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(PRIVACY_PREF_KEY, enabled ? 'true' : 'false');
  }

  if (!isNativePlatform()) return false;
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
}
