const encoder = new TextEncoder();
const decoder = new TextDecoder();
const NONCE_PREFIX_BYTES = 4;
const NONCE_BYTES = 12;
const OPAQUE_SESSION_KEY_BYTES = 64;
const WINDOW_BITS = 64n;
const WINDOW_MASK = (1n << WINDOW_BITS) - 1n;

function requireCrypto(provider) {
  if (!provider?.subtle || typeof provider.getRandomValues !== "function") {
    throw new Error("Web Crypto API is required");
  }
  return provider;
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new TypeError("OPAQUE session key must be URL-safe Base64");
  }
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function decodeOpaqueSessionKey(value) {
  const rawKey = value instanceof Uint8Array
    ? new Uint8Array(value)
    : fromBase64Url(value);

  if (rawKey.byteLength !== OPAQUE_SESSION_KEY_BYTES) {
    throw new RangeError(
      `Expected a ${OPAQUE_SESSION_KEY_BYTES}-byte session key from the pinned OPAQUE package`,
    );
  }
  return rawKey;
}

export function randomNoncePrefix(cryptoProvider = globalThis.crypto) {
  requireCrypto(cryptoProvider);
  return cryptoProvider.getRandomValues(new Uint8Array(NONCE_PREFIX_BYTES));
}

export async function deriveDirectionalKeys(
  sessionKey,
  salt,
  cryptoProvider = globalThis.crypto,
) {
  requireCrypto(cryptoProvider);
  const rawKey = decodeOpaqueSessionKey(sessionKey);
  if (!(salt instanceof Uint8Array) || salt.byteLength < 16) {
    throw new RangeError("HKDF salt must contain at least 16 random bytes");
  }

  const keyMaterial = await cryptoProvider.subtle.importKey(
    "raw",
    rawKey,
    "HKDF",
    false,
    ["deriveKey"],
  );

  const derive = (label) =>
    cryptoProvider.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: encoder.encode(`carve-time/secure-channel/v1/${label}`),
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );

  const [clientToServer, serverToClient] = await Promise.all([
    derive("client-to-server"),
    derive("server-to-client"),
  ]);

  return { clientToServer, serverToClient };
}

export function nonceForSequence(prefix, sequence) {
  if (!(prefix instanceof Uint8Array) || prefix.byteLength !== NONCE_PREFIX_BYTES) {
    throw new RangeError("Nonce prefix must be exactly 4 bytes");
  }
  const counter = BigInt(sequence);
  if (counter < 0n || counter > 0xffffffffffffffffn) {
    throw new RangeError("Sequence is outside the unsigned 64-bit range");
  }
  const nonce = new Uint8Array(NONCE_BYTES);
  nonce.set(prefix, 0);
  new DataView(nonce.buffer).setBigUint64(NONCE_PREFIX_BYTES, counter, false);
  return nonce;
}

function makeAad(context) {
  const {
    version = 1,
    channelId,
    direction,
    method,
    path,
    sequence,
    status = null,
  } = context;

  if (!channelId || !direction || !method || !path) {
    throw new TypeError("Incomplete authenticated request context");
  }

  return encoder.encode(JSON.stringify([
    version,
    channelId,
    direction,
    method.toUpperCase(),
    path,
    String(sequence),
    status,
  ]));
}

export async function encryptEnvelope({
  key,
  noncePrefix,
  sequence,
  context,
  payload,
  cryptoProvider = globalThis.crypto,
}) {
  requireCrypto(cryptoProvider);
  const nonce = nonceForSequence(noncePrefix, sequence);
  const plaintext = encoder.encode(JSON.stringify(payload));
  const ciphertext = await cryptoProvider.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: makeAad({ ...context, sequence }),
      tagLength: 128,
    },
    key,
    plaintext,
  );

  return {
    version: 1,
    channelId: context.channelId,
    sequence: String(sequence),
    nonce: toBase64Url(nonce),
    ciphertext: toBase64Url(new Uint8Array(ciphertext)),
  };
}

export async function decryptEnvelope({
  key,
  noncePrefix,
  envelope,
  context,
  cryptoProvider = globalThis.crypto,
}) {
  requireCrypto(cryptoProvider);
  if (envelope?.version !== 1 || envelope.channelId !== context.channelId) {
    throw new Error("Invalid secure envelope metadata");
  }

  const sequence = BigInt(envelope.sequence);
  const expectedNonce = nonceForSequence(noncePrefix, sequence);
  const receivedNonce = fromBase64Url(envelope.nonce);
  if (receivedNonce.byteLength !== NONCE_BYTES ||
      receivedNonce.some((value, index) => value !== expectedNonce[index])) {
    throw new Error("Nonce does not match channel sequence");
  }

  const plaintext = await cryptoProvider.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: receivedNonce,
      additionalData: makeAad({ ...context, sequence }),
      tagLength: 128,
    },
    key,
    fromBase64Url(envelope.ciphertext),
  );

  return JSON.parse(decoder.decode(plaintext));
}

export class ReplayWindow {
  #highest = -1n;
  #bitmap = 0n;

  accept(sequence) {
    const value = BigInt(sequence);
    if (value < 0n || value > 0xffffffffffffffffn) return false;

    if (this.#highest === -1n || value > this.#highest) {
      const shift = this.#highest === -1n ? WINDOW_BITS : value - this.#highest;
      this.#bitmap = shift >= WINDOW_BITS
        ? 1n
        : ((this.#bitmap << shift) | 1n) & WINDOW_MASK;
      this.#highest = value;
      return true;
    }

    const distance = this.#highest - value;
    if (distance >= WINDOW_BITS) return false;

    const bit = 1n << distance;
    if ((this.#bitmap & bit) !== 0n) return false;

    this.#bitmap |= bit;
    return true;
  }
}
