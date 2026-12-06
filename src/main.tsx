import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {installVitePreloadErrorRecovery} from './presentation/routing/lazyRoute.ts';
import './index.css';

installVitePreloadErrorRecovery();

// Static head tags written by the build-time prerender (scripts/prerender.mjs) are replaced by
// React 19's hoisted per-route metadata once the SPA mounts, so client navigation never shows
// a stale <title>/<meta>.
document.querySelectorAll('[data-prerender]').forEach((node) => node.remove());

createRoot(document.getElementById('root')!).render(<App />);
