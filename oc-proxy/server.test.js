"use strict";

// server.test.js — request body limit tests for the oc-proxy adapter.
//
// No upstream clone and no npm deps: the test writes a tiny stub upstream
// (api/v1/chat/completions.js, api/health.js, api/v1/models.js, lib/opencode.js)
// into a temp dir, boots server.js against it and sends real HTTP requests.
//
//   node --test oc-proxy/server.test.js

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const SERVER = path.join(__dirname, "server.js");
const CAP_MB = 1;
const CAP = CAP_MB * 1024 * 1024;

function writeStubUpstream() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "oc-proxy-test-"));
  const dirs = ["api/v1/chat", "lib"];
  for (const d of dirs) fs.mkdirSync(path.join(root, d), { recursive: true });

  fs.writeFileSync(
    path.join(root, "lib/opencode.js"),
    "exports.cors = (res) => res.setHeader('Access-Control-Allow-Origin', '*');\n"
  );

  // Echo the received body length so the test can prove bytes were intact.
  fs.writeFileSync(
    path.join(root, "api/v1/chat/completions.js"),
    `module.exports = async (req, res) => {
  const chunks = [];
  try {
    for await (const chunk of req) chunks.push(chunk);
  } catch (e) {
    return res.status(400).json({ error: { message: e.message } });
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return res.status(400).json({ error: { message: "bad json" } });
  }
  return res.status(200).json({ received: raw.length, model: parsed.model || null });
};
`
  );

  fs.writeFileSync(
    path.join(root, "api/health.js"),
    "module.exports = (req, res) => res.status(200).json({ ok: true });\n"
  );

  fs.writeFileSync(
    path.join(root, "api/v1/models.js"),
    "module.exports = (req, res) => res.status(200).json({ data: [] });\n"
  );

  return root;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startServer(upstreamRoot) {
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      OC_PROXY_UPSTREAM_DIR: upstreamRoot,
      MAX_BODY_MB: String(CAP_MB),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const logs = [];
  child.stdout.on("data", (b) => logs.push(b.toString()));
  child.stderr.on("data", (b) => logs.push(b.toString()));

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server exited early:\n${logs.join("")}`);
    }
    if (logs.join("").includes("listening on")) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  return {
    port,
    stop: () =>
      new Promise((resolve) => {
        child.once("exit", resolve);
        child.kill("SIGTERM");
      }),
  };
}

function post(port, body, { declaredLength = true } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { "Content-Type": "application/json" };
    if (declaredLength) headers["Content-Length"] = String(body.length);
    const req = http.request(
      { host: "127.0.0.1", port, path: "/v1/chat/completions", method: "POST", headers },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on("error", reject);
    req.end(body);
  });
}

const big = () => Buffer.alloc(CAP * 2, "a");

test("declared oversized body returns 413 and never reaches the handler", async () => {
  const upstream = writeStubUpstream();
  const srv = await startServer(upstream);
  try {
    const res = await post(srv.port, big(), { declaredLength: true });
    assert.strictEqual(res.status, 413);
    assert.match(res.json.error.message, /MiB limit/);
    assert.match(res.json.error.type, /request_too_large/);
  } finally {
    await srv.stop();
    fs.rmSync(upstream, { recursive: true, force: true });
  }
});

test("chunked body over the limit returns 413 even without Content-Length", async () => {
  const upstream = writeStubUpstream();
  const srv = await startServer(upstream);
  try {
    const res = await post(srv.port, big(), { declaredLength: false });
    assert.strictEqual(res.status, 413);
  } finally {
    await srv.stop();
    fs.rmSync(upstream, { recursive: true, force: true });
  }
});

test("body under the limit reaches the handler intact", async () => {
  const upstream = writeStubUpstream();
  const srv = await startServer(upstream);
  try {
    const payload = JSON.stringify({ model: "test/model", messages: [{ role: "user", content: "hi" }] });
    const res = await post(srv.port, Buffer.from(payload));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.received, payload.length);
    assert.strictEqual(res.json.model, "test/model");
  } finally {
    await srv.stop();
    fs.rmSync(upstream, { recursive: true, force: true });
  }
});
