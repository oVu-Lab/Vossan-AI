import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import {
  ADSENSE_VERIFICATION_META_NAME,
  buildAdsTxtContents,
  loadAdsEnv,
  readAdsConfigFromEnv,
  validateAdsConfig,
} from './scripts/verify-ads-config.ts';

function resolveWritableViteCacheDir(rootDir: string): string {
  const defaultDir = path.resolve(rootDir, 'node_modules/.vite');
  const nodeModulesDir = path.resolve(rootDir, 'node_modules');
  try {
    if (fs.existsSync(defaultDir)) {
      fs.accessSync(defaultDir, fs.constants.W_OK);
      return defaultDir;
    }
    fs.accessSync(nodeModulesDir, fs.constants.W_OK);
    return defaultDir;
  } catch {
    const uid = typeof process.getuid === 'function' ? process.getuid() : 'user';
    return path.join(os.tmpdir(), `vossan-vite-cache-${uid}`);
  }
}

export default defineConfig(({ command, mode }) => {
  const env = loadAdsEnv('.', mode);
  const adsValidation = validateAdsConfig(env, { mode: 'template', rootDir: '.' });
  const adsConfig = readAdsConfigFromEnv(env);
  const validPublisherId =
    adsValidation.ok && adsValidation.summary.publisherConfigured ? adsConfig.publisherId : null;
  for (const warning of adsValidation.warnings) {
    console.warn(`[ads-config] WARN: ${warning}`);
  }
  if (!adsValidation.ok) {
    const details = adsValidation.errors.map((e) => `  - ${e}`).join('\n');
    if (command === 'serve') {
      console.warn(
        `[ads-config] WARN: Dev server ignoring incomplete AdSense config (failing closed, no ads):\n${details}`,
      );
    } else {
      throw new Error(`AdSense build-time config validation failed:\n${details}`);
    }
  }
  const definedAdsEnv: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('VITE_ADSENSE_')) {
      definedAdsEnv[`import.meta.env.${key}`] = JSON.stringify(adsValidation.ok ? value : '');
    }
  }
  return {
    cacheDir: resolveWritableViteCacheDir(import.meta.dirname),
    define: definedAdsEnv,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'offline.html'],
        manifest: {
          id: '/',
          name: 'Vossan AI — Personal Operating System',
          short_name: 'Vossan',
          description: 'Vossan is the free, private AI Personal OS for habits, goals, focus, fitness, and growth — everything stays on your device.',
          lang: 'en',
          dir: 'ltr',
          categories: ['productivity', 'lifestyle', 'health'],
          theme_color: '#07080D',
          background_color: '#07080D',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'AI Coach',
              short_name: 'Coach',
              description: 'Open your grounded AI Personal Coach',
              url: '/coach',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Daily Planner',
              short_name: 'Planner',
              description: 'Review and organize today’s tasks',
              url: '/planner',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Habits',
              short_name: 'Habits',
              description: 'Log today’s habit progress',
              url: '/habits',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Focus Timer',
              short_name: 'Focus',
              description: 'Start an intentional deep work block',
              url: '/focus',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: false,
          skipWaiting: false,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['assets/aistudio/**', 'og/**'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/assets\//,
            /^\/ads\.txt$/,
            /^\/sw\.js$/,
            /^\/registerSW\.js$/,
            /^\/manifest\.webmanifest$/,
            /^\/sitemap\.xml$/,
            /^\/robots\.txt$/,
          ],
          runtimeCaching: [
            // Security invariant: NEVER cache API, auth, billing, entitlement, sync, backup, or AI endpoints.
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/generativelanguage\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/(checkout|billing|api)\.stripe\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/challenges\.cloudflare\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/pagead2\.googlesyndication\.com\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Injects Google AdSense site-ownership meta tag and emits dist/ads.txt when
      // VITE_ADSENSE_PUBLISHER_ID is configured, with zero client JS or network requests.
      // Emission is intentionally independent of APP_CONFIG.ads.enabled: Google's crawler
      // needs both artifacts to detect the integration for site verification and review.
      {
        name: 'adsense-site-verification',
        transformIndexHtml(html: string) {
          if (!validPublisherId) return html;
          return {
            html,
            tags: [
              {
                tag: 'meta',
                attrs: {
                  name: ADSENSE_VERIFICATION_META_NAME,
                  content: validPublisherId,
                },
                injectTo: 'head',
              },
            ],
          };
        },
        closeBundle(error?: Error): void {
          if (error || !validPublisherId) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          const adsTxt = buildAdsTxtContents(validPublisherId);
          if (adsTxt) fs.writeFileSync(path.join(distDir, 'ads.txt'), adsTxt, 'utf8');
        },
      },
      // Preload primary Latin self-hosted woff2 fonts from HTML so first paint
      // doesn't wait for CSS download + parse before fetching typography.
      {
        name: 'preload-primary-fonts',
        apply: 'build',
        transformIndexHtml(html: string, ctx: { bundle?: Record<string, { fileName?: string }> }) {
          if (!ctx?.bundle) return html;
          const primaryFontPatterns = [
            /plus-jakarta-sans-latin-wght-normal.*\.woff2$/,
            /jetbrains-mono-latin-wght-normal.*\.woff2$/,
            /orbitron-latin-700-normal.*\.woff2$/,
          ];
          const tags = Object.values(ctx.bundle)
            .map((entry) => entry?.fileName)
            .filter(
              (fileName): fileName is string =>
                typeof fileName === 'string' && primaryFontPatterns.some((re) => re.test(fileName)),
            )
            .map((fileName) => ({
              tag: 'link',
              attrs: {
                rel: 'preload',
                as: 'font',
                type: 'font/woff2',
                crossorigin: 'anonymous',
                href: `/${fileName}`,
              },
              injectTo: 'head' as const,
            }));
          return tags.length > 0 ? { html, tags } : html;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      manifest: true,
      rolldownOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          'welcome-css': path.resolve(import.meta.dirname, 'src/presentation/marketing/welcome/welcome.css'),
        },
        output: {
          // Split stable third-party libraries into their own chunks so app-only
          // releases do not force users to re-download unchanged vendor code.
          codeSplitting: {
            groups: [
              {
                name(moduleId) {
                  if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(moduleId)) {
                    return 'react-vendor';
                  }
                  if (/[\\/]node_modules[\\/]motion/.test(moduleId)) {
                    return 'motion-vendor';
                  }
                  if (/[\\/]node_modules[\\/]recharts[\\/]/.test(moduleId)) {
                    return 'recharts-vendor';
                  }
                  if (/[\\/]node_modules[\\/](dexie|zod)[\\/]/.test(moduleId)) {
                    return 'data-vendor';
                  }
                  return null;
                },
              },
            ],
          },
        },
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'motion/react', 'lucide-react', 'recharts', 'dexie'],
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
