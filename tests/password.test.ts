import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "../lib/password";

test("password verification accepts the matching password", async () => {
  const hash = await hashPassword("CorrectHorseBattery7");
  assert.equal(await verifyPassword("CorrectHorseBattery7", hash), true);
});

test("password verification rejects an incorrect password", async () => {
  const hash = await hashPassword("CorrectHorseBattery7");
  assert.equal(await verifyPassword("IncorrectHorseBattery8", hash), false);
});

test("password verification performs the fallback path for an unknown account", async () => {
  assert.equal(await verifyPassword("CorrectHorseBattery7", null), false);
});

test("password verification performs the fallback path for malformed hashes", async () => {
  assert.equal(await verifyPassword("CorrectHorseBattery7", "invalid$hash"), false);
});
