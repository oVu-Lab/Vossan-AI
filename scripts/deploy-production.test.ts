import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const SCRIPT_PATH = path.join(process.cwd(), 'scripts/deploy-production.sh');

describe('Production Deployment Script (scripts/deploy-production.sh)', () => {
  it('1. Passes bash syntax validation (bash -n)', () => {
    execFileSync('bash', ['-n', SCRIPT_PATH], { stdio: 'pipe' });
  });

  it('2. Targets wrangler.worker.jsonc --env production for all Worker Wrangler commands (including secret list)', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');

    assert.ok(
      src.includes('npx wrangler secret list -c "$WORKER_CONFIG" --env production --format json'),
      'Stage 4 must pass -c "$WORKER_CONFIG" --env production so Wrangler does not reject it as a Pages project',
    );
    assert.ok(
      !src.includes('wrangler secret list --name='),
      'Must not call wrangler secret list --name= without -c wrangler.worker.jsonc',
    );
    assert.ok(
      src.includes('npx wrangler deployments list -c "$WORKER_CONFIG" --env production'),
      'Worker deployment checks must pass -c "$WORKER_CONFIG" --env production',
    );
    assert.ok(
      src.includes('npx wrangler versions list -c "$WORKER_CONFIG" --env production'),
      'Worker version checks must pass -c "$WORKER_CONFIG" --env production',
    );
  });

  it('3. Distinguishes Wrangler auth/API failures from missing secrets and provides exact secret put commands', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');
    assert.ok(src.includes('SECRET_LIST_EXIT != 0'));
    assert.ok(src.includes('Wrangler authentication/API error while listing secrets'));
    assert.ok(src.includes('npx wrangler secret put %s -c %s --env production'));
  });

  it('4. Stage 11 handles Wrangler relative timestamp statuses alongside Success/Active and checks failures first', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');
    assert.ok(src.includes('Failure|Failed|Error|Canceled'));
    assert.ok(src.includes('Building|Initializing|Cloning|Deploying|Queued'));
    assert.ok(src.includes('Success|Active|just now|'));
  });

  it('5. Never disables TLS verification anywhere in the deployment script', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');
    assert.ok(!/(^|\s)(-k|--insecure)(\s|$)/.test(src), 'Must never pass -k or --insecure to curl');
    assert.ok(!src.includes('NODE_TLS_REJECT_UNAUTHORIZED=0'), 'Must never disable Node TLS verification');
    assert.ok(src.includes('verified_curl'), 'All HTTPS curl calls must go through verified_curl');
  });

  it('6. Supports --help and --smoke-only without running Stages 1-11', () => {
    const helpOut = execFileSync('bash', [SCRIPT_PATH, '--help'], { encoding: 'utf8' });
    assert.ok(helpOut.includes('--smoke-only'));

    assert.throws(
      () => execFileSync('bash', [SCRIPT_PATH, '--unknown-flag'], { stdio: 'pipe' }),
      /Unknown option/,
    );
  });

  it('7. Stage 12 --smoke-only passes with explicit --cacert and ignores poisoned CURL_CA_BUNDLE/SSL_CERT_FILE', () => {
    const tmpDir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'vossan-smoke-ok-'));
    const mockCurl = path.join(tmpDir, 'mock-curl.sh');
    const logFile = path.join(tmpDir, 'curl.log');
    const dummyCa = path.join(tmpDir, 'ca.pem');
    fs.writeFileSync(dummyCa, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');
    fs.writeFileSync(
      mockCurl,
      `#!/usr/bin/env bash
set -euo pipefail
printf 'CURL_CA_BUNDLE=%s SSL_CERT_FILE=%s ARGS=%s\n' "\${CURL_CA_BUNDLE:-}" "\${SSL_CERT_FILE:-}" "$*" >> "${logFile}"
url=""
for arg in "$@"; do
  if [[ "$arg" == https://* ]]; then
    url="$arg"
  fi
done
case "$url" in
  *"/api/ai/health")
    printf '{"provider":"gemini","status":"unconfigured"}\n200'
    ;;
  *"/api/auth/me")
    printf '{"authenticated":false}\n200'
    ;;
  *"/api/ai/test")
    printf '{"error":{"code":"TURNSTILE_REQUIRED"}}\n403'
    ;;
  *)
    printf '200'
    ;;
esac
`,
      { mode: 0o755 },
    );

    try {
      const out = execFileSync('bash', [SCRIPT_PATH, '--smoke-only'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `/usr/local/bin:/opt/homebrew/bin:${process.env.PATH || ''}`,
          VOSSAN_CURL_BIN: mockCurl,
          VOSSAN_CA_BUNDLE: dummyCa,
          CURL_CA_BUNDLE: '/nonexistent/poisoned-ca.pem',
          SSL_CERT_FILE: '/nonexistent/poisoned-ssl.pem',
        },
      });
      assert.ok(out.includes('PRODUCTION SMOKE TESTS COMPLETE'));
      assert.ok(!out.includes('[STAGE] 1.'));
      const log = fs.readFileSync(logFile, 'utf8');
      assert.ok(log.includes(`--cacert ${dummyCa}`));
      assert.ok(log.includes('CURL_CA_BUNDLE= SSL_CERT_FILE='));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('8. Retries curl exit 60 with Node rootCertificates CA bundle and fails loudly if TLS verification still fails', () => {
    const tmpDir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'vossan-smoke-tls60-'));
    const mockCurlRecover = path.join(tmpDir, 'mock-curl-recover.sh');
    const mockCurlFail = path.join(tmpDir, 'mock-curl-fail.sh');
    const attemptsFile = path.join(tmpDir, 'attempts.txt');
    const dummyCa = path.join(tmpDir, 'ca.pem');
    fs.writeFileSync(dummyCa, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');

    fs.writeFileSync(
      mockCurlRecover,
      `#!/usr/bin/env bash
set -euo pipefail
count=0
if [[ -f "${attemptsFile}" ]]; then
  count="$(cat "${attemptsFile}")"
fi
count=$((count + 1))
printf '%s' "$count" > "${attemptsFile}"
if (( count == 1 )); then
  echo "curl: (60) SSL certificate problem: unable to get local issuer certificate" >&2
  exit 60
fi
url=""
for arg in "$@"; do
  if [[ "$arg" == https://* ]]; then
    url="$arg"
  fi
done
case "$url" in
  *"/api/ai/health") printf '{"provider":"gemini"}\n200' ;;
  *"/api/auth/me") printf '{"authenticated":false}\n200' ;;
  *"/api/ai/test") printf '{"error":{"code":"TURNSTILE_REQUIRED"}}\n403' ;;
  *) printf '200' ;;
esac
`,
      { mode: 0o755 },
    );

    fs.writeFileSync(
      mockCurlFail,
      `#!/usr/bin/env bash
echo "curl: (60) SSL certificate problem: unable to get local issuer certificate" >&2
exit 60
`,
      { mode: 0o755 },
    );

    try {
      const recoveredOut = execFileSync('bash', [SCRIPT_PATH, '--smoke-only'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `/usr/local/bin:/opt/homebrew/bin:${process.env.PATH || ''}`,
          VOSSAN_CURL_BIN: mockCurlRecover,
          VOSSAN_CA_BUNDLE: dummyCa,
        },
      });
      assert.ok(recoveredOut.includes('PRODUCTION SMOKE TESTS COMPLETE'));
      assert.equal(fs.readFileSync(attemptsFile, 'utf8'), '5');

      assert.throws(
        () =>
          execFileSync('bash', [SCRIPT_PATH, '--smoke-only'], {
            encoding: 'utf8',
            stdio: 'pipe',
            env: {
              ...process.env,
              PATH: `/usr/local/bin:/opt/homebrew/bin:${process.env.PATH || ''}`,
              VOSSAN_CURL_BIN: mockCurlFail,
              VOSSAN_CA_BUNDLE: dummyCa,
            },
          }),
        (err: unknown) => {
          const stderr = (err as { stderr?: Buffer | string })?.stderr?.toString() || '';
          return stderr.includes('[TLS DIAGNOSTIC]') && stderr.includes('openssl s_client');
        },
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
