#!/usr/bin/env bash
set -euo pipefail

# Vossan AI — Production Cloudflare Deployment Script
#
# Deploys and verifies the existing Production infrastructure:
# - Account: 0173b700012a7e135f199abc24629722 (Vossan Personal AI Tracker)
# - D1:      meridian-premium-db (6150cc4c-c308-434a-b546-255d7c38be7d)
# - Worker:  vossan-ai-production (via wrangler.worker.jsonc)
# - Pages:   vossan-ai (vossan-ai.pages.dev via Git integration on main)
#
# Never creates duplicate resources, never touches Preview, never prints secrets,
# and never force-pushes Git history.

readonly EXPECTED_ACCOUNT_ID="0173b700012a7e135f199abc24629722"
readonly EXPECTED_D1_NAME="meridian-premium-db"
readonly EXPECTED_D1_UUID="6150cc4c-c308-434a-b546-255d7c38be7d"
readonly EXPECTED_WORKER_NAME="vossan-ai-production"
readonly EXPECTED_PAGES_PROJECT="vossan-ai"
readonly EXPECTED_PAGES_URL="https://vossan-ai.pages.dev"
readonly WORKER_CONFIG="wrangler.worker.jsonc"
readonly PAGES_CONFIG="wrangler.jsonc"
readonly EXPECTED_COMMIT_ANCESTOR="dfe1b6b"

stage() {
  printf '\n====================================================================\n'
  printf '[STAGE] %s\n' "$1"
  printf '====================================================================\n'
}

fail() {
  printf '\n[ERROR] %s\n' "$1" >&2
  exit 1
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Required command '$1' is not installed or not in PATH."
}

usage() {
  cat <<'EOF'
Usage: bash scripts/deploy-production.sh [--smoke-only] [--help]

Options:
  --smoke-only  Skip Stages 1-11 and run only Stage 12 Production smoke tests.
  -h, --help    Show this help message.
EOF
}

