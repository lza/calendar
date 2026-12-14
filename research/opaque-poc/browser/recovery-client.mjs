import { loadDeviceIdentity, createAndStoreDeviceIdentity } from "./device-key.mjs";
import { decryptEnvelope, encryptEnvelope } from "../src/secure-channel.mjs";

// Test fixture pin only. The matching private key is intentionally a public POC fixture;
// it proves the signature-verification path and is not a production trust anchor.
const PINNED_SERVER_PUBLIC_KEY_SPKI = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEKLD4azzYrS7U9t-9urqVyLjoD5LlH1rVQm6awyrEexygLHiaZxoAX2iSA_FOh74Nesnt99SPsZTt2dlxxR33Tg";
const SECURE_PATH = "/api/poc/secure-echo";
const encoder = new TextEncoder();
let activeChannel = null;

function fromBase64Url(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
function canonical(value) { return encoder.encode(JSON.stringify(value)); }
async function deriveClientRecoveryKeys({ clientPrivateKey, serverEphemeralSpki, salt }) {
  const serverPublicKey = await crypto.subtle.importKey(
    "spki", fromBase64Url(serverEphemeralSpki),
    { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  const sharedSecret = await crypto.subtle.deriveBits(
    { name: "ECDH", public: serverPublicKey }, clientPrivateKey, 256,
  );
  const material = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  const hkdfSalt = fromBase64Url(salt);
  const derive = (label) => crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: hkdfSalt,
    info: encoder.encode(`carve-time/device-recovery/v1/${label}`),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const [clientToServer, serverToClient] = await Promise.all([
    derive("client-to-server"), derive("server-to-client"),
  ]);
  return { clientToServer, serverToClient };
}
async function post(path, body = {}) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? `HTTP ${response.status}`);
  return value;
}
async function verifyPinnedChallenge(challenge, signature) {
  const key = await crypto.subtle.importKey(
    "spki", fromBase64Url(PINNED_SERVER_PUBLIC_KEY_SPKI),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature), canonical(challenge),
  );
}

export async function runHttpDeviceRecovery() {
  await post("/api/poc/session");
  let identity = await loadDeviceIdentity();
  if (!identity) {
    await createAndStoreDeviceIdentity();
    identity = await loadDeviceIdentity();
  }
  if (!identity?.privateKey || identity.privateKey.extractable) {
    throw new Error("A non-extractable IndexedDB device key is required");
  }

  const publicKeySpki = btoa(String.fromCharCode(...new Uint8Array(identity.publicKeySpki)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  await post("/api/poc/device/enroll", { publicKeySpki });

  const { challenge, serverSignature } = await post("/api/poc/device/challenge");
  if (!(await verifyPinnedChallenge(challenge, serverSignature))) {
    throw new Error("Server challenge signature does not match the pinned public key");
  }

  const clientEphemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"],
  );
  const clientEphemeralSpki = btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.exportKey("spki", clientEphemeral.publicKey),
  ))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  // Bind the client ephemeral ECDH key to the enrolled device signature.
  // Without this transcript binding, an intermediary could substitute its own
  // ECDH public key after observing a valid signature over the challenge alone.
  const deviceSignature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    identity.privateKey,
    canonical({ challenge, clientEphemeralSpki }),
  );
  const deviceSignatureBase64Url = btoa(String.fromCharCode(...new Uint8Array(deviceSignature)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

  const completed = await post("/api/poc/device/complete", {
    challengeId: challenge.challengeId,
    clientEphemeralSpki,
    deviceSignature: deviceSignatureBase64Url,
  });
  const keys = await deriveClientRecoveryKeys({
    clientPrivateKey: clientEphemeral.privateKey,
    serverEphemeralSpki: challenge.serverEphemeralSpki,
    salt: completed.salt,
  });

  const sequence = "1";
  const requestContext = {
    channelId: completed.channelId,
    direction: "client-to-server",
    method: "POST",
    path: SECURE_PATH,
  };
  const requestEnvelope = await encryptEnvelope({
    key: keys.clientToServer,
    noncePrefix: fromBase64Url(completed.clientNoncePrefix),
    sequence,
    context: requestContext,
    payload: { message: "browser-to-node-recovery-channel-ok", sentAt: new Date().toISOString() },
  });
  const response = await post(SECURE_PATH, { channelId: completed.channelId, envelope: requestEnvelope });
  const responsePayload = await decryptEnvelope({
    key: keys.serverToClient,
    noncePrefix: fromBase64Url(completed.serverNoncePrefix),
    envelope: response.envelope,
    context: {
      channelId: completed.channelId,
      direction: "server-to-client",
      method: "POST",
      path: SECURE_PATH,
      status: 200,
    },
  });

  activeChannel = {
    channelId: completed.channelId,
    keys,
    clientNoncePrefix: fromBase64Url(completed.clientNoncePrefix),
    serverNoncePrefix: fromBase64Url(completed.serverNoncePrefix),
    nextSequence: 2n,
  };

  return {
    status: "http-device-recovery-ok",
    serverSignatureVerified: true,
    devicePrivateKeyExtractable: identity.privateKey.extractable,
    channelId: completed.channelId,
    encryptedRequestRoundTrip: responsePayload,
    note: "本标签页内存中保留当前通道；刷新页面后需要重新恢复，旧通道密钥不会持久化。",
  };
}

export async function sendActiveSecureRequest(message = "browser-multi-tab-request-ok") {
  if (!activeChannel) throw new Error("当前标签页尚未建立安全通道，请先执行设备恢复");
  const sequence = activeChannel.nextSequence++;
  const context = {
    channelId: activeChannel.channelId,
    direction: "client-to-server",
    method: "POST",
    path: SECURE_PATH,
  };
  const envelope = await encryptEnvelope({
    key: activeChannel.keys.clientToServer,
    noncePrefix: activeChannel.clientNoncePrefix,
    sequence,
    context,
    payload: { message, sentAt: new Date().toISOString() },
  });
  const response = await post(SECURE_PATH, { channelId: activeChannel.channelId, envelope });
  const payload = await decryptEnvelope({
    key: activeChannel.keys.serverToClient,
    noncePrefix: activeChannel.serverNoncePrefix,
    envelope: response.envelope,
    context: {
      channelId: activeChannel.channelId,
      direction: "server-to-client",
      method: "POST",
      path: SECURE_PATH,
      status: 200,
    },
  });
  return {
    status: "secure-request-ok",
    channelId: activeChannel.channelId,
    sequence: sequence.toString(),
    response: payload,
  };
}

export async function revokeDevice() {
  const result = await post("/api/poc/device/revoke");
  activeChannel = null;
  return { status: "device-revoked", ...result };
}
