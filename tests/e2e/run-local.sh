#!/usr/bin/env bash
# Linux/macOS isolated browser verification. No live Supabase credentials or writes.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
TMP="$(mktemp -d)"
P1='' P2=''
cleanup() {
  if [[ -n "$P1" ]]; then kill "$P1" 2>/dev/null || true; fi
  if [[ -n "$P2" ]]; then kill "$P2" 2>/dev/null || true; fi
  rm -rf "$TMP"
}
trap cleanup EXIT
if [[ ! -d apps/web/node_modules ]]; then npm --prefix apps/web ci; fi
if [[ ! -d tests/e2e/node_modules ]]; then npm --prefix tests/e2e ci; fi
# Preferred path: normal Playwright installation. Optional package-provided
# Linux x64 headless binary for environments offering it through npm.
if [[ "${CHRONOPLAN_PACKAGED_CHROMIUM:-0}" == 1 ]]; then
  if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
    echo "The pinned package-provided Chromium option is tested only on Linux x64." >&2
    exit 2
  fi
  mkdir -p "$TMP/runtime"
  printf '{"private":true}\n' > "$TMP/runtime/package.json"
  npm --prefix "$TMP/runtime" install --save-exact @sparticuz/chromium@152.0.0 --no-audit --no-fund
  CHROMIUM_PATH="$(cd "$TMP/runtime" && node --input-type=module -e 'import chromium from "@sparticuz/chromium";console.log(await chromium.executablePath());')"
  export CHROMIUM_PATH
elif [[ -z "${CHROMIUM_PATH:-}" ]]; then
  (cd tests/e2e && npx playwright install chromium)
fi
# Explicitly disable real configuration, including any preexisting .env.local
# values. Build the browser fixture into a temporary folder, not app dist.
VITE_SUPABASE_URL='' VITE_SUPABASE_ANON_KEY='' npm --prefix apps/web run build -- --outDir "$TMP/dist" --emptyOutDir
(cd apps/web && exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort --outDir "$TMP/dist") > "$TMP/preview.log" 2>&1 &
P1=$!
# The synthetic HTTPS origin is a reserved .invalid host and is intercepted by
# Playwright's mock transport. It never accepts actual Supabase credentials.
(cd apps/web && VITE_SUPABASE_URL=https://chronoplan-fixture.invalid VITE_SUPABASE_ANON_KEY=fictional-public-test-key exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4174 --strictPort) > "$TMP/mock.log" 2>&1 &
P2=$!
for port in 4173 4174; do
  for i in $(seq 1 45); do
    if curl --noproxy '*' -fsS "http://127.0.0.1:$port/" >/dev/null 2>&1; then break; fi
    sleep 1
  done
  if ! curl --noproxy '*' -fsS "http://127.0.0.1:$port/" >/dev/null; then
    cat "$TMP/preview.log" "$TMP/mock.log" >&2; exit 1
  fi
done
CHRONOPLAN_TEST_URL=http://127.0.0.1:4173 npm --prefix tests/e2e test
CHRONOPLAN_MOCK_UI_URL=http://127.0.0.1:4174 npm --prefix tests/e2e run test:mocked
