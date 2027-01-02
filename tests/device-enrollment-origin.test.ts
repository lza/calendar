import assert from "node:assert/strict";
import { test } from "node:test";
import { getValidatedDeviceEnrollmentOrigin, isAllowedDeviceEnrollmentOrigin } from "../lib/security/device-enrollment";

test("device enrollment accepts canonical HTTPS and loopback development origins only", () => {
  assert.equal(isAllowedDeviceEnrollmentOrigin("https://calendar.example.test"), true);
  assert.equal(isAllowedDeviceEnrollmentOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedDeviceEnrollmentOrigin("http://127.0.0.1:3000"), true);
  assert.equal(isAllowedDeviceEnrollmentOrigin("http://calendar.example.test"), false);
  assert.equal(isAllowedDeviceEnrollmentOrigin("https://calendar.example.test/other"), false);
  assert.equal(isAllowedDeviceEnrollmentOrigin("https://user@calendar.example.test"), false);
});

test("device enrollment requires exact same-origin browser Origin", () => {
  const priorAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://calendar.example.test";
  try {
  const request = new Request("https://calendar.example.test/api/auth/device-enrollment/start", {
    method: "POST", headers: { origin: "https://calendar.example.test" },
  });
  assert.equal(getValidatedDeviceEnrollmentOrigin(request), "https://calendar.example.test");
  const proxiedRequest = new Request("http://app:3000/api/auth/device-enrollment/start", {
    method: "POST", headers: { origin: "https://calendar.example.test" },
  });
  assert.equal(getValidatedDeviceEnrollmentOrigin(proxiedRequest), "https://calendar.example.test");
  const crossOrigin = new Request("https://calendar.example.test/api/auth/device-enrollment/start", {
    method: "POST", headers: { origin: "https://attacker.example" },
  });
  assert.equal(getValidatedDeviceEnrollmentOrigin(crossOrigin), null);
  const absent = new Request("https://calendar.example.test/api/auth/device-enrollment/start", { method: "POST" });
  assert.equal(getValidatedDeviceEnrollmentOrigin(absent), null);
  } finally {
    if (priorAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = priorAppUrl;
  }
});
