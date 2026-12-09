#!/usr/bin/env bash
# ============================================================================
# check-doc-counts.sh — fail when counts claimed in docs drift from the code
#
# Counts are derived from the source files (no bun/go needed):
#   plugin    tests in plugins/reconcile/index.test.ts
#   contract  C1..Cn check ids in verify-a-contract/verify-a-contract.sh
#   layer-w   W1..Wn check ids in verify-browser-search.sh
#   oc-proxy  P0..Pn check ids in verify-oc-proxy.sh
#
# Usage: bash scripts/check-doc-counts.sh
# Exit: 0 all claims match, 1 drift found, 2 missing file
# ============================================================================
set -u
cd "$(dirname "$0")/.."

fail=0

need() {
  [[ -f "$1" ]] || { echo "[doc-counts] ERROR: missing $1" >&2; exit 2; }
}

count_ids() { # file prefix
  grep -oE "\b$2[0-9]+\b" "$1" | sort -u | wc -l | tr -d ' '
}

need plugins/reconcile/index.test.ts
need verify-a-contract/verify-a-contract.sh
need verify-browser-search.sh
need verify-oc-proxy.sh

PLUGIN=$(grep -cE '^[[:space:]]*test\(' plugins/reconcile/index.test.ts)
CONTRACT=$(count_ids verify-a-contract/verify-a-contract.sh C)
LAYER_W=$(count_ids verify-browser-search.sh W)
OC_PROXY=$(count_ids verify-oc-proxy.sh P)

echo "[doc-counts] derived: plugin=$PLUGIN contract=$CONTRACT layer-w=$LAYER_W oc-proxy=$OC_PROXY"

check() { # file | literal text that must appear
  if ! grep -qF -- "$2" "$1"; then
    echo "[doc-counts] FAIL: $1 does not contain: $2"
    fail=$((fail + 1))
  fi
}

# Plugin test count
check CONTRIBUTING.md "$PLUGIN/$PLUGIN reconcile tests"
check test-e2e.sh "reconcile plugin: $PLUGIN/$PLUGIN unit tests PASS"
check .github/workflows/test.yml "expected $PLUGIN passing tests"
check .github/workflows/test.yml "Reconcile plugin unit tests ($PLUGIN/$PLUGIN)"

# Contract count
check README.md "$CONTRACT/$CONTRACT model contract"
check test-e2e.sh "($CONTRACT/$CONTRACT assertions)"

# Layer W and oc-proxy counts
check README.md "$LAYER_W/$LAYER_W Layer W contract"
check README.md "$OC_PROXY/$OC_PROXY oc-proxy contract"
check .github/workflows/test.yml "Layer P contract test ($OC_PROXY assertions"
check README.md "Layer P ($OC_PROXY assertions)"
check QUICKSTART.md "Layer P contract ($OC_PROXY assertions, live upstream)"
check docs/index.md "Layer P ($OC_PROXY assertions)"
check oc-proxy/README-STACK.md "Layer P contract test ($OC_PROXY assertions)"

if (( fail > 0 )); then
  echo "[doc-counts] $fail stale claim(s). Update the docs or the code."
  exit 1
fi

echo "[doc-counts] PASS: all claimed counts match the source."
