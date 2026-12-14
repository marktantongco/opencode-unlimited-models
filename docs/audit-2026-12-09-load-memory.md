# Audit: load time and memory (2026-12-09)

Scope: startup and request path of the stack in this repo. Measured on the
Freebuff Linux VM (Node 24, Go 1.22.12). Bun is not installed here, so Bun
paths are read, not run.

## What I measured

| Item | Command | Result |
| --- | --- | --- |
| Quick E2E, Layer D skipped | `bash test-e2e.sh --quick` | 1.25 s, 7 PASS / 0 FAIL / 8 SKIP |
| Quick E2E, Layer D active | same, with the Go binary built | 1.84 s, 8 PASS / 0 FAIL / 7 SKIP |
| Secret scan | `bash scripts/audit-secrets.sh` | 0.29 s |
| Doc count guard | `bash scripts/check-doc-counts.sh` | 0.16 s |
| Pages guard | `bash scripts/check-pages-config.sh` | 0.10 s |
| Python spawn | 10 × `python3 -c print(1)` | 0.16 s (16 ms each) |
| Go unit tests | `go test ./...` | 0.03 s |
| Go binary size | `go build` | 11.1 MB |
| Router idle memory | `ps -o rss` after boot | 27 MB RSS |

## Findings

### P1 — Unbounded request body (fixed)

`router.ServeHTTP` read the whole body with `io.ReadAll`. One client could send
a huge body and use all the RAM. Now the body goes through
`http.MaxBytesReader`. The limit is `-max-body-mb` (default 64 MiB) and a
larger body gets 413. A 64 MiB default keeps large image requests working.

### P1 — No server timeouts (fixed)

`http.ListenAndServe` used the default server: no read header timeout, no idle
timeout. Slow clients could hold sockets. The proxy now uses an `http.Server`
with `ReadHeaderTimeout` 15 s, `IdleTimeout` 120 s and `MaxHeaderBytes` 1 MiB.

### P1 — Fixed sleeps in the E2E script (fixed)

The script waited `sleep 3` for Layer D and `sleep 1` + `sleep 2` for Layer G.
Those waits always cost the full time, and they still fail on a slow host. Both
now poll the health route with a short timeout: fast when the service is ready,
the same worst case as before.

### P2 — CI had no Bun download cache (fixed)

All 8 jobs install their toolchains on each run. Bun had no cache step, so
`bun install` downloaded every time. The `syntax-and-selftest` job now restores
`~/.bun/install/cache` with `actions/cache`, keyed on the three `bun.lock`
files. Only downloads are cached, not `node_modules`, so a lockfile change still
runs a full install. I cannot measure the saving from here.

### P2 — Go DNS cache ignored the upstream host (fixed)

`upstreamIPv4` kept one cached address, not one per host. The router serves a
single upstream host today, so it was correct, but a second upstream would have
reused the first host's address. The cache is now a map with one entry per host,
covered by `TestIPv4CacheIsPerHost`.

### P3 — Docs disagreed on the model count (fixed)

The `package.json` description said "53+ models", the `_config.yml` description
and the README said "52+". I measured the live catalog on 2026-12-09:
`GET https://opencode.ai/inference/v1/models` returned 116 unique models, all of
type `chat`, 11 with the `-free` suffix. The docs and `package.json` now say 116.

### P3 — `oc-proxy` had no request body cap (fixed)

`oc-proxy/server.js` passed the request stream to the upstream handler without a
size limit. It now caps the body with `MAX_BODY_MB` (default 64) and returns 413.
See `oc-proxy/server.test.js`.

## What I changed

- `opencode-proxy/main.go`: body cap, 413 on an oversized body, server timeouts,
  per-host IPv4 cache.
- `opencode-proxy/main_test.go`: tests for the 413 path and the per-host cache.
- `oc-proxy/server.js` and `oc-proxy/server.test.js`: body cap and its tests.
- `test-e2e.sh`: readiness polls for Layer D and Layer G in place of fixed sleeps.
- `.github/workflows/test.yml`: Bun download cache, oc-proxy body-limit test.

## Checks

- `go vet ./...`, `go test ./...` and `go build` pass.
- `node --test oc-proxy/server.test.js`: 3 pass, 0 fail.
- Runtime: a 1 MiB cap returned 413 for a 2 MiB body, and the backend was not
  called. Idle RSS is 27 MB.
- `bash -n test-e2e.sh` and `bash test-e2e.sh --quick` pass (7 PASS, 0 FAIL).

Not checked: Bun paths, the full E2E with the Go binary and the daily CI jobs.
