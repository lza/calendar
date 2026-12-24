import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatOpaqueRecoveryCode,
  generateOpaqueRecoveryCode,
  generateOpaqueRecoveryCodeSet,
  hashOpaqueRecoveryCode,
} from "../lib/security/opaque-recovery-code";

test("recovery codes contain 128 bits of entropy encoded as 26 Crockford Base32 characters", () => {
  const code = generateOpaqueRecoveryCode();
  assert.match(code, /^[0-7][0123456789ABCDEFGHJKMNPQRSTVWXYZ]{25}$/);
  assert.equal(code.length, 26);
});

test("recovery code set contains ten independent unique codes", () => {
  const codes = generateOpaqueRecoveryCodeSet();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) {
    assert.match(code, /^[0-7][0123456789ABCDEFGHJKMNPQRSTVWXYZ]{25}$/);
  }
});

test("recovery code hashing is deterministic and accepts presentation separators", () => {
  const code = generateOpaqueRecoveryCode();
  const formatted = formatOpaqueRecoveryCode(code);
  assert.equal(formatted.length, 30);
  assert.equal(hashOpaqueRecoveryCode(formatted), hashOpaqueRecoveryCode(code));
  assert.equal(hashOpaqueRecoveryCode(` \n${formatted}\t `), hashOpaqueRecoveryCode(code));
  assert.match(hashOpaqueRecoveryCode(code), /^[0-9a-f]{64}$/);
});

test("recovery code hashes are distinct for distinct codes", () => {
  const [first, second] = generateOpaqueRecoveryCodeSet();
  assert.notEqual(hashOpaqueRecoveryCode(requiredAt([first, second], 0)), hashOpaqueRecoveryCode(requiredAt([first, second], 1)));
});

test("recovery code parser rejects ambiguous, malformed, and out-of-range encodings", () => {
  for (const invalid of [
    "",
    "O".repeat(26),
    "I".repeat(26),
    "U".repeat(26),
    "8" + "0".repeat(25),
    "Z".repeat(26),
    "0".repeat(25),
    "0".repeat(27),
    "0".repeat(5) + "!" + "0".repeat(20),
  ]) {
    assert.throws(() => hashOpaqueRecoveryCode(invalid));
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
