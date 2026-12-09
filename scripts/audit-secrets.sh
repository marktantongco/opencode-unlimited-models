#!/usr/bin/env bash
# ============================================================================
# audit-secrets.sh — scan tracked files for leaked credentials
#
# Usage:
#   bash scripts/audit-secrets.sh
#
# Exit codes:
#   0  no secrets found
#   1  at least one likely secret found
#   2  not a git repository
#
# The scan covers tracked files only. Placeholder lines (REPLACE, example,
# YOUR_, ...) are ignored so that .env examples keep working.
# ============================================================================
set -u
cd "$(dirname "$0")/.."

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "[secrets] ERROR: not a git repository" >&2
  exit 2
fi

# A line that matches this is a placeholder, not a real key.
ALLOW='REPLACE|replace|YOUR_|your_|example|EXAMPLE|placeholder|PLACEHOLDER|xxxx|XXXX|REDACTED|redacted|dummy|DUMMY|CHANGEME|CHANGE_ME|sk-\.\.\.|oc_sk_\.\.\.|<[A-Za-z_]+>'

# High-signal credential shapes (name|regex).
PATTERNS=(
  "OpenCode key|oc_sk_[A-Za-z0-9_-]{20,}"
  "OpenAI/Anthropic key|\\bsk-[A-Za-z0-9_-]{32,}"
  "AWS access key|\\b(AKIA|ASIA)[0-9A-Z]{16}\\b"
  "GitHub token|\\b(ghp_[A-Za-z0-9]{36}|gho_[A-Za-z0-9]{36}|ghs_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})"
  "Google API key|\\bAIza[0-9A-Za-z_-]{35}\\b"
  "Slack token|\\bxox[baprs]-[A-Za-z0-9-]{10,}"
  "Hugging Face token|\\bhf_[A-Za-z0-9]{30,}"
  "Stripe live key|\\bsk_live_[0-9A-Za-z]{20,}"
  "Private key block|-----BEGIN [A-Z ]*PRIVATE KEY-----"
)

# Skip generated files where long random strings are normal.
EXCLUDES=(
  ':!*.example'
  ':!*.lock'
  ':!package-lock.json'
  ':!*.min.js'
  ':!*.min.css'
  ':!*.map'
)

FINDINGS=0
CHECKED=0

for entry in "${PATTERNS[@]}"; do
  name="${entry%%|*}"
  re="${entry#*|}"
  CHECKED=$((CHECKED + 1))

  hits=$(git grep -nI -E -e "$re" -- . "${EXCLUDES[@]}" 2>/dev/null || true)
  [[ -z "$hits" ]] && continue

  while IFS= read -r line; do
    [[ -z "$line" ]] && continue
    text="${line#*:*:}" # drop "path:lineno:"
    if printf '%s\n' "$text" | grep -qE "$ALLOW"; then
      continue
    fi
    echo "[secrets] FAIL: $name -> $line"
    FINDINGS=$((FINDINGS + 1))
  done <<< "$hits"
done

echo ""
if (( FINDINGS > 0 )); then
  echo "[secrets] $FINDINGS likely secret(s) found in tracked files."
  echo "[secrets] Remove the value, rotate the key, and purge it from history."
  exit 1
fi

echo "[secrets] PASS: $CHECKED pattern groups, 0 findings in tracked files."
exit 0
