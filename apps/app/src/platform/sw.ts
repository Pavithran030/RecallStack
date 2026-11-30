import { isNativePlatform } from './env.js';

/**
 * Register Service Worker strictly on Web browsers.
 * Native Capacitor WebViews break bridge injection if intercepted by a Service Worker.
 */
export async function registerWebOnlyServiceWorker(): Promise<void> {
  if (isNativePlatform()) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV) return;

  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    // Non-fatal on restricted environments
  }
}