SMOKE_ONLY="false"
while (( $# > 0 )); do
  case "$1" in
    --smoke-only)
      SMOKE_ONLY="true"
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      fail "Unknown option: $1"
      ;;
  esac
  shift
done

resolve_curl_bin() {
  if [[ -n "${VOSSAN_CURL_BIN:-}" ]]; then
    printf '%s' "$VOSSAN_CURL_BIN"
    return 0
  fi
  if [[ "$(uname -s 2>/dev/null || true)" == "Darwin" && -x "/usr/bin/curl" ]]; then
    printf '%s' "/usr/bin/curl"
    return 0
  fi
  command -v curl
}

resolve_ca_bundle() {
  if [[ -n "${VOSSAN_CA_BUNDLE:-}" ]]; then
    if [[ -r "$VOSSAN_CA_BUNDLE" && -s "$VOSSAN_CA_BUNDLE" ]]; then
      printf '%s' "$VOSSAN_CA_BUNDLE"
      return 0
    fi
    return 1
  fi
  local candidate
  for candidate in \
    /etc/ssl/cert.pem \
    /opt/homebrew/etc/ca-certificates/cert.pem \
    /usr/local/etc/ca-certificates/cert.pem \
    /opt/homebrew/etc/openssl@3/cert.pem \
    /usr/local/etc/openssl@3/cert.pem \
    /etc/ssl/certs/ca-certificates.crt; do
    if [[ -r "$candidate" && -s "$candidate" ]]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

verified_curl() {
  local curl_bin ca_bundle rc node_ca_bundle
  curl_bin="$(resolve_curl_bin)" || fail "Required command 'curl' is not installed or not in PATH."
  ca_bundle="$(resolve_ca_bundle || true)"

  set +e
  if [[ -n "$ca_bundle" ]]; then
    env -u CURL_CA_BUNDLE -u SSL_CERT_FILE -u SSL_CERT_DIR "$curl_bin" --cacert "$ca_bundle" "$@"
    rc=$?
  else
    "$curl_bin" "$@"
    rc=$?
  fi
  set -e

  if (( rc == 60 || rc == 77 )); then
    if command -v node >/dev/null 2>&1; then
      node_ca_bundle="$(mktemp "${TMPDIR:-/tmp}/vossan-ca-bundle.XXXXXX.pem")"
      if node -e 'const fs = require("fs"), tls = require("tls"); fs.writeFileSync(process.argv[1], tls.rootCertificates.join("\n") + "\n");' "$node_ca_bundle" 2>/dev/null; then
        set +e
        env -u CURL_CA_BUNDLE -u SSL_CERT_FILE -u SSL_CERT_DIR "$curl_bin" --cacert "$node_ca_bundle" "$@"
        rc=$?
        set -e
      fi
      rm -f "$node_ca_bundle"
    fi
  fi

  if (( rc == 60 || rc == 77 )); then
    printf '\n[TLS DIAGNOSTIC] curl exited with code %d using %s (CA bundle: %s; env CURL_CA_BUNDLE=%s, SSL_CERT_FILE=%s).\n' \
      "$rc" "$curl_bin" "${ca_bundle:-default}" "${CURL_CA_BUNDLE:-<unset>}" "${SSL_CERT_FILE:-<unset>}" >&2
    printf '[TLS DIAGNOSTIC] Verify the endpoint chain independently:\n  openssl s_client -connect vossan-ai.pages.dev:443 -servername vossan-ai.pages.dev -showcerts </dev/null\n' >&2
  fi

  return "$rc"
}

if [[ "$SMOKE_ONLY" != "true" ]]; then

# ------------------------------------------------------------------------------
# Stage 1: Verify repository path, Git branch, working tree, HEAD & remote state
# ------------------------------------------------------------------------------
stage "1. Verifying repository path, Git branch, working tree, and remote state"

require_cmd git
require_cmd node
require_cmd npm
require_cmd npx
require_cmd curl

REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || fail "Not inside a Git repository."
cd "$REPO_ROOT"

for required_file in \
  "$WORKER_CONFIG" \
  "$PAGES_CONFIG" \
  "package.json" \
  "functions/api/[[path]].ts" \
  "migrations/0001_premium_initial_schema.sql" \
  "migrations/0002_auth_recovery_and_verification.sql"; do
  [[ -f "$required_file" ]] || fail "Required file '$required_file' is missing from $REPO_ROOT."
done

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[[ "$CURRENT_BRANCH" == "main" ]] || fail "Current Git branch is '$CURRENT_BRANCH'; must be 'main'."

if [[ -n "$(git status --porcelain)" ]]; then
  fail "Working tree is not clean. Commit or stash changes before running Production deployment."
fi

LOCAL_HEAD="$(git rev-parse --short HEAD)"
LOCAL_HEAD_FULL="$(git rev-parse HEAD)"

if ! git merge-base --is-ancestor "$EXPECTED_COMMIT_ANCESTOR" HEAD 2>/dev/null; then
  fail "Local HEAD ($LOCAL_HEAD) does not include required repair commit '$EXPECTED_COMMIT_ANCESTOR'."
fi

git fetch origin main --quiet || fail "Unable to fetch origin/main."
REMOTE_HEAD_FULL="$(git rev-parse origin/main)"
REMOTE_HEAD="$(git rev-parse --short origin/main)"

if ! git merge-base --is-ancestor "$REMOTE_HEAD_FULL" "$LOCAL_HEAD_FULL" 2>/dev/null; then
  fail "Local main ($LOCAL_HEAD) has diverged from origin/main ($REMOTE_HEAD). Reconcile without force-pushing."
fi

printf 'Repository: %s\n' "$REPO_ROOT"
printf 'Branch:     %s (HEAD=%s, origin/main=%s)\n' "$CURRENT_BRANCH" "$LOCAL_HEAD" "$REMOTE_HEAD"

# ------------------------------------------------------------------------------
# Stage 2: Verify Wrangler authentication & exact Cloudflare account ID
# ------------------------------------------------------------------------------
stage "2. Verifying Wrangler authentication and Cloudflare account ID"

if [[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" && "${CLOUDFLARE_ACCOUNT_ID}" != "$EXPECTED_ACCOUNT_ID" ]]; then
  fail "CLOUDFLARE_ACCOUNT_ID is set to '${CLOUDFLARE_ACCOUNT_ID}', expected '${EXPECTED_ACCOUNT_ID}'."
fi
export CLOUDFLARE_ACCOUNT_ID="$EXPECTED_ACCOUNT_ID"

WHOAMI_OUTPUT="$(npx wrangler whoami 2>&1)" || fail "Wrangler is not authenticated. Run 'npx wrangler login' or export CLOUDFLARE_API_TOKEN."
if ! printf '%s' "$WHOAMI_OUTPUT" | grep -q "$EXPECTED_ACCOUNT_ID"; then
  fail "Authenticated Wrangler session does not have access to account ID $EXPECTED_ACCOUNT_ID."
fi
printf 'Authenticated to Cloudflare account %s.\n' "$EXPECTED_ACCOUNT_ID"

# ------------------------------------------------------------------------------
# Stage 3: Verify existing Production Pages project, Worker, and D1 database
# ------------------------------------------------------------------------------
stage "3. Verifying existing Production Cloudflare resources (no resource creation)"

D1_LIST_OUT="$(npx wrangler d1 list 2>&1)" || fail "Failed to list Cloudflare D1 databases."
if ! printf '%s' "$D1_LIST_OUT" | grep -q "$EXPECTED_D1_UUID"; then
  fail "Production D1 database '$EXPECTED_D1_NAME' ($EXPECTED_D1_UUID) not found in account $EXPECTED_ACCOUNT_ID."
fi
printf 'Verified D1 database: %s (%s)\n' "$EXPECTED_D1_NAME" "$EXPECTED_D1_UUID"

PAGES_LIST_OUT="$(npx wrangler pages project list 2>&1)" || fail "Failed to list Cloudflare Pages projects."
if ! printf '%s' "$PAGES_LIST_OUT" | grep -q "$EXPECTED_PAGES_PROJECT"; then
  fail "Production Pages project '$EXPECTED_PAGES_PROJECT' not found in account $EXPECTED_ACCOUNT_ID."
fi
printf 'Verified Pages project: %s\n' "$EXPECTED_PAGES_PROJECT"

if ! WORKER_DEPLOYS_OUT="$(npx wrangler deployments list -c "$WORKER_CONFIG" --env production 2>&1)"; then
  printf '%s\n' "$WORKER_DEPLOYS_OUT" >&2
  fail "Production Worker '$EXPECTED_WORKER_NAME' not found or inaccessible."
fi
printf 'Verified Worker: %s\n' "$EXPECTED_WORKER_NAME"

# ------------------------------------------------------------------------------
# Stage 4: Validate required Worker secrets (names only — never print values)
# ------------------------------------------------------------------------------
stage "4. Validating required Production Worker secret names"

set +e
SECRET_LIST_OUT="$(npx wrangler secret list -c "$WORKER_CONFIG" --env production --format json 2>&1)"
SECRET_LIST_EXIT=$?
set -e

if (( SECRET_LIST_EXIT != 0 )); then
  printf '%s\n' "$SECRET_LIST_OUT" >&2
  if printf '%s' "$SECRET_LIST_OUT" | grep -qiE 'CLOUDFLARE_API_TOKEN|not authenticated|Authentication error|wrangler login'; then
    fail "Wrangler authentication/API error while listing secrets for '$EXPECTED_WORKER_NAME' (exit $SECRET_LIST_EXIT)."
  fi
  fail "Wrangler failed to list secrets for '$EXPECTED_WORKER_NAME' using '$WORKER_CONFIG' --env production (exit $SECRET_LIST_EXIT)."
fi

SECRET_NAMES_PARSED="$(node -e '
  const raw = process.argv[1];
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) { process.exit(2); }
  const arr = JSON.parse(match[0]);
  if (!Array.isArray(arr)) { process.exit(2); }
  const names = arr.map((item) => (item && typeof item.name === "string" ? item.name.trim() : "")).filter(Boolean);
  process.stdout.write(names.join("\n"));
' "$SECRET_LIST_OUT" 2>/dev/null)" || {
  printf '%s\n' "$SECRET_LIST_OUT" >&2
  fail "Unable to parse Wrangler secret list JSON for '$EXPECTED_WORKER_NAME'."
}

MISSING_WORKER_SECRETS=()
for secret_name in TURNSTILE_SECRET_KEY SESSION_ENCRYPTION_KEY CSRF_SIGNING_SECRET; do
  if ! printf '%s\n' "$SECRET_NAMES_PARSED" | grep -qx "$secret_name"; then
    MISSING_WORKER_SECRETS+=("$secret_name")
  fi
done

if (( ${#MISSING_WORKER_SECRETS[@]} > 0 )); then
  printf 'Missing required secrets on %s:\n' "$EXPECTED_WORKER_NAME" >&2
  for missing in "${MISSING_WORKER_SECRETS[@]}"; do
    printf '  - %s  ->  npx wrangler secret put %s -c %s --env production\n' "$missing" "$missing" "$WORKER_CONFIG" >&2
  done
  fail "Missing required secrets on Worker '$EXPECTED_WORKER_NAME': ${MISSING_WORKER_SECRETS[*]}."
fi
printf 'Required Worker secret names present: TURNSTILE_SECRET_KEY, SESSION_ENCRYPTION_KEY, CSRF_SIGNING_SECRET\n'

# ------------------------------------------------------------------------------
# Stage 5: Verify VITE_TURNSTILE_SITE_KEY for Pages Production build
# ------------------------------------------------------------------------------
stage "5. Verifying VITE_TURNSTILE_SITE_KEY for Pages Production build"

PAGES_SITE_KEY_VERIFIED="false"

if [[ -n "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  PAGES_API_JSON="$(verified_curl -fsS -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
    "https://api.cloudflare.com/client/v4/accounts/${EXPECTED_ACCOUNT_ID}/pages/projects/${EXPECTED_PAGES_PROJECT}" 2>/dev/null)" || true
  if [[ -n "$PAGES_API_JSON" ]]; then
    HAS_SITE_KEY="$(node -e "
      const data = JSON.parse(process.argv[1]);
      const val = data?.result?.deployment_configs?.production?.env_vars?.VITE_TURNSTILE_SITE_KEY?.value;
      process.stdout.write(typeof val === 'string' && val.trim().length > 0 ? 'yes' : 'no');
    " "$PAGES_API_JSON" 2>/dev/null || echo "no")"
    if [[ "$HAS_SITE_KEY" == "yes" ]]; then
      PAGES_SITE_KEY_VERIFIED="true"
    fi
  fi
fi

if [[ "$PAGES_SITE_KEY_VERIFIED" != "true" ]]; then
  PAGES_SECRETS_OUT="$(npx wrangler pages secret list --project-name="$EXPECTED_PAGES_PROJECT" 2>&1 || true)"
  if printf '%s' "$PAGES_SECRETS_OUT" | grep -qw "VITE_TURNSTILE_SITE_KEY"; then
    PAGES_SITE_KEY_VERIFIED="true"
  fi
fi

if [[ "$PAGES_SITE_KEY_VERIFIED" != "true" && "${CONFIRM_PAGES_TURNSTILE_SITE_KEY:-}" == "true" ]]; then
  PAGES_SITE_KEY_VERIFIED="true"
  printf 'Confirmed via CONFIRM_PAGES_TURNSTILE_SITE_KEY=true that VITE_TURNSTILE_SITE_KEY is set in Pages Production.\n'
fi

if [[ "$PAGES_SITE_KEY_VERIFIED" != "true" ]]; then
  cat >&2 <<'EOF'

[ACTION REQUIRED] VITE_TURNSTILE_SITE_KEY is not verified on Pages Production.

Before running Production deployment:
1. Open Cloudflare Dashboard -> Workers & Pages -> vossan-ai -> Settings -> Environment variables -> Production.
2. Add variable:
     Name:  VITE_TURNSTILE_SITE_KEY
     Value: <your Production Turnstile Site Key for vossan-ai.pages.dev>
3. Also confirm Pages Build settings:
     Build command:          npm run build
     Build output directory: dist
     Production branch:      main
     Bindings (Production):  MERIDIAN_API -> Service: vossan-ai-production
4. Re-run this script with CLOUDFLARE_API_TOKEN exported, or (if using `wrangler login` OAuth):
     CONFIRM_PAGES_TURNSTILE_SITE_KEY=true npm run deploy:production

EOF
  exit 1
fi
printf 'Verified Pages Production Turnstile configuration.\n'

# ------------------------------------------------------------------------------
# Stage 6: Run local pre-deploy config & bundle checks, then apply D1 migrations
# ------------------------------------------------------------------------------
stage "6. Validating local config/bundle and applying Production D1 migrations"

npm run worker:config:check
npm run worker:bundle:check

MIGRATIONS_LIST_BEFORE="$(npx wrangler d1 migrations list "$EXPECTED_D1_NAME" -c "$WORKER_CONFIG" --env production --remote 2>&1)" || fail "Failed to list remote D1 migrations."
printf '%s\n' "$MIGRATIONS_LIST_BEFORE"

if printf '%s' "$MIGRATIONS_LIST_BEFORE" | grep -qiE '0001_premium_initial_schema\.sql|0002_auth_recovery_and_verification\.sql'; then
  printf 'Applying pending Production D1 migrations...\n'
  npx wrangler d1 migrations apply "$EXPECTED_D1_NAME" -c "$WORKER_CONFIG" --env production --remote <<< "y" \
    || fail "D1 migration application failed."
else
  printf 'All Production D1 migrations are already applied.\n'
fi

# ------------------------------------------------------------------------------
# Stage 7: Verify resulting D1 schema and migration history
# ------------------------------------------------------------------------------
stage "7. Verifying Production D1 schema and migration history"

D1_TABLES_OUT="$(npx wrangler d1 execute "$EXPECTED_D1_NAME" -c "$WORKER_CONFIG" --env production --remote \
  --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" 2>&1)" \
  || fail "Failed to query Production D1 schema."

REQUIRED_TABLES=(
  users
  user_sessions
  devices
  sync_records
  applied_mutations
  sync_cursors
  xp_ledger_entries
  day_session_records
  community_posts
  community_comments
  community_reports
  account_lifecycle_events
  auth_action_tokens
  d1_migrations
)

for tbl in "${REQUIRED_TABLES[@]}"; do
  printf '%s' "$D1_TABLES_OUT" | grep -qw "$tbl" || fail "Expected D1 table '$tbl' missing after migrations."
done
printf 'Verified all %d required D1 tables exist in %s.\n' "${#REQUIRED_TABLES[@]}" "$EXPECTED_D1_NAME"

# ------------------------------------------------------------------------------
# Stage 8: Deploy Production Worker
# ------------------------------------------------------------------------------
stage "8. Deploying Production Worker ($EXPECTED_WORKER_NAME)"

npx wrangler deploy -c "$WORKER_CONFIG" --env production || fail "Worker deployment failed."

# ------------------------------------------------------------------------------
# Stage 9: Verify Worker deployment status and required bindings
# ------------------------------------------------------------------------------
stage "9. Verifying Worker deployment status and bindings"

npx wrangler deployments list -c "$WORKER_CONFIG" --env production || fail "Failed to verify Worker deployments."
npx wrangler versions list -c "$WORKER_CONFIG" --env production | head -n 20 || true

# ------------------------------------------------------------------------------
# Stage 10: Push local main to origin/main (no force-push)
# ------------------------------------------------------------------------------
stage "10. Pushing main to origin/main"

if [[ "$LOCAL_HEAD_FULL" == "$REMOTE_HEAD_FULL" ]]; then
  printf 'origin/main is already at %s; no git push needed.\n' "$LOCAL_HEAD"
else
  git push origin main || fail "git push origin main failed."
  printf 'Pushed %s to origin/main.\n' "$LOCAL_HEAD"
fi

# ------------------------------------------------------------------------------
# Stage 11: Wait for Cloudflare Pages Git integration deployment
# ------------------------------------------------------------------------------
stage "11. Waiting for Cloudflare Pages Git integration deployment on main"

PAGES_DEPLOYED="false"
for attempt in $(seq 1 30); do
  PAGES_DEPLOYS_OUT="$(npx wrangler pages deployment list --project-name="$EXPECTED_PAGES_PROJECT" 2>&1 || true)"
  if printf '%s' "$PAGES_DEPLOYS_OUT" | grep -q "$LOCAL_HEAD"; then
    MATCH_LINE="$(printf '%s\n' "$PAGES_DEPLOYS_OUT" | grep "$LOCAL_HEAD" | head -n 1)"
    if printf '%s' "$MATCH_LINE" | grep -qiE 'Failure|Failed|Error|Canceled'; then
      fail "Pages Production deployment for $LOCAL_HEAD failed ($MATCH_LINE). Check Cloudflare Pages build logs."
    fi
    if printf '%s' "$MATCH_LINE" | grep -qiE 'Building|Initializing|Cloning|Deploying|Queued'; then
      printf 'Pages deployment for %s is in progress...\n' "$LOCAL_HEAD"
    elif printf '%s' "$MATCH_LINE" | grep -qiE 'Success|Active|just now|[0-9]+[[:space:]]+(second|minute|hour|day)s?[[:space:]]+ago'; then
      PAGES_DEPLOYED="true"
      printf 'Pages Production deployment for %s succeeded.\n' "$LOCAL_HEAD"
      break
    fi
  fi
  printf 'Waiting for Pages Git deployment of %s (attempt %d/30)...\n' "$LOCAL_HEAD" "$attempt"
  sleep 10
done

if [[ "$PAGES_DEPLOYED" != "true" ]]; then
  fail "Timed out waiting for Pages Git deployment of $LOCAL_HEAD. Check Cloudflare Dashboard -> Pages -> vossan-ai -> Deployments."
fi

fi # end if [[ "$SMOKE_ONLY" != "true" ]]

# ------------------------------------------------------------------------------
# Stage 12 & 13: Verify Pages website & run Production API/Auth/Turnstile smoke tests
# ------------------------------------------------------------------------------
stage "12. Verifying Production website and running API/Auth/Turnstile smoke tests"

require_cmd curl

SITE_STATUS="$(verified_curl -sS -o /dev/null -w '%{http_code}' "$EXPECTED_PAGES_URL/")"
[[ "$SITE_STATUS" == "200" ]] || fail "Expected HTTP 200 from $EXPECTED_PAGES_URL/, got $SITE_STATUS."
printf 'Frontend %s/ -> HTTP %s\n' "$EXPECTED_PAGES_URL" "$SITE_STATUS"

HEALTH_RESP="$(verified_curl -sS -w '\n%{http_code}' "$EXPECTED_PAGES_URL/api/ai/health")"
HEALTH_CODE="${HEALTH_RESP##*$'\n'}"
HEALTH_BODY="${HEALTH_RESP%$'\n'*}"
[[ "$HEALTH_CODE" == "200" ]] || fail "Expected HTTP 200 from /api/ai/health, got $HEALTH_CODE ($HEALTH_BODY)."
printf '%s' "$HEALTH_BODY" | grep -q '"provider"' || fail "/api/ai/health response missing expected JSON fields: $HEALTH_BODY"
printf 'GET /api/ai/health -> HTTP %s\n' "$HEALTH_CODE"

AUTH_ME_RESP="$(verified_curl -sS -w '\n%{http_code}' "$EXPECTED_PAGES_URL/api/auth/me")"
AUTH_ME_CODE="${AUTH_ME_RESP##*$'\n'}"
AUTH_ME_BODY="${AUTH_ME_RESP%$'\n'*}"
if [[ "$AUTH_ME_CODE" != "200" && "$AUTH_ME_CODE" != "401" ]]; then
  fail "Unexpected HTTP $AUTH_ME_CODE from /api/auth/me (expected 200 unauthenticated or 401): $AUTH_ME_BODY"
fi
if printf '%s' "$AUTH_ME_BODY" | grep -qE 'BACKEND_SERVICE_UNBOUND|D1_NOT_CONFIGURED'; then
  fail "/api/auth/me reported missing binding: $AUTH_ME_BODY"
fi
printf 'GET /api/auth/me -> HTTP %s (D1 & Service Binding healthy)\n' "$AUTH_ME_CODE"

TS_RESP="$(verified_curl -sS -w '\n%{http_code}' -X POST "$EXPECTED_PAGES_URL/api/ai/test" \
  -H "Origin: $EXPECTED_PAGES_URL" \
  -H "Content-Type: application/json" \
  -H "X-Meridian-AI-Request: 1" \
  -d '{"provider":"gemini"}')"
TS_CODE="${TS_RESP##*$'\n'}"
TS_BODY="${TS_RESP%$'\n'*}"
[[ "$TS_CODE" == "403" ]] || fail "Expected HTTP 403 TURNSTILE_REQUIRED from unverified POST /api/ai/test, got $TS_CODE ($TS_BODY)."
printf '%s' "$TS_BODY" | grep -q 'TURNSTILE_REQUIRED' || fail "Expected TURNSTILE_REQUIRED error code on POST /api/ai/test, got: $TS_BODY"
printf 'POST /api/ai/test (without token) -> HTTP 403 TURNSTILE_REQUIRED (fail-closed verified)\n'

printf '\n====================================================================\n'
if [[ "$SMOKE_ONLY" == "true" ]]; then
  printf 'PRODUCTION SMOKE TESTS COMPLETE\n'
  printf '  URL:    %s\n' "$EXPECTED_PAGES_URL"
else
  printf 'PRODUCTION DEPLOYMENT COMPLETE\n'
  printf '  URL:    %s\n' "$EXPECTED_PAGES_URL"
  printf '  Commit: %s\n' "$LOCAL_HEAD"
  printf '  Worker: %s\n' "$EXPECTED_WORKER_NAME"
  printf '  D1:     %s (%s)\n' "$EXPECTED_D1_NAME" "$EXPECTED_D1_UUID"
fi
printf '====================================================================\n'
