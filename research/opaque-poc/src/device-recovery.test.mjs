import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  DeviceRecoveryService,
  createClientEphemeral,
  verifyServerChallenge,
  signRecoveryChallenge,
  deriveClientRecoveryKeys,
} from "./device-recovery.mjs";

async function setup() {
  const service = await DeviceRecoveryService.create();
  const device = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const publicKeySpki = Buffer.from(
    await webcrypto.subtle.exportKey("spki", device.publicKey),
  ).toString("base64url");
  await service.enrollDevice({ userId: "user-1", deviceId: "device-1", publicKeySpki });
  return { service, device };
}

test("authenticated device recovery verifies server pin and device signature, then derives matching keys", async () => {
  const { service, device } = await setup();
  const pinnedServerPublicKeySpki = await service.getSigningPublicKey();
  const session = { userId: "user-1", sessionId: "session-A", deviceId: "device-1" };
  const issued = await service.createChallenge(session);
  assert.equal(await verifyServerChallenge({ ...issued, pinnedServerPublicKeySpki }), true);

  const clientEphemeral = await createClientEphemeral();
  const deviceSignature = await signRecoveryChallenge({
    challenge: issued.challenge, devicePrivateKey: device.privateKey,
  });
  const serverKeys = await service.completeRecovery({
    ...session, challengeId: issued.challenge.challengeId,
    clientEphemeralSpki: clientEphemeral.publicKeySpki, deviceSignature,
  });
  const clientKeys = await deriveClientRecoveryKeys({
    clientPrivateKey: clientEphemeral.privateKey,
    serverEphemeralSpki: issued.challenge.serverEphemeralSpki,
    salt: serverKeys.salt,
  });
  assert.deepEqual(
    new Uint8Array(await webcrypto.subtle.exportKey("raw", serverKeys.clientToServer)),
    new Uint8Array(await webcrypto.subtle.exportKey("raw", clientKeys.clientToServer)),
  );
  assert.deepEqual(
    new Uint8Array(await webcrypto.subtle.exportKey("raw", serverKeys.serverToClient)),
    new Uint8Array(await webcrypto.subtle.exportKey("raw", clientKeys.serverToClient)),
  );
  assert.notDeepEqual(
    new Uint8Array(await webcrypto.subtle.exportKey("raw", serverKeys.clientToServer)),
    new Uint8Array(await webcrypto.subtle.exportKey("raw", serverKeys.serverToClient)),
  );
  assert.equal(service.hasDevice("device-1"), true);
});

test("recovery challenge is one-time and bound to the authenticated session", async () => {
  const { service, device } = await setup();
  const session = { userId: "user-1", sessionId: "session-A", deviceId: "device-1" };
  const issued = await service.createChallenge(session);
  const client = await createClientEphemeral();
  const signature = await signRecoveryChallenge({
    challenge: issued.challenge, devicePrivateKey: device.privateKey,
  });
  await assert.rejects(() => service.completeRecovery({
    ...session, sessionId: "session-B", challengeId: issued.challenge.challengeId,
    clientEphemeralSpki: client.publicKeySpki, deviceSignature: signature,
  }), /binding mismatch/);
  await assert.rejects(() => service.completeRecovery({
    ...session, challengeId: issued.challenge.challengeId,
    clientEphemeralSpki: client.publicKeySpki, deviceSignature: signature,
  }), /already consumed/);
});

test("tampered device signature and server pin are rejected", async () => {
  const { service, device } = await setup();
  const issued = await service.createChallenge({
    userId: "user-1", sessionId: "session-A", deviceId: "device-1",
  });
  const wrongPin = await DeviceRecoveryService.create();
  assert.equal(await verifyServerChallenge({
    ...issued, pinnedServerPublicKeySpki: await wrongPin.getSigningPublicKey(),
  }), false);

  const client = await createClientEphemeral();
  await assert.rejects(() => service.completeRecovery({
    userId: "user-1", sessionId: "session-A", deviceId: "device-1",
    challengeId: issued.challenge.challengeId,
    clientEphemeralSpki: client.publicKeySpki,
    deviceSignature: Buffer.from("invalid-signature").toString("base64url"),
  }));
  assert.ok(device.privateKey);
});

test("expired challenge and revoked device cannot recover", async () => {
  let now = 1_000_000;
  const signingKeys = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const service = new DeviceRecoveryService({ signingKeys, now: () => now });
  const device = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const publicKeySpki = Buffer.from(
    await webcrypto.subtle.exportKey("spki", device.publicKey),
  ).toString("base64url");
  await service.enrollDevice({ userId: "user-1", deviceId: "device-1", publicKeySpki });
  const issued = await service.createChallenge({
    userId: "user-1", sessionId: "session-A", deviceId: "device-1",
  });
  now += 60_001;
  const client = await createClientEphemeral();
  const signature = await signRecoveryChallenge({
    challenge: issued.challenge, devicePrivateKey: device.privateKey,
  });
  await assert.rejects(() => service.completeRecovery({
    userId: "user-1", sessionId: "session-A", deviceId: "device-1",
    challengeId: issued.challenge.challengeId,
    clientEphemeralSpki: client.publicKeySpki, deviceSignature: signature,
  }), /expired/);

  service.revokeDevice({ userId: "user-1", deviceId: "device-1" });
  assert.equal(service.hasDevice("device-1"), false);
  await assert.rejects(() => service.createChallenge({
    userId: "user-1", sessionId: "session-A", deviceId: "device-1",
  }), /revoked/);
});
