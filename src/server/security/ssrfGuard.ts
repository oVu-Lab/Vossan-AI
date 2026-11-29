/**
 * Workers-Compatible Strict Custom Provider URL Validator & SSRF Guard (L2 Server).
 *
 * Zero Node.js dependencies (`node:net` and `node:dns` are NOT imported) so this module
 * runs identically in Cloudflare Workers (`workerd`), Node.js, and unit tests.
 *
 * Security invariants:
 * - HTTPS only (blocks http:, file:, ftp:, data:, javascript:, ws:, etc.).
 * - Rejects embedded credentials, query strings, and URL fragments.
 * - Blocks loopback, RFC1918 private, CGNAT, link-local / cloud metadata (169.254.169.254),
 *   multicast, unspecified, IPv4-mapped IPv6, and internal hostnames.
 * - Supports optional explicit hostname allowlist (`allowedHosts`) for locked-down deployments.
 * - Supports optional DNS-over-HTTPS (DoH) resolution check to block DNS rebinding to private IPs.
 * - Upstream fetches MUST use `redirect: 'error'` so HTTP redirects cannot bypass the allowlist.
 */

export interface SsrfValidationResult {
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
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.localdomain',
  '.corp',
  '.lan',
  '.intranet',
];

const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isIPv4Literal(value: string): boolean {
  const match = value.match(IPV4_REGEX);
  if (!match) return false;
  for (let i = 1; i <= 4; i += 1) {
    const octet = Number.parseInt(match[i], 10);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return false;
  }
  return true;
}

export function isIPv6Literal(value: string): boolean {
  const clean = value.replace(/^\[|\]$/g, '');
  if (!clean.includes(':')) return false;
  if (!/^[0-9a-fA-F:.]+$/.test(clean)) return false;
  // Reject triple colons or multiple :: compressions
  if (clean.includes(':::')) return false;
  if ((clean.match(/::/g) ?? []).length > 1) return false;
  return true;
}

export function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === '::' || lower === '::1' || lower === '0:0:0:0:0:0:0:0' || lower === '0:0:0:0:0:0:0:1') {
    return true;
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 unique local
  if (/^fe[89ab]/i.test(lower)) return true; // fe80::/10 link-local
  if (lower.startsWith('ff')) return true; // multicast
  if (lower.startsWith('2001:db8:')) return true; // documentation
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (isIPv4Literal(mapped)) {
      return isPrivateOrReservedIPv4(mapped);
    }
    // Hex-encoded IPv4-mapped IPv6 (e.g., ::ffff:7f00:1)
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIPv4(ipv4);
    }
    return true;
  }
  return false;
}

export function isPrivateOrReservedIP(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '');
  if (isIPv4Literal(clean)) return isPrivateOrReservedIPv4(clean);
  if (isIPv6Literal(clean)) return isPrivateOrReservedIPv6(clean);
  return true;
}

function matchesAllowedHost(hostname: string, allowedHosts: readonly string[]): boolean {
  const lower = hostname.toLowerCase();
  for (const raw of allowedHosts) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(1); // '.example.com'
      if (lower.endsWith(suffix) && lower.length > suffix.length) {
        return true;
      }
    } else if (lower === entry) {
      return true;
    }
  }
  return false;
}

