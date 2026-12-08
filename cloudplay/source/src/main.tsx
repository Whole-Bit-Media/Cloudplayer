import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// Prevent unhandled background promise rejections or transient WebView2 errors
// from crashing the entire desktop UI.
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    console.warn('[FAZER] Handled background rejection:', event.reason);
    event.preventDefault();
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary label="FAZER Studio">
    <App />
  </ErrorBoundary>
);
