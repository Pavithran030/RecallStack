import { createContext, useContext } from 'react';
import { Capacitor } from '@capacitor/core';
import type { PlatformCapabilities } from './types.js';
import { createWebPlatform } from './web.js';

export * from './types.js';
export { registerWebOnlyServiceWorker } from './sw.js';

export async function createPlatform(): Promise<PlatformCapabilities> {
  if (Capacitor.isNativePlatform()) {
    const { createAndroidPlatform } = await import('./android.js');
    return await createAndroidPlatform();
  }
  return createWebPlatform();
}

export const PlatformContext = createContext<PlatformCapabilities | null>(null);

export function usePlatform(): PlatformCapabilities {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error('usePlatform must be used within a PlatformProvider');
  }
  return ctx;
}
