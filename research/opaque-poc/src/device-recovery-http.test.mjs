import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createRecoveryServer, SERVER_PUBLIC_KEY_SPKI } from "../browser/recovery-server.mjs";
import { decryptEnvelope, encryptEnvelope } from "./secure-channel.mjs";

const encoder = new TextEncoder();
const toB64 = (bytes) => Buffer.from(bytes).toString("base64url");
const fromB64 = (value) => new Uint8Array(Buffer.from(value, "base64url"));
const canonical = (value) => encoder.encode(JSON.stringify(value));

test("HTTP device recovery establishes a browser-compatible channel and rejects replay", async (t) => {
  const server = await createRecoveryServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const call = async (path, { cookie, body = {}, originHeader = origin } = {}) => {
    const response = await fetch(origin + path, {
      method: "POST",
      headers: { Origin: originHeader, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });
    const value = await response.json();
    return { response, value };
  };

  const session = await call("/api/poc/session");
  assert.equal(session.response.status, 200);
  const cookie = session.response.headers.get("set-cookie").split(";")[0];

  const deviceKeys = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const publicKeySpki = toB64(await webcrypto.subtle.exportKey("spki", deviceKeys.publicKey));
  const enroll = await call("/api/poc/device/enroll", { cookie, body: { publicKeySpki } });
  assert.equal(enroll.response.status, 200);

  const challengeResult = await call("/api/poc/device/challenge", { cookie });
  assert.equal(challengeResult.response.status, 200);
  const { challenge, serverSignature } = challengeResult.value;
  const pinnedServerKey = await webcrypto.subtle.importKey(
    "spki", fromB64(SERVER_PUBLIC_KEY_SPKI), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );
  assert.equal(await webcrypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, pinnedServerKey, fromB64(serverSignature), canonical(challenge),
  ), true);

  const clientEphemeral = await webcrypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"],
  );
  const clientEphemeralSpki = toB64(await webcrypto.subtle.exportKey("spki", clientEphemeral.publicKey));
  const deviceSignature = toB64(await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    deviceKeys.privateKey,
    canonical({ challenge, clientEphemeralSpki }),
  ));
  const complete = await call("/api/poc/device/complete", {
    cookie, body: { challengeId: challenge.challengeId, clientEphemeralSpki, deviceSignature },
  });
  assert.equal(complete.response.status, 200);
  const duplicateComplete = await call("/api/poc/device/complete", {
    cookie, body: { challengeId: challenge.challengeId, clientEphemeralSpki, deviceSignature },
  });
  assert.equal(duplicateComplete.response.status, 400);

  const serverEphemeral = await webcrypto.subtle.importKey(
    "spki", fromB64(challenge.serverEphemeralSpki), { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  const shared = await webcrypto.subtle.deriveBits(
    { name: "ECDH", public: serverEphemeral }, clientEphemeral.privateKey, 256,
  );
  const material = await webcrypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const derive = (label) => webcrypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: fromB64(complete.value.salt),
    info: encoder.encode(`carve-time/device-recovery/v1/${label}`),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const [clientToServer, serverToClient] = await Promise.all([
    derive("client-to-server"), derive("server-to-client"),
  ]);

  const context = { channelId: complete.value.channelId, direction: "client-to-server", method: "POST", path: "/api/poc/secure-echo" };
  const envelope = await encryptEnvelope({
    key: clientToServer, noncePrefix: fromB64(complete.value.clientNoncePrefix),
    sequence: "1", context, payload: { message: "integration-test-ok" }, cryptoProvider: webcrypto,
  });
  const echoed = await call("/api/poc/secure-echo", { cookie, body: { channelId: complete.value.channelId, envelope } });
  assert.equal(echoed.response.status, 200);
  const payload = await decryptEnvelope({
    key: serverToClient, noncePrefix: fromB64(complete.value.serverNoncePrefix),
    envelope: echoed.value.envelope,
    context: { channelId: complete.value.channelId, direction: "server-to-client", method: "POST", path: "/api/poc/secure-echo", status: 200 },
    cryptoProvider: webcrypto,
  });
  assert.equal(payload.echo.message, "integration-test-ok");
  assert.equal(payload.recovered, true);

  const replay = await call("/api/poc/secure-echo", { cookie, body: { channelId: complete.value.channelId, envelope } });
  assert.equal(replay.response.status, 400);
  assert.match(replay.value.error, /Replayed/);

  const revoked = await call("/api/poc/device/revoke", { cookie });
  assert.equal(revoked.response.status, 200);
  assert.equal(revoked.value.revoked, true);
  const afterRevoke = await call("/api/poc/device/challenge", { cookie });
  assert.equal(afterRevoke.response.status, 400);
  assert.match(afterRevoke.value.error, /revoked/);
});

