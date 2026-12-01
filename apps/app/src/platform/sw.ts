import type { PlatformCapabilities } from './types.js';

/**
 * Register the Workbox Service Worker strictly on Web browsers.
 * Never registers on Capacitor WebViews so native plugin bridge injection remains intact.
 */
export async function registerWebOnlyServiceWorker(
  platform: PlatformCapabilities,
  onNeedRefresh?: (applyUpdate: () => Promise<void>) => void,
): Promise<void> {
  if (platform.isNative) return;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return;

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const promptReload = (worker: ServiceWorker | null) => {
      if (!worker || !onNeedRefresh) return;
      onNeedRefresh(async () => {
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => {
            window.location.reload();
          },
          { once: true },
        );
        worker.postMessage({ type: 'SKIP_WAITING' });
      });
    };

    if (registration.waiting) {
      promptReload(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          promptReload(registration.waiting ?? installing);
        }
      });
    });
  } catch {
    // Graceful no-op in tests or WebViews without ServiceWorker support
  }
}
