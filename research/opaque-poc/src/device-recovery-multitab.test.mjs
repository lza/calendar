import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createRecoveryServer, SERVER_PUBLIC_KEY_SPKI } from "../browser/recovery-server.mjs";
import { decryptEnvelope, encryptEnvelope } from "./secure-channel.mjs";

const encoder = new TextEncoder();
const toB64 = (bytes) => Buffer.from(bytes).toString("base64url");
const fromB64 = (value) => new Uint8Array(Buffer.from(value, "base64url"));
const canonical = (value) => encoder.encode(JSON.stringify(value));
const securePath = "/api/poc/secure-echo";

test("two tabs sharing one device identity keep independent channels and concurrent sequences", async (t) => {
  const server = await createRecoveryServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function call(path, cookie, body = {}) {
    const response = await fetch(origin + path, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    });
    return { response, value: await response.json() };
  }

  // Both tabs use the same persistent device identity, as they would when
  // loading the same non-extractable IndexedDB CryptoKey.
  const deviceKeys = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
  );
  const publicKeySpki = toB64(await webcrypto.subtle.exportKey("spki", deviceKeys.publicKey));
  const pinnedServerKey = await webcrypto.subtle.importKey(
    "spki", fromB64(SERVER_PUBLIC_KEY_SPKI),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );

  async function establishTab(tabName) {
    const session = await call("/api/poc/session", "poc_session=force-new-session");
    assert.equal(session.response.status, 200);
    const cookie = session.response.headers.get("set-cookie").split(";")[0];
    const enrolled = await call("/api/poc/device/enroll", cookie, { publicKeySpki });
    assert.equal(enrolled.response.status, 200);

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

    const serverEphemeral = await webcrypto.subtle.importKey(
      "spki", fromB64(challenge.serverEphemeralSpki),
      { name: "ECDH", namedCurve: "P-256" }, false, [],
    );
    const shared = await webcrypto.subtle.deriveBits(
      { name: "ECDH", public: serverEphemeral }, ephemeral.privateKey, 256,
    );
    const material = await webcrypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
    const derive = (label) => webcrypto.subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt: fromB64(completed.value.salt),
      info: encoder.encode(`carve-time/device-recovery/v1/${label}`),
    }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const [clientToServer, serverToClient] = await Promise.all([
      derive("client-to-server"), derive("server-to-client"),
    ]);

    return {
      tabName,
      cookie,
      channelId: completed.value.channelId,
      clientToServer,
      serverToClient,
      clientNoncePrefix: fromB64(completed.value.clientNoncePrefix),
      serverNoncePrefix: fromB64(completed.value.serverNoncePrefix),
    };
  }

  const [tabA, tabB] = await Promise.all([establishTab("A"), establishTab("B")]);
  assert.notEqual(tabA.cookie, tabB.cookie, "tabs must have independent authenticated sessions");
  assert.notEqual(tabA.channelId, tabB.channelId, "each tab must receive a unique channel");
  assert.notDeepEqual(tabA.clientNoncePrefix, tabB.clientNoncePrefix);
  assert.notDeepEqual(tabA.serverNoncePrefix, tabB.serverNoncePrefix);

  async function sendFromTab(tab, sequence, message) {
    const context = {
      channelId: tab.channelId,
      direction: "client-to-server",
      method: "POST",
      path: securePath,
    };
    const envelope = await encryptEnvelope({
      key: tab.clientToServer,
      noncePrefix: tab.clientNoncePrefix,
      sequence,
      context,
      payload: { tab: tab.tabName, message },
      cryptoProvider: webcrypto,
    });
    const result = await call(securePath, tab.cookie, { channelId: tab.channelId, envelope });
    assert.equal(result.response.status, 200, JSON.stringify(result.value));
    const payload = await decryptEnvelope({
      key: tab.serverToClient,
      noncePrefix: tab.serverNoncePrefix,
      envelope: result.value.envelope,
      context: {
        channelId: tab.channelId,
        direction: "server-to-client",
        method: "POST",
        path: securePath,
        status: 200,
      },
      cryptoProvider: webcrypto,
    });
    assert.deepEqual(payload.echo, { tab: tab.tabName, message });
    return envelope.nonce;
  }

  // Concurrent first requests deliberately reuse sequence "1" only across
  // different channels/keys. Their complete AES-GCM nonces must still differ.
  const [nonceA, nonceB] = await Promise.all([
    sendFromTab(tabA, "1", "parallel-A"),
    sendFromTab(tabB, "1", "parallel-B"),
  ]);
  assert.notEqual(nonceA, nonceB, "distinct channels must not reuse a complete nonce");

  // Each tab owns its own sequence space; both can advance independently.
  await Promise.all([
    sendFromTab(tabA, "2", "next-A"),
    sendFromTab(tabB, "2", "next-B"),
  ]);

  async function createRequestEnvelope(tab, sequence, message) {
    return encryptEnvelope({
      key: tab.clientToServer,
      noncePrefix: tab.clientNoncePrefix,
      sequence,
      context: { channelId: tab.channelId, direction: "client-to-server", method: "POST", path: securePath },
      payload: { tab: tab.tabName, message },
      cryptoProvider: webcrypto,
    });
  }

  // Reordering within the 64-message replay window is accepted over HTTP.
  const seq5 = await createRequestEnvelope(tabA, "5", "reordered-5");
  const seq4 = await createRequestEnvelope(tabA, "4", "reordered-4");
  const [response5, response4] = await Promise.all([
    call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: seq5 }),
    call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: seq4 }),
  ]);
  assert.equal(response5.response.status, 200);
  assert.equal(response4.response.status, 200);

  // Two simultaneous copies of one authenticated sequence must not both pass.
  const duplicateEnvelope = await createRequestEnvelope(tabA, "6", "duplicate-race");
  const duplicateResults = await Promise.all([
    call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: duplicateEnvelope }),
    call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: duplicateEnvelope }),
  ]);
  assert.deepEqual(
    duplicateResults.map(({ response }) => response.status).sort(),
    [200, 400],
  );
  assert.ok(duplicateResults.some(({ value }) => /Replayed/.test(value.error ?? "")));

  // Advance the window beyond its 64-message retention and reject stale traffic.
  const highSequence = await createRequestEnvelope(tabA, "100", "advance-window");
  const highResult = await call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: highSequence });
  assert.equal(highResult.response.status, 200);
  const staleSequence = await createRequestEnvelope(tabA, "36", "stale-window");
  const staleResult = await call(securePath, tabA.cookie, { channelId: tabA.channelId, envelope: staleSequence });
  assert.equal(staleResult.response.status, 400);
  assert.match(staleResult.value.error, /Replayed or stale/);

  // Revoking the shared device from tab A invalidates tab B's existing channel.
  const revoked = await call("/api/poc/device/revoke", tabA.cookie);
  assert.equal(revoked.response.status, 200);
  const tabBAfterRevoke = await call(securePath, tabB.cookie, {
    channelId: tabB.channelId,
    envelope: await createRequestEnvelope(tabB, "3", "after-revocation"),
  });
  assert.equal(tabBAfterRevoke.response.status, 400);
  assert.match(tabBAfterRevoke.value.error, /not active/);

  // A channel cannot be transplanted into the other tab's authenticated session.
  const crossTab = await call(securePath, tabB.cookie, {
    channelId: tabA.channelId,
    envelope: {
      version: 1,
      channelId: tabA.channelId,
      sequence: "3",
      nonce: toB64(new Uint8Array(12)),
      ciphertext: toB64(new Uint8Array(16)),
    },
  });
  assert.equal(crossTab.response.status, 400);
  assert.match(crossTab.value.error, /not active/);
});