test("HTTP recovery endpoints require same-origin and an authenticated demo session", async (t) => {
  const server = await createRecoveryServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const noSession = await fetch(origin + "/api/poc/device/challenge", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(noSession.status, 401);
  const crossOrigin = await fetch(origin + "/api/poc/session", {
    method: "POST", headers: { Origin: "https://attacker.example", "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(crossOrigin.status, 403);
});


test("revoking a device invalidates its channels across authenticated sessions", async (t) => {
  const server = await createRecoveryServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, cookie, body = {}) => {
    const response = await fetch(origin + path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });
    return { response, value: await response.json() };
  };

  const deviceKeys = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const publicKeySpki = toB64(await webcrypto.subtle.exportKey("spki", deviceKeys.publicKey));
  const pinnedServerKey = await webcrypto.subtle.importKey(
    "spki", fromB64(SERVER_PUBLIC_KEY_SPKI),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );

  async function establishSessionChannel() {
    // A deliberately invalid cookie forces the demo endpoint to issue a
    // distinct authenticated session for each simulated browser session.
    const session = await call("/api/poc/session", "poc_session=force-new-session");
    assert.equal(session.response.status, 200);
    const setCookie = session.response.headers.get("set-cookie");
    assert.ok(setCookie, "session endpoint must issue a fresh HttpOnly cookie");
    const cookie = setCookie.split(";")[0];
    const enroll = await call("/api/poc/device/enroll", cookie, { publicKeySpki });
    assert.equal(enroll.response.status, 200);
    const issued = await call("/api/poc/device/challenge", cookie);
    assert.equal(issued.response.status, 200);
    const { challenge, serverSignature } = issued.value;
    assert.equal(await webcrypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, pinnedServerKey,
      fromB64(serverSignature), canonical(challenge),
    ), true);
    const ephemeral = await webcrypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"],
    );
    const clientEphemeralSpki = toB64(await webcrypto.subtle.exportKey("spki", ephemeral.publicKey));
    const deviceSignature = toB64(await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      deviceKeys.privateKey,
      canonical({ challenge, clientEphemeralSpki }),
    ));
    const completed = await call("/api/poc/device/complete", cookie, {
      challengeId: challenge.challengeId, clientEphemeralSpki, deviceSignature,
    });
    assert.equal(completed.response.status, 200);
    return { cookie, channelId: completed.value.channelId };
  }

  const first = await establishSessionChannel();
  const second = await establishSessionChannel();
  assert.notEqual(first.cookie, second.cookie, "the test must use two distinct authenticated sessions");
  const secondSessionStillValid = await call("/api/poc/device/challenge", second.cookie);
  assert.equal(secondSessionStillValid.response.status, 200);
  const revoked = await call("/api/poc/device/revoke", first.cookie);
  assert.equal(revoked.response.status, 200);
  assert.equal(revoked.value.revoked, true);

  const afterRevoke = await call("/api/poc/secure-echo", second.cookie, {
    channelId: second.channelId,
    envelope: { version: 1, channelId: second.channelId, sequence: "1", nonce: toB64(new Uint8Array(12)), ciphertext: toB64(new Uint8Array(16)) },
  });
  assert.equal(afterRevoke.response.status, 400);
  assert.match(afterRevoke.value.error, /not active/);
});


test("server restart drops in-memory demo sessions and secure channels", async (t) => {
  const firstServer = await createRecoveryServer();
  await new Promise((resolve) => firstServer.listen(0, "127.0.0.1", resolve));
  const port = firstServer.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const sessionResponse = await fetch(origin + "/api/poc/session", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(sessionResponse.status, 200);
  const cookie = sessionResponse.headers.get("set-cookie").split(";")[0];
  await new Promise((resolve, reject) => firstServer.close((error) => error ? reject(error) : resolve()));

  const restartedServer = await createRecoveryServer();
  await new Promise((resolve) => restartedServer.listen(port, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => restartedServer.close(resolve)));
  const staleSessionRequest = await fetch(origin + "/api/poc/device/challenge", {
    method: "POST",
    headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(staleSessionRequest.status, 401);
  assert.match((await staleSessionRequest.json()).error, /session/i);
});
