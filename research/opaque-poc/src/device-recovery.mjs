import { webcrypto } from "node:crypto";

const subtle = webcrypto.subtle;
const encoder = new TextEncoder();
const CHALLENGE_TTL_MS = 60_000;
const HKDF_INFO = "carve-time/device-recovery/v1";

function b64url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

function fromB64url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new TypeError("Expected base64url data");
  }
  return new Uint8Array(Buffer.from(value, "base64url"));
}

function canonical(value) {
  return encoder.encode(JSON.stringify(value));
}

// The device signature must authenticate the client ephemeral ECDH key as well
// as the server-issued challenge; otherwise that key could be substituted.
function recoveryTranscript(challenge, clientEphemeralSpki) {
  if (typeof clientEphemeralSpki !== "string" || !clientEphemeralSpki) {
    throw new TypeError("Client ephemeral public key is required");
  }
  return canonical({ challenge, clientEphemeralSpki });
}

async function importEcdsaPublic(spki) {
  return subtle.importKey("spki", fromB64url(spki), {
    name: "ECDSA", namedCurve: "P-256",
  }, false, ["verify"]);
}

export class DeviceRecoveryService {
  #signingKeys;
  #devices = new Map();
  #challenges = new Map();
  #now;

  constructor({ signingKeys, now = () => Date.now() }) {
    if (!signingKeys?.privateKey || !signingKeys?.publicKey) {
      throw new TypeError("A server ECDSA P-256 signing key pair is required");
    }
    this.#signingKeys = signingKeys;
    this.#now = now;
  }

