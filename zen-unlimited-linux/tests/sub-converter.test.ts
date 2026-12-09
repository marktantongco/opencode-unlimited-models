// Unit tests for the pure sub-converter helpers (no network, no deps).
// Run with: node --test tests/   (or: npm test)

import test from "node:test";
import assert from "node:assert/strict";

import {
  detectFormat,
  decodeBase64Text,
  splitLines,
  type SubFormat,
} from "../src/sub-converter/detect.ts";
import {
  assignTags,
  assertProto,
  dedupNodes,
  filterNodes,
  normalizeNode,
  realityFrom,
  transportFrom,
} from "../src/sub-converter/normalize.ts";
import type { NormalizedNode } from "../src/sub-converter/types.ts";

function node(over: Partial<NormalizedNode> = {}): NormalizedNode {
  return {
    proto: "vless",
    server: "example.com",
    server_port: 443,
    ...over,
  };
}

test("detectFormat: JSON object and array", () => {
  assert.equal(detectFormat('{"proxies":[]}'), "json");
  assert.equal(detectFormat("  [1,2]  "), "json");
});

test("detectFormat: clash YAML wins when a proxies key is present", () => {
  assert.equal(detectFormat("mixed-port: 7890\nproxies:\n  - name: a"), "clash-yaml");
});

test("detectFormat: base64 blob of a URI list", () => {
  const raw = "vless://uuid@host:443?type=ws#tag\nss://YWVzOnB3@h:8388#b";
  const blob = Buffer.from(raw, "utf-8").toString("base64");
  assert.equal(detectFormat(blob), "base64-uri");
  assert.equal(decodeBase64Text(blob), raw);
});

test("detectFormat: plain URI list and invalid JSON fallback", () => {
  assert.equal(detectFormat("vless://uuid@host:443"), "uri-list");
  assert.equal(detectFormat("{not json"), "uri-list");
  assert.equal(detectFormat(""), "uri-list");
});

test("detectFormat: url-safe base64 is accepted", () => {
  const raw = "trojan://pass@host:443#a?x=1~2";
  const blob = Buffer.from(raw, "utf-8").toString("base64url");
  const got: SubFormat = detectFormat(blob);
  assert.equal(got, "base64-uri");
  assert.equal(decodeBase64Text(blob), raw);
});

test("splitLines: drops blanks, // comments and # comments", () => {
  const out = splitLines("a\n\n // comment\n# c\n  b  \r\n");
  assert.deepEqual(out, ["a", "b"]);
});

test("realityFrom: needs both key and id", () => {
  assert.deepEqual(realityFrom("pbk", "sid"), { public_key: "pbk", short_id: "sid" });
  assert.equal(realityFrom("pbk", ""), undefined);
  assert.equal(realityFrom(undefined, "sid"), undefined);
});

test("transportFrom: empty/tcp/none map to undefined", () => {
  assert.equal(transportFrom(undefined), undefined);
  assert.equal(transportFrom("tcp"), undefined);
  assert.equal(transportFrom(" NONE "), undefined);
  assert.deepEqual(transportFrom("ws", "/ray", ""), { type: "ws", path: "/ray" });
  assert.deepEqual(transportFrom("GRPC", null, "gun"), { type: "grpc", mode: "gun" });
});

test("normalizeNode: strips IPv6 brackets and trims the host", () => {
  const n = normalizeNode(node({ server: "  [2001:db8::1]  " }));
  assert.equal(n.server, "2001:db8::1");
});

test("normalizeNode: rejects empty host and out-of-range ports", () => {
  assert.throws(() => normalizeNode(node({ server: "  " })), /empty host/);
  assert.throws(() => normalizeNode(node({ server_port: 0 })), /invalid node port/);
  assert.throws(() => normalizeNode(node({ server_port: 70000 })), /invalid node port/);
  assert.throws(() => normalizeNode(node({ server_port: 1.5 })), /invalid node port/);
});

test("normalizeNode: hysteria2 always enables TLS and defaults alpn to h3", () => {
  const n = normalizeNode(node({ proto: "hysteria2", server: "h.example" }));
  assert.equal(n.tls?.enabled, true);
  assert.deepEqual(n.tls?.alpn, ["h3"]);
});

test("normalizeNode: hysteria2 keeps an explicit alpn", () => {
  const n = normalizeNode(
    node({ proto: "hysteria2", tls: { enabled: false, alpn: ["h2"] } }),
  );
  assert.equal(n.tls?.enabled, true);
  assert.deepEqual(n.tls?.alpn, ["h2"]);
});

test("filterNodes: include list keeps only those protos", () => {
  const list = [node({ proto: "vless" }), node({ proto: "trojan" })];
  const out = filterNodes(list, { includeProtos: ["trojan"] });
  assert.deepEqual(out.map((n) => n.proto), ["trojan"]);
});

test("filterNodes: exclude keywords match rawTag or server, case-insensitive", () => {
  const list = [
    node({ rawTag: "Free-Trial" }),
    node({ server: "ad.example.com" }),
    node({ rawTag: "paid" }),
  ];
  const out = filterNodes(list, { excludeKeywords: ["trial", "AD.EXAMPLE"] });
  assert.deepEqual(out.map((n) => n.rawTag ?? n.server), ["paid"]);
});

test("dedupNodes: key includes proto, so transport twins both survive", () => {
  const list = [
    node({ proto: "vless", server: "H.example" }),
    node({ proto: "vless", server: "h.example" }),
    node({ proto: "hysteria2", server: "h.example" }),
  ];
  const out = dedupNodes(list);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((n) => n.proto), ["vless", "hysteria2"]);
});

test("assignTags: stable base tag and numeric suffixes on collisions", () => {
  const tags = assignTags([
    node({ proto: "vless", server: "h", server_port: 443 }),
    node({ proto: "vless", server: "h", server_port: 443 }),
    node({ proto: "vless", server: "h", server_port: 443 }),
  ]);
  assert.deepEqual(tags, ["vless-h-443", "vless-h-443-2", "vless-h-443-3"]);
});

test("assertProto: accepts known protos and rejects others", () => {
  for (const p of ["vless", "vmess", "trojan", "ss", "hysteria2"]) {
    assert.doesNotThrow(() => assertProto(p));
  }
  assert.throws(() => assertProto("wireguard"), /unknown proto/);
});
