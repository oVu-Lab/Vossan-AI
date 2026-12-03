export const CSRF_HEADER_NAME = 'x-meridian-csrf-token';

let csrfToken: string | null = null;
let tokenGeneration = 0;
let inFlightRefresh: Promise<string | null> | null = null;

export function rememberCsrfTokenFromResponse(response: Response): string | null {
  const token = response.headers.get(CSRF_HEADER_NAME)?.trim();
  if (!token) return null;
  if (token !== csrfToken) {
    csrfToken = token;
    tokenGeneration += 1;
  }
  return token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

export function getCsrfTokenGeneration(): number {
  return tokenGeneration;
}

export function withCsrfToken(headers: HeadersInit = {}): HeadersInit {
  if (!csrfToken) return headers;
  const next = new Headers(headers);
  next.set(CSRF_HEADER_NAME, csrfToken);
  return next;
}

export function clearCsrfToken(): void {
  csrfToken = null;
  tokenGeneration += 1;
  inFlightRefresh = null;
}

export async function refreshCsrfToken(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    const response = await fetchImpl(url, {
      ...init,
      credentials: 'include',
      headers: withCsrfToken(init?.headers ?? {}),
    });
    return rememberCsrfTokenFromResponse(response);
  })();
  try {
    return await inFlightRefresh;
  } finally {
    inFlightRefresh = null;
  }
}