  static async create(options = {}) {
    const signingKeys = await subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
    );
    return new DeviceRecoveryService({ ...options, signingKeys });
  }

  async getSigningPublicKey() {
    return b64url(await subtle.exportKey("spki", this.#signingKeys.publicKey));
  }

  async enrollDevice({ userId, deviceId, publicKeySpki }) {
    if (!userId || !deviceId || !publicKeySpki) throw new TypeError("Missing enrollment fields");
    await importEcdsaPublic(publicKeySpki);
    const existing = this.#devices.get(deviceId);
    if (existing?.revokedAt) {
      throw new Error("Revoked device cannot be re-enrolled in this demo");
    }
    if (existing && existing.userId !== userId) {
      throw new Error("Device is already bound to another user");
    }
    if (existing && existing.publicKeySpki !== publicKeySpki) {
      throw new Error("Device identity key cannot be replaced by enrollment");
    }
    if (!existing) {
      this.#devices.set(deviceId, {
        userId, publicKeySpki, revokedAt: null, enrolledAt: this.#now(),
      });
    }
    return { deviceId, enrolled: true, alreadyEnrolled: Boolean(existing) };
  }

  async createChallenge({ userId, sessionId, deviceId }) {
    const device = this.#devices.get(deviceId);
    if (!device || device.userId !== userId || device.revokedAt) {
      throw new Error("Device is not enrolled or has been revoked");
    }
    if (!sessionId) throw new TypeError("Authenticated session binding is required");

    const ephemeral = await subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"],
    );
    const serverEphemeralSpki = b64url(await subtle.exportKey("spki", ephemeral.publicKey));
    const challenge = {
      version: 1,
      challengeId: webcrypto.randomUUID(),
      userId,
      sessionId,
      deviceId,
      issuedAt: this.#now(),
      expiresAt: this.#now() + CHALLENGE_TTL_MS,
      serverEphemeralSpki,
    };
    const signature = await subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      this.#signingKeys.privateKey,
      canonical(challenge),
    );
    this.#challenges.set(challenge.challengeId, {
      challenge, signature: b64url(new Uint8Array(signature)), ephemeralPrivateKey: ephemeral.privateKey,
    });
    return { challenge, serverSignature: b64url(new Uint8Array(signature)) };
  }

  async completeRecovery({ userId, sessionId, deviceId, challengeId, clientEphemeralSpki, deviceSignature }) {
    const pending = this.#challenges.get(challengeId);
    if (!pending) throw new Error("Challenge is missing, expired, or already consumed");

    // Consume before verification: every attempt is one-shot, including failures.
    this.#challenges.delete(challengeId);
    const { challenge, ephemeralPrivateKey } = pending;
    if (challenge.expiresAt <= this.#now()) throw new Error("Challenge expired");
    if (challenge.userId !== userId || challenge.sessionId !== sessionId ||
        challenge.deviceId !== deviceId) {
      throw new Error("Challenge binding mismatch");
    }

    const device = this.#devices.get(deviceId);
    if (!device || device.userId !== userId || device.revokedAt) {
      throw new Error("Device is not enrolled or has been revoked");
    }
    const devicePublicKey = await importEcdsaPublic(device.publicKeySpki);
    const signatureValid = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      devicePublicKey,
      fromB64url(deviceSignature),
      recoveryTranscript(challenge, clientEphemeralSpki),
    );
    if (!signatureValid) throw new Error("Device signature verification failed");

    const clientPublicKey = await subtle.importKey(
      "spki", fromB64url(clientEphemeralSpki),
      { name: "ECDH", namedCurve: "P-256" }, false, [],
    );
    const sharedSecret = await subtle.deriveBits(
      { name: "ECDH", public: clientPublicKey }, ephemeralPrivateKey, 256,
    );
    const salt = webcrypto.getRandomValues(new Uint8Array(32));
    const material = await subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
    const derive = (label) => subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt,
      info: encoder.encode(`${HKDF_INFO}/${label}`),
    }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const [clientToServer, serverToClient] = await Promise.all([
      derive("client-to-server"), derive("server-to-client"),
    ]);

    return {
      channelId: webcrypto.randomUUID(),
      salt: b64url(salt),
      clientToServer,
      serverToClient,
      establishedAt: this.#now(),
    };
  }

  revokeDevice({ userId, deviceId }) {
    const device = this.#devices.get(deviceId);
    if (!device || device.userId !== userId) throw new Error("Device not found");
    device.revokedAt = this.#now();
    for (const [id, pending] of this.#challenges) {
      if (pending.challenge.deviceId === deviceId) this.#challenges.delete(id);
    }
    return { deviceId, revoked: true };
  }

  hasDevice(deviceId) {
    const device = this.#devices.get(deviceId);
    return Boolean(device && !device.revokedAt);
  }
}

export async function createClientEphemeral() {
  const keyPair = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"],
  );
  return {
    privateKey: keyPair.privateKey,
    publicKeySpki: b64url(await subtle.exportKey("spki", keyPair.publicKey)),
  };
}

export async function verifyServerChallenge({ challenge, serverSignature, pinnedServerPublicKeySpki }) {
  const publicKey = await importEcdsaPublic(pinnedServerPublicKeySpki);
  return subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    fromB64url(serverSignature),
    canonical(challenge),
  );
}

export async function signRecoveryChallenge({ challenge, clientEphemeralSpki, devicePrivateKey }) {
  return b64url(new Uint8Array(await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    devicePrivateKey,
    recoveryTranscript(challenge, clientEphemeralSpki),
  )));
}

export async function deriveClientRecoveryKeys({ clientPrivateKey, serverEphemeralSpki, salt }) {
  const serverPublicKey = await subtle.importKey(
    "spki", fromB64url(serverEphemeralSpki),
    { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  const sharedSecret = await subtle.deriveBits(
    { name: "ECDH", public: serverPublicKey }, clientPrivateKey, 256,
  );
  const material = await subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  const hkdfSalt = fromB64url(salt);
  const derive = (label) => subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: hkdfSalt,
    info: encoder.encode(`${HKDF_INFO}/${label}`),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const [clientToServer, serverToClient] = await Promise.all([
    derive("client-to-server"), derive("server-to-client"),
  ]);
  return { clientToServer, serverToClient };
}
