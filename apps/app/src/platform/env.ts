import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function getPlatform(): string {
  return Capacitor.getPlatform();
}

/**
 * Initialize platform root classes and dark-surface Android/iOS system bar styling.
 */
export async function initializePlatformShell(): Promise<void> {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.add(`plt-${getPlatform()}`);
  }

  if (isNativePlatform()) {
    try {
      await SystemBars.setStyle({ style: SystemBarsStyle.Dark });
    } catch {
      // SystemBars may fail gracefully on older emulators or test harnesses
    }
  }
}

/**
 * Attach Android hardware back-button handling for modals or non-root screens.
 */
export function registerBackButtonHandler(onBack: () => boolean): () => void {
  if (!isNativePlatform()) return () => undefined;
  let removed = false;
  let handleRef: { remove: () => Promise<void> } | null = null;

  void App.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (!handled && !canGoBack) {
      void App.minimizeApp();
    }
  }).then((handle) => {
    if (removed) {
      void handle.remove();
    } else {
      handleRef = handle;
    }
  });

  return () => {
    removed = true;
    if (handleRef) {
      void handleRef.remove();
    }
  };
}
