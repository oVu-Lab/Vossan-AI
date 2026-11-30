/**
 * Cloudflare Pages Function — Minimal `/api/*` Service Binding Proxy.
 *
 * Architecture guarantees:
 * - Invoked ONLY for `/api/*` requests (enforced by `public/_routes.json` -> `dist/_routes.json`).
 * - Static HTML, JS, CSS, fonts, icons, PWA files, and SPA routes never invoke this Function.
 * - Forwards requests directly to the existing Vossan AI backend Worker via Cloudflare Service Binding
 *   (`env.MERIDIAN_API`), preserving method, path, query string, headers, cookies, CSRF headers,
 *   streaming SSE bodies, and `Set-Cookie` headers verbatim.
 * - Zero duplicate auth, CSRF, D1, Durable Object, or business logic.
 * - Zero logging of credentials, session cookies, API keys, or private payloads.
 */

export interface ServiceBindingFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface PagesApiProxyEnv {
  MERIDIAN_API?: ServiceBindingFetcher;
}

export interface PagesFunctionContext {
  request: Request;
  env: PagesApiProxyEnv;
}

const NO_STORE_CACHE_CONTROL = 'no-store, no-cache, must-revalidate, private';

export async function forwardApiRequest(
  request: Request,
  env: PagesApiProxyEnv,
): Promise<Response> {
  if (!env.MERIDIAN_API || typeof env.MERIDIAN_API.fetch !== 'function') {
    return new Response(
      JSON.stringify({
        code: 'BACKEND_SERVICE_UNBOUND',
        message: 'Backend API service binding (MERIDIAN_API) is not configured for this Pages environment.',
        retryable: false,
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': NO_STORE_CACHE_CONTROL,
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  }

  const upstreamResponse = await env.MERIDIAN_API.fetch(request);

  // Preserve status, Set-Cookie, and streaming bodies verbatim; ensure API responses are never cached.
  if (upstreamResponse.headers.has('cache-control')) {
    return upstreamResponse;
  }

  const headers = new Headers(upstreamResponse.headers);
  headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return forwardApiRequest(context.request, context.env);
}
