#!/usr/bin/env bash
# ============================================================================
# test-proxy.sh — smoke test for the Cloudflare Workers forward proxy
#
# Boots `wrangler dev` locally and checks:
#   T1  / (health) returns 200 JSON with proxy: "cf-worker-proxy"
#   T2  unknown route returns 404 JSON
#   T3  /proxy/<target> with a bad scheme returns 400
#
# Usage:
#   bash test-proxy.sh
#   CF_PROXY_TEST_PORT=8787 bash test-proxy.sh
#
# Exit code = number of failed assertions.
# ============================================================================
set -u
cd "$(dirname "$0")"

PORT="${CF_PROXY_TEST_PORT:-8787}"
BASE="http://127.0.0.1:${PORT}"
LOG="${TMPDIR:-/tmp}/cf-worker-proxy-test.log"
OUT="${TMPDIR:-/tmp}/cf-worker-proxy-test"
mkdir -p "$OUT"
PASS=0; FAIL=0

ok()  { PASS=$((PASS+1)); echo "[PASS] $1"; }
bad() { FAIL=$((FAIL+1)); echo "[FAIL] $1"; }

W_PID=""
cleanup() {
  # setsid makes wrangler its own process-group leader, so kill the whole
  # group — wrangler spawns a separate workerd process that survives a plain kill.
  [[ -n "$W_PID" ]] && kill -- -"$W_PID" 2>/dev/null
  [[ -n "$W_PID" ]] && pkill -P "$W_PID" 2>/dev/null
}
trap cleanup EXIT

echo "[info] starting wrangler dev on :$PORT (log: $LOG)"
setsid npx wrangler dev --port "$PORT" --ip 127.0.0.1 >"$LOG" 2>&1 &
W_PID=$!

UP=0
for _ in $(seq 1 60); do
  curl -sf --max-time 2 "$BASE/" >/dev/null 2>&1 && { UP=1; break; }
  sleep 1
done

if (( ! UP )); then
  bad "wrangler dev did not answer on $BASE (see $LOG)"
  tail -5 "$LOG" 2>/dev/null
  echo ""
  echo "=== CF Worker smoke: $PASS PASS / $FAIL FAIL ==="
  exit "$FAIL"
fi

# T1 — health route
H=$(curl -s -o "$OUT/health.json" -w '%{http_code}' --max-time 10 "$BASE/")
if [[ "$H" == "200" ]] && python3 -c "
import json
d = json.load(open('$OUT/health.json'))
assert d.get('ok') is True, 'ok is not true'
assert d.get('proxy') == 'cf-worker-proxy', 'wrong proxy name'
" 2>/dev/null; then
  ok "T1 health route: 200, proxy=cf-worker-proxy"
else
  bad "T1 health route: HTTP $H or bad JSON"
fi

# T2 — unknown route
N=$(curl -s -o "$OUT/notfound.json" -w '%{http_code}' --max-time 10 "$BASE/no-such-route")
if [[ "$N" == "404" ]] && python3 -c "
import json
d = json.load(open('$OUT/notfound.json'))
assert d.get('error') == 'Not found', 'wrong error body'
" 2>/dev/null; then
  ok "T2 unknown route: 404 JSON"
else
  bad "T2 unknown route: expected 404 JSON, got HTTP $N"
fi

# T3 — bad target scheme
B=$(curl -s -o "$OUT/badscheme.json" -w '%{http_code}' --max-time 10 "$BASE/proxy/file:///etc/passwd")
if [[ "$B" == "400" ]]; then
  ok "T3 non-http target rejected: 400"
else
  bad "T3 non-http target: expected 400, got HTTP $B"
fi

echo ""
echo "=== CF Worker smoke: $PASS PASS / $FAIL FAIL ==="
exit "$FAIL"
