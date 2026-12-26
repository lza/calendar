"use client";

const DATABASE_NAME = "carve-time-device-identity";
const DATABASE_VERSION = 1;
const STORE_NAME = "device-keys";
const ACTIVE_KEY = "current";
const LOCK_NAME = "carve-time-device-enrollment-v1";

type StoredDeviceKey = {
  privateKey: CryptoKey;
  publicKeySpki: ArrayBuffer;
  algorithm: "ECDSA_P256_SHA256";
  createdAt: number;
  registeredDeviceId?: string;
};

type EnrollmentStartResponse = {
  challengeId: string;
  nonce: string;
  proofMessage: string;
  expiresAt: string;
};

type EnrollmentFinishResponse = { deviceId: string; status: "ACTIVE" };

function assertBrowserCapabilities(): void {
  if (typeof window === "undefined" || typeof indexedDB === "undefined" ||
      !globalThis.crypto?.subtle || typeof navigator === "undefined" || !navigator.locks) {
    throw new Error("DEVICE_ENROLLMENT_BROWSER_CAPABILITY_UNAVAILABLE");
  }
}

function openKeyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(new Error("DEVICE_ENROLLMENT_KEY_DATABASE_UNAVAILABLE"));
    request.onblocked = () => reject(new Error("DEVICE_ENROLLMENT_KEY_DATABASE_BLOCKED"));
  });
}

async function readStoredDeviceKey(): Promise<StoredDeviceKey | null> {
  const database = await openKeyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(ACTIVE_KEY);
      request.onsuccess = () => resolve((request.result as StoredDeviceKey | undefined) ?? null);
      request.onerror = () => reject(new Error("DEVICE_ENROLLMENT_KEY_READ_FAILED"));
      transaction.onabort = () => reject(new Error("DEVICE_ENROLLMENT_KEY_READ_FAILED"));
    });
  } finally { database.close(); }
}

async function writeStoredDeviceKey(record: StoredDeviceKey): Promise<void> {
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record, ACTIVE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error("DEVICE_ENROLLMENT_KEY_WRITE_FAILED"));
      transaction.onabort = () => reject(new Error("DEVICE_ENROLLMENT_KEY_WRITE_FAILED"));
    });
  } finally { database.close(); }
}

function isUsableStoredKey(value: StoredDeviceKey | null): value is StoredDeviceKey {
  if (!value || value.algorithm !== "ECDSA_P256_SHA256" || !(value.publicKeySpki instanceof ArrayBuffer) ||
      value.publicKeySpki.byteLength < 80 || value.publicKeySpki.byteLength > 128) return false;
  const algorithm = value.privateKey?.algorithm as EcKeyAlgorithm | undefined;
  return value.privateKey?.type === "private" && value.privateKey.extractable === false &&
    algorithm?.name === "ECDSA" && algorithm.namedCurve === "P-256" &&
    value.privateKey.usages.includes("sign");
}

async function getOrCreateDeviceKey(): Promise<StoredDeviceKey> {
  const existing = await readStoredDeviceKey();
  if (existing) {
    if (!isUsableStoredKey(existing)) throw new Error("DEVICE_ENROLLMENT_STORED_KEY_INVALID");
    if (existing.registeredDeviceId) throw new Error("DEVICE_ENROLLMENT_KEY_ALREADY_REGISTERED");
    return existing;
  }
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  if (pair.privateKey.extractable !== false) throw new Error("DEVICE_ENROLLMENT_PRIVATE_KEY_EXPORTABLE");
  const publicKeySpki = await crypto.subtle.exportKey("spki", pair.publicKey);
  const record: StoredDeviceKey = {
    privateKey: pair.privateKey,
    publicKeySpki,
    algorithm: "ECDSA_P256_SHA256",
    createdAt: Date.now(),
  };
  await writeStoredDeviceKey(record);
  return record;
}

function encodeBase64Url(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 1) {
    const byte = bytes.at(offset);
    if (byte === undefined) throw new Error("DEVICE_ENROLLMENT_PUBLIC_KEY_ENCODING_FAILED");
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).split("+").join("-").split("/").join("_").replace(/=+$/g, "");
}

function isStartResponse(value: unknown): value is EnrollmentStartResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record["challengeId"] === "string" && typeof record["nonce"] === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(record["nonce"]) && typeof record["proofMessage"] === "string" &&
    record["proofMessage"].length > 0 && typeof record["expiresAt"] === "string";
}

function isFinishResponse(value: unknown): value is EnrollmentFinishResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record["deviceId"] === "string" && record["status"] === "ACTIVE";
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() as unknown; }
  catch { return null; }
}

async function enrollUnderBrowserLock(label?: string): Promise<{ deviceId: string; localStatePersisted: boolean }> {
  const normalizedLabel = label?.trim();
  if (normalizedLabel && normalizedLabel.length > 100) throw new Error("DEVICE_ENROLLMENT_LABEL_INVALID");
  const deviceKey = await getOrCreateDeviceKey();
  const startResponse = await fetch("/api/auth/device-enrollment/start", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json" },
  });
  const startPayload = await readJson(startResponse);
  if (!startResponse.ok || !isStartResponse(startPayload)) throw new Error("DEVICE_ENROLLMENT_START_REJECTED");

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    deviceKey.privateKey,
    new TextEncoder().encode(startPayload.proofMessage),
  );
  if (signature.byteLength !== 64) throw new Error("DEVICE_ENROLLMENT_SIGNATURE_FORMAT_INVALID");

  const finishResponse = await fetch("/api/auth/device-enrollment/finish", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      challengeId: startPayload.challengeId,
      nonce: startPayload.nonce,
      publicKeySpki: encodeBase64Url(deviceKey.publicKeySpki),
      signature: encodeBase64Url(signature),
      ...(normalizedLabel ? { label: normalizedLabel } : {}),
    }),
  });
  const finishPayload = await readJson(finishResponse);
  if (!finishResponse.ok || !isFinishResponse(finishPayload)) throw new Error("DEVICE_ENROLLMENT_FINISH_REJECTED");
  let localStatePersisted = true;
  try {
    await writeStoredDeviceKey({ ...deviceKey, registeredDeviceId: finishPayload.deviceId });
  } catch {
    // The server has already committed the binding. Surface this state to the
    // caller instead of reporting a false enrollment failure.
    localStatePersisted = false;
  }
  return { deviceId: finishPayload.deviceId, localStatePersisted };
}

/**
 * Enroll this browser using a non-extractable WebCrypto P-256 private key.
 * The private CryptoKey is structured-cloned into IndexedDB and is never sent
 * to the server; only its public SPKI and one-time signature are transmitted.
 * Web Locks serialize enrollment across tabs in the same browser profile.
 */
export async function enrollCurrentBrowserDevice(label?: string): Promise<{ deviceId: string; localStatePersisted: boolean }> {
  assertBrowserCapabilities();
  return navigator.locks.request(LOCK_NAME, { mode: "exclusive" }, () => enrollUnderBrowserLock(label));
}
