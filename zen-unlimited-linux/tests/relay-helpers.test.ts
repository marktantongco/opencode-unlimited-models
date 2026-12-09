// Unit tests for the pure relay helpers (sticky pin + cooldown + log shapes).
// Run with: node --test tests/

import test from "node:test";
import assert from "node:assert/strict";

import {
  LIMIT_RE,
  PINNED_SUFFIX,
  UPSTREAMS,
  createPinnedPicker,
  formatAttrLine,
  formatRotateLine,
  isPinnedHost,
} from "../src/relay/helpers.ts";

test("UPSTREAMS: six loopback ports, 1081-1086", () => {
  assert.equal(UPSTREAMS.length, 6);
  assert.deepEqual(UPSTREAMS.map((u) => u.port), [1081, 1082, 1083, 1084, 1085, 1086]);
  assert.ok(UPSTREAMS.every((u) => u.host === "127.0.0.1"));
});

test("isPinnedHost: apex and subdomains of opencode.ai only", () => {
  assert.equal(PINNED_SUFFIX, "opencode.ai");
  assert.equal(isPinnedHost("opencode.ai"), true);
  assert.equal(isPinnedHost("api.opencode.ai"), true);
  assert.equal(isPinnedHost("notopencode.ai"), false);
  assert.equal(isPinnedHost("opencode.ai.evil.com"), false);
});

test("LIMIT_RE: matches the known quota signals", () => {
  for (const s of [
    "429 Too Many Requests",
    "FreeUsageLimitError",
    "rate limited",
    "rate_limit",
    "quota exceeded",
    "usage limit reached",
  ]) {
    assert.equal(LIMIT_RE.test(s), true, s);
  }
  assert.equal(LIMIT_RE.test("200 OK"), false);
  assert.equal(LIMIT_RE.test("invalid api key"), false);
});

test("createPinnedPicker: starts at 1082 (DE)", () => {
  const picker = createPinnedPicker(UPSTREAMS, () => 1_000);
  assert.equal(picker.pick().port, 1082);
});

test("createPinnedPicker: cooled pin moves to the next warm upstream", () => {
  let now = 1_000;
  const picker = createPinnedPicker(UPSTREAMS, () => now);
  picker.cool(1082, 60_000);
  assert.equal(picker.pick().port, 1083);
  assert.equal(picker.pick().port, 1083); // sticky on the new pin

  now += 60_001;
  assert.equal(picker.pick().port, 1083); // cooldown expired; pin stays
});

test("createPinnedPicker: all cooled returns the pinned upstream", () => {
  const picker = createPinnedPicker(UPSTREAMS, () => 1_000);
  for (const u of UPSTREAMS) picker.cool(u.port, 60_000);
  assert.equal(picker.pick().port, 1082);
});

test("formatRotateLine: reason is capped at 80 chars", () => {
  const line = formatRotateLine(1082, 1083, "x".repeat(200), "2026-01-01T00:00:00.000Z");
  assert.equal(line, `2026-01-01T00:00:00.000Z ROTATE from=1082 to=1083 reason=${"x".repeat(80)}`);
});

test("formatAttrLine: pinned flag appears only when pinned", () => {
  assert.equal(
    formatAttrLine(1082, "opencode.ai", 443, true, "T"),
    "T up=1082 target=opencode.ai:443 pinned=1",
  );
  assert.equal(
    formatAttrLine(1082, "example.com", 80, false, "T"),
    "T up=1082 target=example.com:80",
  );
});
