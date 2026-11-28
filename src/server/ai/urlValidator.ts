import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Strict Custom Provider Base URL Validator & SSRF Guard (Server-Only).
 *
 * Enforces:
 * - Valid HTTPS URLs only by default (blocks http:, file:, ftp:, data:, javascript:).
 * - Rejects embedded username/password credentials in URLs.
 * - Blocks loopback, private RFC1918, carrier-grade NAT, link-local / cloud metadata,
 *   and internal hostnames both syntactically and after DNS resolution.
 */

export interface UrlValidationResult {
  valid: boolean;
  normalizedBaseUrl?: string;
  hostname?: string;
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.localdomain'];

export function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 current network
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === '::' || lower === '::1') return true; // unspecified / loopback
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 unique local
  if (/^fe[89ab]/i.test(lower)) return true; // fe80::/10 link-local
  if (lower.startsWith('ff')) return true; // multicast
  // IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIP(mapped) === 4) {
      return isPrivateOrReservedIPv4(mapped);
    }
    return true;
  }
  return false;
}

export function isPrivateOrReservedIP(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (version === 4) return isPrivateOrReservedIPv4(clean);
  if (version === 6) return isPrivateOrReservedIPv6(clean);
  return true;
}

/**
 * Synchronous syntactic validation of a user-entered Custom Provider Base URL.
 */
export function validateCustomBaseUrlSyntax(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Base URL is required.' };
  }
  if (trimmed.length > 512) {
    return { valid: false, error: 'Base URL is too long.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Please enter a valid HTTPS Base URL (for example, https://api.openai.com/v1).' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Custom provider Base URL must use HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Base URL must not contain embedded credentials.' };
  }

  if (parsed.search || parsed.hash) {
    return { valid: false, error: 'Base URL must not include query parameters or fragments.' };
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (!hostLower || BLOCKED_HOSTNAMES.has(hostLower) || BLOCKED_SUFFIXES.some((s) => hostLower.endsWith(s))) {
    return { valid: false, error: 'Private, loopback, and internal network endpoints are not allowed.' };
  }

  const unbracketedHost = hostLower.replace(/^\[|\]$/g, '');
  if (net.isIP(unbracketedHost) !== 0 && isPrivateOrReservedIP(unbracketedHost)) {
    return { valid: false, error: 'Private, loopback, and link-local IP addresses are not allowed.' };
  }

  // Strip trailing slashes for consistent path joining
  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const normalizedBaseUrl = `${parsed.protocol}//${parsed.host}${normalizedPath}`;

  return {
    valid: true,
    normalizedBaseUrl,
    hostname: unbracketedHost,
  };
}

/**
 * Full async SSRF validation: syntactic validation + DNS resolution verification
 * ensuring the hostname resolves exclusively to public routable IP addresses.
 */
export async function assertSafeCustomBaseUrl(
  rawUrl: string,
  lookupFn: (hostname: string) => Promise<Array<{ address: string; family: number }>> = (host) =>
    dns.lookup(host, { all: true }),
): Promise<{ normalizedBaseUrl: string; hostname: string }> {
  const syntax = validateCustomBaseUrlSyntax(rawUrl);
  if (!syntax.valid || !syntax.normalizedBaseUrl || !syntax.hostname) {
    throw new Error(syntax.error || 'Invalid custom provider Base URL.');
  }

  if (net.isIP(syntax.hostname) !== 0) {
    if (isPrivateOrReservedIP(syntax.hostname)) {
      throw new Error('Private or internal IP addresses are not allowed.');
    }
    return { normalizedBaseUrl: syntax.normalizedBaseUrl, hostname: syntax.hostname };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(syntax.hostname);
  } catch {
    throw new Error(`Could not resolve custom provider host "${syntax.hostname}". Please verify the Base URL.`);
  }

  if (!records || records.length === 0) {
    throw new Error(`Custom provider host "${syntax.hostname}" did not resolve to any address.`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIP(rec.address)) {
      throw new Error('Custom provider endpoint resolves to a private or internal network address and was blocked.');
    }
  }

  return { normalizedBaseUrl: syntax.normalizedBaseUrl, hostname: syntax.hostname };
}

/**
 * Safely appends an OpenAI-compatible path (/models or /chat/completions)
 * to a normalized Base URL.
 */
export function buildCustomProviderEndpoint(normalizedBaseUrl: string, suffix: '/models' | '/chat/completions'): string {
  const clean = normalizedBaseUrl.replace(/\/+$/, '');
  if (clean.endsWith(suffix)) {
    return clean;
  }
  return `${clean}${suffix}`;
}
