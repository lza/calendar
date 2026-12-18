import assert from "node:assert/strict";
import test from "node:test";
import { readLimitedJson } from "../lib/security/read-limited-json";

test("readLimitedJson parses a bounded JSON request", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "ok" }),
  });
  assert.deepEqual(await readLimitedJson(request, 128), { ok: true, value: { message: "ok" } });
});

test("readLimitedJson rejects declared and streamed oversized bodies", async () => {
  const declared = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-length": "1000" },
    body: "{}",
  });
  assert.deepEqual(await readLimitedJson(declared, 16), { ok: false, reason: "too_large" });

  const streamed = new Request("https://example.test/api", {
    method: "POST",
    body: JSON.stringify({ message: "this body is too large" }),
  });
  assert.deepEqual(await readLimitedJson(streamed, 8), { ok: false, reason: "too_large" });
});

test("readLimitedJson rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = new Request("https://example.test/api", { method: "POST", body: "{" });
  assert.deepEqual(await readLimitedJson(malformed, 32), { ok: false, reason: "invalid_json" });
  const invalidUtf8 = new Request("https://example.test/api", {
    method: "POST", body: new Uint8Array([0xff, 0xfe]),
  });
  assert.deepEqual(await readLimitedJson(invalidUtf8, 32), { ok: false, reason: "invalid_json" });
});

test("readLimitedJson rejects an invalid configured limit", async () => {
  const request = new Request("https://example.test/api", { method: "POST", body: "{}" });
  await assert.rejects(() => readLimitedJson(request, 0), /Invalid JSON body size limit/);
});
