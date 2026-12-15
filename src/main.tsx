import {createRoot} from 'react-dom/client';
import App, { isPublicMarketingPath, preloadRouteForPath } from './App.tsx';
import {installVitePreloadErrorRecovery} from './presentation/routing/lazyRoute.ts';
import { trackMarketingEvent } from './presentation/marketing/analytics.ts';
import './index.css';
import './obsidian-mecha.css';
import './aaa-mecha-redesign.css';
import './presentation/marketing/welcomeCraft.css';

installVitePreloadErrorRecovery();
window.addEventListener('appinstalled', () => trackMarketingEvent('pwa_installed'));

// Static head tags written by the build-time prerender (scripts/prerender.mjs) are replaced by
// React 19's hoisted per-route metadata once the SPA mounts, so client navigation never shows
// a stale <title>/<meta>.
function removePrerenderedHead() {
  document.querySelectorAll('[data-prerender], [data-default-seo]').forEach((node) => node.remove());
}

const mount = () => {
  removePrerenderedHead();
  createRoot(document.getElementById('root')!).render(<App />);
};
const pathname = window.location.pathname;
if (isPublicMarketingPath(pathname)) {
  // Load the route chunk first so prerendered HTML is swapped for identical markup in one commit.
  preloadRouteForPath(pathname).then(mount, mount);
} else {
  mount();
}
