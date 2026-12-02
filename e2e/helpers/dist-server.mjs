import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const SW_STUB_BODY =
  '/* e2e-harness: service worker disabled for deterministic testing */\n' +
  'self.__E2E_SW_DISABLED__ = true;\n';

export function contentTypeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function isServiceWorkerAsset(pathname) {
  return (
    pathname === '/sw.js' ||
    pathname === '/registerSW.js' ||
    /^\/workbox-[^/]+\.js$/.test(pathname)
  );
}

function recordIntercept(stats, entry) {
  stats.intercepted.push(entry);
  const bucket = entry.action;
  if (!stats.byAction[bucket]) stats.byAction[bucket] = 0;
  stats.byAction[bucket] += 1;
}

/**
 * Serves the production dist/ build under a synthetic HTTPS origin using
 * Playwright route interception. No listening server is required.
 *
 * - Static assets are served from dist/ with correct MIME types.
 * - SPA navigation requests fall back to dist/index.html.
 * - Generated service-worker assets receive a deterministic no-op stub response
 *   (not a misleading 404) so the harness remains deterministic without masking
 *   unrelated application failures.
 * - /api/* requests are not mocked here; callers register explicit mocks or
 *   observe the explicit 503 UNMOCKED_API response.
 * - Every intercepted request is recorded with the chosen action.
 */
export async function attachDistServer(page, { distDir, origin = 'https://vossan.test' } = {}) {
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'));
  const indexHeaders = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };

  const stats = {
    origin,
    distDir,
    intercepted: [],
    byAction: {},
    // Legacy fields preserved for compatibility with earlier evidence readers.
    served: [],
    missing: [],
    blocked: [],
    api: [],
    serviceWorker: [],
  };

  await page.route(`${origin}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method();

    // Deterministic service-worker handling: do not return misleading 404 for
    // generated PWA assets, and do not allow real SW activation/interception.
    if (isServiceWorkerAsset(pathname)) {
      const entry = {
        method,
        url: req.url(),
        pathname,
        action: 'service-worker-stubbed',
        status: 200,
        note: 'Generated PWA service-worker asset stubbed for deterministic E2E; registration is also disabled by init script.',
      };
      recordIntercept(stats, entry);
      stats.serviceWorker.push(entry);
      await route.fulfill({
        status: 200,
        body: SW_STUB_BODY,
        headers: {
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'no-store',
          'x-e2e-harness': 'sw-disabled',
        },
      });
      return;
    }

    // Let caller handle API mocks explicitly.
    if (pathname.startsWith('/api/')) {
      const entry = {
        method,
        url: req.url(),
        pathname,
        action: 'api-unmocked',
        status: 503,
        note: 'API request was not mocked by the scenario; harness returned explicit UNMOCKED_API.',
      };
      recordIntercept(stats, entry);
      stats.api.push({ method, path: pathname });
      await route.fulfill({
        status: 503,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ error: 'UNMOCKED_API', path: pathname, method }),
      });
      return;
    }

    // Resolve static file from dist/. Prevent path traversal.
    const rel = pathname === '/' ? '/index.html' : pathname;
    const fsPath = path.normalize(path.join(distDir, rel));
    const distRoot = path.normalize(distDir);
    if (!fsPath.startsWith(distRoot + path.sep) && fsPath !== distRoot) {
      const entry = {
        method,
        url: req.url(),
        pathname,
        action: 'blocked-path-traversal',
        status: 403,
        note: 'Path traversal outside dist was blocked.',
      };
      recordIntercept(stats, entry);
      stats.blocked.push(pathname);
      await route.fulfill({ status: 403, body: 'forbidden', contentType: 'text/plain' });
      return;
    }

    if (fs.existsSync(fsPath) && fs.statSync(fsPath).isFile()) {
      const body = fs.readFileSync(fsPath);
      const entry = {
        method,
        url: req.url(),
        pathname,
        action: 'served-static',
        status: 200,
        note: `Served ${path.relative(distDir, fsPath)}`,
      };
      recordIntercept(stats, entry);
      stats.served.push(pathname);
      await route.fulfill({
        status: 200,
        body,
        headers: {
          'content-type': contentTypeFor(fsPath),
          'cache-control': 'no-store',
        },
      });
      return;
    }

    // SPA fallback for navigation requests (and unknown non-asset paths).
    const accept = req.headers()['accept'] || '';
    const isNav = req.isNavigationRequest() || accept.includes('text/html');
    if (isNav) {
      const entry = {
        method,
        url: req.url(),
        pathname,
        action: 'spa-fallback',
        status: 200,
        note: 'Navigation/non-asset HTML request fell back to dist/index.html.',
      };
      recordIntercept(stats, entry);
      stats.served.push(`${pathname} -> index.html`);
      await route.fulfill({ status: 200, body: indexHtml, headers: indexHeaders });
      return;
    }

    const entry = {
      method,
      url: req.url(),
      pathname,
      action: 'missing-static',
      status: 404,
      note: 'Static asset missing from dist and not an SPA navigation request.',
    };
    recordIntercept(stats, entry);
    stats.missing.push(pathname);
    await route.fulfill({ status: 404, body: 'not found', contentType: 'text/plain' });
  });

  return stats;
}
