import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, webcrypto } from "node:crypto";
import {
  deriveDirectionalKeys,
  encryptEnvelope,
  decryptEnvelope,
  randomNoncePrefix,
  nonceForSequence,
  ReplayWindow,
  decodeOpaqueSessionKey,
} from "./secure-channel.mjs";

test("pinned OPAQUE session key is decoded from URL-safe Base64 to 64 bytes", () => {
  const raw = randomBytes(64);
  const encoded = raw.toString("base64url");
  assert.deepEqual(
    Uint8Array.from(decodeOpaqueSessionKey(encoded)),
    Uint8Array.from(raw),
  );
  assert.throws(() => decodeOpaqueSessionKey(randomBytes(32).toString("base64url")), /64-byte/);
});

test("directional HKDF keys encrypt and decrypt authenticated payloads", async () => {
  const sessionKey = randomBytes(64).toString("base64url");
  const salt = randomBytes(32);
  const keys = await deriveDirectionalKeys(sessionKey, salt);
  const clientPrefix = randomNoncePrefix();
  const context = {
    channelId: "poc-channel-01",
    direction: "client-to-server",
    method: "PATCH",
    path: "/api/profile",
  };

  const envelope = await encryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: clientPrefix,
    sequence: 7n,
    context,
    payload: { nickname: "test-user" },
  });

  const payload = await decryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: clientPrefix,
    envelope,
    context,
  });

  assert.deepEqual(payload, { nickname: "test-user" });
  await assert.rejects(() => decryptEnvelope({
    key: keys.serverToClient,
    noncePrefix: clientPrefix,
    envelope,
    context,
  }));
});

test("AES-GCM rejects changed AAD and changed ciphertext", async () => {
  const sessionKey = randomBytes(64).toString("base64url");
  const keys = await deriveDirectionalKeys(sessionKey, randomBytes(32));
  const prefix = randomNoncePrefix();
  const context = {
    channelId: "poc-channel-02",
    direction: "client-to-server",
    method: "POST",
    path: "/api/festivals",
  };
  const envelope = await encryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: prefix,
    sequence: 1n,
    context,
    payload: { name: "test" },
  });

  await assert.rejects(() => decryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: prefix,
    envelope,
    context: { ...context, path: "/api/users" },
  }));

  const tampered = {
    ...envelope,
    ciphertext: envelope.ciphertext.slice(0, -2) + "AA",
  };
  await assert.rejects(() => decryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: prefix,
    envelope: tampered,
    context,
  }));
});

test("96-bit nonce is unique for distinct sequence values under one prefix", () => {
  const prefix = randomNoncePrefix();
  const first = nonceForSequence(prefix, 10n);
  const second = nonceForSequence(prefix, 11n);
  assert.equal(first.byteLength, 12);
  assert.equal(second.byteLength, 12);
  assert.notDeepEqual(first, second);
});

test("replay window accepts limited reordering but rejects duplicates and stale messages", () => {
  const window = new ReplayWindow();
  assert.equal(window.accept(10n), true);
  assert.equal(window.accept(12n), true);
  assert.equal(window.accept(11n), true);
  assert.equal(window.accept(11n), false);
  assert.equal(window.accept(10n), false);
  assert.equal(window.accept(100n), true);
  assert.equal(window.accept(12n), false);
});

test("replay window enforces the exact 64-sequence boundary and uint64 limits", () => {
  const window = new ReplayWindow();
  assert.equal(window.accept(0n), true);
  assert.equal(window.accept(63n), true);
  assert.equal(window.accept(0n), false, "distance 63 remains inside the window");
  assert.equal(window.accept(64n), true);
  assert.equal(window.accept(0n), false, "distance 64 is outside the window");
  assert.equal(window.accept(0xffffffffffffffffn), true);
  assert.equal(window.accept(0x10000000000000000n), false, "values above uint64 are invalid");
  assert.equal(window.accept(-1n), false);
});

test("HKDF and AES-GCM use the Web Crypto implementation", async () => {
  assert.ok(webcrypto.subtle);
  const keys = await deriveDirectionalKeys(
    randomBytes(64).toString("base64url"),
    randomBytes(32),
    webcrypto,
  );
  assert.equal(keys.clientToServer.algorithm.name, "AES-GCM");
});
