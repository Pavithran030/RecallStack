import '@fontsource-variable/hanken-grotesk/index.css';
import '@fontsource-variable/literata/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './theme/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { getApiBaseUrl } from './data/api-client.js';
import { createPlatform } from './platform/index.js';

async function bootstrap() {
  const platform = await createPlatform();

  if (typeof window !== 'undefined') {
    window.addEventListener('error', (event) => {
      const base = getApiBaseUrl(platform.isNative);
      if (platform.isNative && !base) return;
      void fetch(`${base}/api/log`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Version': platform.appVersion,
          'X-Client-Platform': platform.kind,
          'X-Sync-Protocol': String(platform.syncProtocol),
        },
        body: JSON.stringify({
          route: window.location.pathname,
          message: String(event.message || 'Unhandled window error').slice(0, 2000),
        }),
        credentials: platform.auth.mode === 'bearer' ? 'omit' : 'include',
      }).catch(() => undefined);
    });
  }

  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root mount element #root not found');
  }

  createRoot(rootElement).render(
    <StrictMode>
      <App platform={platform} />
    </StrictMode>,
  );
}

void bootstrap();
