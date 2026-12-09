#!/usr/bin/env bash
# ============================================================================
# check-pages-config.sh — fail when the Pages setup drifts from the repo
#
# Checks:
#   1. _config.yml url/baseurl/github.repository_nwo match the origin remote
#   2. .github/workflows/pages.yml builds with Jekyll and deploys with Pages
#   3. The workflow has the permissions Pages needs and runs on main
#
# Usage: bash scripts/check-pages-config.sh
# Exit: 0 all good, 1 drift, 2 missing file / no origin
# ============================================================================
set -u
cd "$(dirname "$0")/.."

fail=0
bad() { echo "[pages] FAIL: $1"; fail=$((fail + 1)); }

[[ -f _config.yml ]] || { echo "[pages] ERROR: missing _config.yml" >&2; exit 2; }
[[ -f .github/workflows/pages.yml ]] || { echo "[pages] ERROR: missing pages workflow" >&2; exit 2; }

REMOTE=$(git remote get-url origin 2>/dev/null) || { echo "[pages] ERROR: no origin remote" >&2; exit 2; }
SLUG=$(printf '%s\n' "$REMOTE" | sed -E 's#.*github\.com[:/]##; s#\.git$##')
OWNER=${SLUG%%/*}
REPO=${SLUG#*/}
if [[ -z "$OWNER" || -z "$REPO" || "$OWNER" == "$SLUG" ]]; then
  echo "[pages] ERROR: cannot parse owner/repo from origin: $REMOTE" >&2
  exit 2
fi

echo "[pages] repo: $OWNER/$REPO"

check() { # file | literal text that must appear
  grep -qF -- "$2" "$1" || bad "$1 does not contain: $2"
}

# 1. Site config must match the repo it is served from.
check _config.yml "url: https://$OWNER.github.io"
check _config.yml "baseurl: /$REPO"
check _config.yml "repository_nwo: $OWNER/$REPO"
check _config.yml "owner_name: $OWNER"

# 2. Workflow must build with Jekyll and deploy with Pages.
check .github/workflows/pages.yml "actions/configure-pages@"
check .github/workflows/pages.yml "actions/jekyll-build-pages@"
check .github/workflows/pages.yml "actions/upload-pages-artifact@"
check .github/workflows/pages.yml "actions/deploy-pages@"

# 3. Permissions and triggers.
check .github/workflows/pages.yml "pages: write"
check .github/workflows/pages.yml "id-token: write"
check .github/workflows/pages.yml "branches: [main]"
check .github/workflows/pages.yml "name: github-pages"

# 4. README must point at the live site, not an old host.
check README.md "https://$OWNER.github.io/$REPO/"
if grep -qF "imarkytanky.github.io" README.md; then
  bad "README.md still links the old host imarkytanky.github.io"
fi

if (( fail > 0 )); then
  echo "[pages] $fail stale claim(s). Update _config.yml or the Pages workflow."
  exit 1
fi

echo "[pages] PASS: site config and Pages workflow match $OWNER/$REPO."
