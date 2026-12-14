import assert from "node:assert/strict";
import { mkdtemp, chmod, writeFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { test } from "node:test";
import { FileKeyProvider } from "../lib/security/file-key-provider";

test("FileKeyProvider wraps and unwraps a DEK with authenticated context", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "carve-time-keys-"));
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    const signingPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const signingPrivateKeyPem = signingPair.privateKey.export({ type: "pkcs8", format: "pem" }).toString("utf8");
    await writeFile(keyFile, JSON.stringify({
      version: 1,
      activeKekId: "kek-v1",
      keys: [
        {
          keyId: "kek-v1",
          purpose: "KEK",
          algorithm: "AES-256-GCM",
          material: randomBytes(32).toString("base64"),
        },
        {
          keyId: "server-signing-v1",
          purpose: "SERVER_SIGNING",
          algorithm: "ECDSA_P256_PEM",
          material: Buffer.from(signingPrivateKeyPem, "utf8").toString("base64"),
        },
      ],
    }), { mode: 0o600 });
    const provider = await FileKeyProvider.create(keyFile);
    const dek = randomBytes(32);
    const wrapped = await provider.wrapDek(dek, "user:123:opaque-record");
    assert.deepEqual(await provider.unwrapDek(wrapped, "user:123:opaque-record"), dek);
    await assert.rejects(
      () => provider.unwrapDek(wrapped, "user:456:opaque-record"),
    );
    assert.deepEqual(await provider.healthCheck(), { ok: true, provider: "file" });
    assert.match((await provider.getKey("SERVER_SIGNING", "server-signing-v1")).material.toString(), /BEGIN PRIVATE KEY/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects permissive key file permissions", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "carve-time-keys-"));
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, JSON.stringify({
      version: 1,
      activeKekId: "kek-v1",
      keys: [{
        keyId: "kek-v1",
        purpose: "KEK",
        algorithm: "AES-256-GCM",
        material: randomBytes(32).toString("base64"),
      }],
    }), { mode: 0o644 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /permissions are too broad/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects a missing active KEK", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "carve-time-keys-"));
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, JSON.stringify({ version: 1, activeKekId: "missing", keys: [] }), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /format is invalid|Active KEK is missing/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("FileKeyProvider rejects a key file symlink", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "carve-time-keys-"));
  try {
    await chmod(directory, 0o700);
    const realFile = path.join(directory, "real-keys.json");
    const linkedFile = path.join(directory, "keys.json");
    await writeFile(realFile, JSON.stringify({
      version: 1,
      activeKekId: "kek-v1",
      keys: [{
        keyId: "kek-v1",
        purpose: "KEK",
        algorithm: "AES-256-GCM",
        material: randomBytes(32).toString("base64"),
      }],
    }), { mode: 0o600 });
    await symlink(realFile, linkedFile);
    await assert.rejects(() => FileKeyProvider.create(linkedFile), /ELOOP|symbolic link/i);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
