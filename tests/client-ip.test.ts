import assert from "node:assert/strict";
import test from "node:test";
import { getTrustedClientIp } from "../lib/security/client-ip";

test("client IP is unknown unless a trusted proxy header is explicitly configured", () => {
  const request = new Request("https://example.test", {
    headers: { "x-real-ip": "203.0.113.10", "x-forwarded-for": "198.51.100.20" },
  });
  assert.equal(getTrustedClientIp(request, undefined), "unknown");
  assert.equal(getTrustedClientIp(request, "x-forwarded-for"), "unknown");
});

test("client IP accepts a valid X-Real-IP only under explicit proxy configuration", () => {
  const request = new Request("https://example.test", {
    headers: { "x-real-ip": "203.0.113.10" },
  });
  assert.equal(getTrustedClientIp(request, "x-real-ip"), "203.0.113.10");
});

test("client IP supports IPv6 and rejects malformed or list-valued headers", () => {
  const valid = new Request("https://example.test", {
    headers: { "x-real-ip": "2001:db8::1" },
  });
  const malformed = new Request("https://example.test", {
    headers: { "x-real-ip": "not-an-ip" },
  });
  const list = new Request("https://example.test", {
    headers: { "x-real-ip": "203.0.113.10, 198.51.100.20" },
  });
  assert.equal(getTrustedClientIp(valid, "x-real-ip"), "2001:db8::1");
  assert.equal(getTrustedClientIp(malformed, "x-real-ip"), "unknown");
  assert.equal(getTrustedClientIp(list, "x-real-ip"), "unknown");
});
