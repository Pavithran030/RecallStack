import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { initializePlatformShell } from './platform/env.js';
import { registerWebOnlyServiceWorker } from './platform/sw.js';
import './styles/app.css';

void initializePlatformShell();
void registerWebOnlyServiceWorker();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
