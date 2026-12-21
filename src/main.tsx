import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/UI.tsx';
import type {Language} from './types/rasano.ts';
import './index.css';

function getInitialLang(): Language {
  try {
    return localStorage.getItem('rasano_lang') === 'en' ? 'en' : 'fa';
  } catch {
    return 'fa';
  }
}

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', {scope: './'}).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary lang={getInitialLang()}>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