export function validateCustomProviderUrlSyntax(
  rawUrl: string,
  options?: { allowedHosts?: readonly string[] },
): SsrfValidationResult {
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
    return {
      valid: false,
      error: 'Please enter a valid HTTPS Base URL (for example, https://api.openai.com/v1).',
    };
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

  // Block non-standard ports commonly used for internal services
  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Custom provider Base URL must use standard HTTPS port 443.' };
  }

  const hostLower = parsed.hostname.toLowerCase();
  const unbracketed = hostLower.replace(/^\[|\]$/g, '');
  if (!unbracketed || BLOCKED_HOSTNAMES.has(unbracketed) || BLOCKED_SUFFIXES.some((s) => unbracketed.endsWith(s))) {
    return { valid: false, error: 'Private, loopback, and internal network endpoints are not allowed.' };
  }

  // Reject decimal/octal/hex integer IP tricks (e.g., 2130706433 or 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(unbracketed)) {
    return { valid: false, error: 'Numeric IP hostnames are not allowed.' };
  }

  if (isIPv4Literal(unbracketed) || isIPv6Literal(unbracketed)) {
    if (isPrivateOrReservedIP(unbracketed)) {
      return { valid: false, error: 'Private, loopback, and link-local IP addresses are not allowed.' };
    }
  } else if (!unbracketed.includes('.')) {
    return { valid: false, error: 'Custom provider host must be a fully qualified public domain name.' };
  }

  if (options?.allowedHosts && options.allowedHosts.length > 0) {
    if (!matchesAllowedHost(unbracketed, options.allowedHosts)) {
      return {
        valid: false,
        error: `Custom provider host "${unbracketed}" is not in the server's allowed provider list.`,
      };
    }
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const normalizedBaseUrl = `${parsed.protocol}//${parsed.host}${normalizedPath}`;

  return {
    valid: true,
    normalizedBaseUrl,
    hostname: unbracketed,
  };
}

export async function resolveHostViaDoh(
  hostname: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const ips: string[] = [];
  for (const recordType of ['A', 'AAAA'] as const) {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${recordType}`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/dns-json' },
      redirect: 'error',
    });
    if (!res.ok) continue;
    const json = (await res.json().catch(() => null)) as {
      Answer?: Array<{ type?: number; data?: string }>;
    } | null;
    if (!Array.isArray(json?.Answer)) continue;
    for (const ans of json.Answer) {
      if ((ans.type === 1 || ans.type === 28) && typeof ans.data === 'string') {
        ips.push(ans.data.trim());
      }
    }
  }
  return ips;
}

export async function assertSafeCustomProviderUrl(
  rawUrl: string,
  options?: {
    allowedHosts?: readonly string[];
    verifyDnsViaDoh?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<{ normalizedBaseUrl: string; hostname: string }> {
  const syntax = validateCustomProviderUrlSyntax(rawUrl, {
    allowedHosts: options?.allowedHosts,
  });
  if (!syntax.valid || !syntax.normalizedBaseUrl || !syntax.hostname) {
    throw new Error(syntax.error || 'Invalid custom provider Base URL.');
  }

  if (isIPv4Literal(syntax.hostname) || isIPv6Literal(syntax.hostname)) {
    if (isPrivateOrReservedIP(syntax.hostname)) {
      throw new Error('Private or internal IP addresses are not allowed.');
    }
    return { normalizedBaseUrl: syntax.normalizedBaseUrl, hostname: syntax.hostname };
  }

  if (options?.verifyDnsViaDoh) {
    let resolvedIps: string[];
    try {
      resolvedIps = await resolveHostViaDoh(syntax.hostname, options.fetchImpl ?? fetch);
    } catch {
      throw new Error(`Could not resolve custom provider host "${syntax.hostname}". Please verify the Base URL.`);
    }
    if (resolvedIps.length === 0) {
      throw new Error(`Custom provider host "${syntax.hostname}" did not resolve to any public IP address.`);
    }
    for (const ip of resolvedIps) {
      if (isPrivateOrReservedIP(ip)) {
        throw new Error('Custom provider endpoint resolves to a private or internal network address and was blocked.');
      }
    }
  }

  return { normalizedBaseUrl: syntax.normalizedBaseUrl, hostname: syntax.hostname };
}

export function buildSafeCustomEndpoint(
  normalizedBaseUrl: string,
  suffix: '/models' | '/chat/completions',
): string {
  const clean = normalizedBaseUrl.replace(/\/+$/, '');
  if (clean.endsWith(suffix)) return clean;
  return `${clean}${suffix}`;
}
