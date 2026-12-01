import type { PlatformCapabilities } from './types.js';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.0';
export const SYNC_PROTOCOL_VERSION = 2;

export function createWebPlatform(): PlatformCapabilities {
  return {
    kind: 'web',
    isNative: false,
    appVersion: APP_VERSION,
    syncProtocol: SYNC_PROTOCOL_VERSION,
    webViewWarning: null,
    auth: {
      mode: 'cookie',
    },
    storagePersist: async () => {
      if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
      try {
        return await navigator.storage.persist();
      } catch {
        return false;
      }
    },
    fileExport: async (filename: string, content: string, mimeType: string) => {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    biometrics: null,
    privacyScreen: null,
    network: {
      isOnline: async () => (typeof navigator === 'undefined' ? true : navigator.onLine),
      subscribe: (onChange: (online: boolean) => void) => {
        if (typeof window === 'undefined') return () => undefined;
        const handleOnline = () => onChange(true);
        const handleOffline = () => onChange(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
          window.removeEventListener('online', handleOnline);
          window.removeEventListener('offline', handleOffline);
        };
      },
    },
    onResume: (handler: () => void) => {
      if (typeof document === 'undefined') return () => undefined;
      const listener = () => {
        if (document.visibilityState === 'visible') {
          handler();
        }
      };
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    },
    setSystemBarStyle: async (mode: 'light' | 'dark') => {
      if (typeof document === 'undefined') return;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', mode === 'dark' ? '#0F1115' : '#00796B');
      }
    },
  };
}
