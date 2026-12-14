const DB_NAME = "carve-time-opaque-poc";
const STORE_NAME = "devices";
const DEVICE_KEY_ID = "local-device";

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

async function openDatabase() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) {
      request.result.createObjectStore(STORE_NAME);
    }
  };
  return requestResult(request);
}

export async function createAndStoreDeviceIdentity() {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );

  if (keyPair.privateKey.extractable) {
    throw new Error("Device private key must be non-extractable");
  }

  const publicKeySpki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  const db = await openDatabase();
  const transaction = db.transaction(STORE_NAME, "readwrite");
  transaction.objectStore(STORE_NAME).put({
    privateKey: keyPair.privateKey,
    publicKeySpki,
    createdAt: new Date().toISOString(),
  }, DEVICE_KEY_ID);

  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB write failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB write aborted"));
  });
  db.close();

  return { publicKeySpki, privateKeyExtractable: keyPair.privateKey.extractable };
}

export async function loadDeviceIdentity() {
  const db = await openDatabase();
  const transaction = db.transaction(STORE_NAME, "readonly");
  const result = await requestResult(transaction.objectStore(STORE_NAME).get(DEVICE_KEY_ID));
  db.close();
  return result ?? null;
}

export async function signDeviceChallenge(challenge) {
  const identity = await loadDeviceIdentity();
  if (!identity?.privateKey) {
    throw new Error("No device identity found; create or enroll this device first");
  }
  if (identity.privateKey.extractable) {
    throw new Error("Stored device private key is unexpectedly extractable");
  }

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    identity.privateKey,
    new TextEncoder().encode(challenge),
  );

  const publicKey = await crypto.subtle.importKey(
    "spki",
    identity.publicKeySpki,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const verified = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    signature,
    new TextEncoder().encode(challenge),
  );

  if (!verified) throw new Error("Local device signature verification failed");
  return {
    signature: toBase64Url(new Uint8Array(signature)),
    publicKeySpki: toBase64Url(new Uint8Array(identity.publicKeySpki)),
    verified,
    privateKeyExtractable: identity.privateKey.extractable,
  };
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
