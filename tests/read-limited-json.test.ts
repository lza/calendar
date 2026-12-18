import assert from "node:assert/strict";
import test from "node:test";
import { isCanonicalBase64, readLimitedJson } from "../lib/security/read-limited-json";

test("readLimitedJson parses a bounded JSON request", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "ok" }),
  });
  const result = await readLimitedJson(request, 128);
  assert.deepEqual(result, { ok: true, value: { message: "ok" } });
});

test("readLimitedJson rejects declared and streamed oversized bodies", async () => {
  const declared = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-length": "1000" },
    body: "{}",
  });
  assert.equal(declared.headers.get("content-length"), "1000");
  assert.deepEqual(await readLimitedJson(declared, 16), { ok: false, reason: "too_large" });

  const streamed = new Request("https://example.test/api", {
    method: "POST",
    body: JSON.stringify({ message: "this body is too large" }),
  });
  assert.deepEqual(await readLimitedJson(streamed, 8), { ok: false, reason: "too_large" });
});

test("readLimitedJson rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = new Request("https://example.test/api", {
    method: "POST",
    body: "{",
  });
  assert.deepEqual(await readLimitedJson(malformed, 32), { ok: false, reason: "invalid_json" });

  const invalidUtf8 = new Request("https://example.test/api", {
    method: "POST",
    body: new Uint8Array([0xff, 0xfe]),
  });
  assert.deepEqual(await readLimitedJson(invalidUtf8, 32), { ok: false, reason: "invalid_json" });
});

test("readLimitedJson rejects invalid limits and failed request streams", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    body: "{}",
  });
  await assert.rejects(() => readLimitedJson(request, 0), RangeError);
  await assert.rejects(() => readLimitedJson(request, Number.NaN), RangeError);
  await assert.rejects(() => readLimitedJson(request, Number.MAX_SAFE_INTEGER + 1), RangeError);

  const failedStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("{"));
      controller.error(new Error("upstream stream failed"));
    },
  });
  const failedRequest = {
    headers: new Headers(),
    body: failedStream,
  } as unknown as Request;
  assert.deepEqual(
    await readLimitedJson(failedRequest, 32),
    { ok: false, reason: "invalid_json" },
  );
});

test("isCanonicalBase64 accepts standard and URL-safe canonical encodings only", () => {
  assert.equal(isCanonicalBase64("AQIDBA=="), true);
  assert.equal(isCanonicalBase64("AQIDBA"), true);
  assert.equal(isCanonicalBase64("____"), true);
  assert.equal(isCanonicalBase64("%%%"), false);
  assert.equal(isCanonicalBase64("AQ=ID"), false);
  assert.equal(isCanonicalBase64("AQIDBA="), false);
});
