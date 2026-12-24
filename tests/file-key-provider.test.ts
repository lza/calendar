import assert from "node:assert/strict";
import { mkdtemp, mkdir, chmod, writeFile, rm, symlink, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { test } from "node:test";
import { FileKeyProvider } from "../lib/security/file-key-provider";

async function makeCanonicalTempDir(prefix: string) {
  const temporaryPath = await mkdtemp(path.join(os.tmpdir(), prefix));
  return realpath(temporaryPath);
}

async function assertUnwrapEquals(
  provider: FileKeyProvider,
  envelope: Awaited<ReturnType<FileKeyProvider["wrapDek"]>>,
  context: string,
  expected: Buffer,
) {
  const plaintext = await provider.unwrapDek(envelope, context);
  try {
    assert.deepEqual(plaintext, expected);
  } finally {
    plaintext.fill(0);
  }
}

function keyFileContent() {
  const signingPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const signingPrivateKeyPem = signingPair.privateKey.export({ type: "pkcs8", format: "pem" }).toString("utf8");
  return JSON.stringify({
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
      {
        keyId: "opaque-ristretto255-dummy-v1",
        purpose: "OPAQUE_DUMMY_RECORD",
        algorithm: "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1",
        material: Buffer.from("ZmFrZV9vcGFxdWVfcmVjb3Jk", "utf8").toString("base64"),
      },
    ],
  });
}

test("FileKeyProvider wraps and unwraps a DEK with authenticated context", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, keyFileContent(), { mode: 0o600 });
    const provider = await FileKeyProvider.create(keyFile);
    const dek = randomBytes(32);
    const wrapped = await provider.wrapDek(dek, "user:123:opaque-record");
    await assertUnwrapEquals(provider, wrapped, "user:123:opaque-record", dek);

    // getKey returns an independently owned copy: caller cleanup must not
    // corrupt the provider's retained key material.
    const copiedKey = await provider.getKey("KEK");
    copiedKey.material.fill(0);
    const wrappedAfterCopyCleanup = await provider.wrapDek(dek, "user:123:opaque-record");
    await assertUnwrapEquals(provider, wrappedAfterCopyCleanup, "user:123:opaque-record", dek);
    await assert.rejects(
      () => provider.unwrapDek(wrapped, "user:456:opaque-record"),
    );
    const tamperedTag = {
      ...wrapped,
      tag: (wrapped.tag[0] === "A" ? "B" : "A") + wrapped.tag.slice(1),
    };
    await assert.rejects(
      () => provider.unwrapDek(tamperedTag, "user:123:opaque-record"),
    );
    assert.deepEqual(await provider.healthCheck(), { ok: true, provider: "file" });
    const signingKey = await provider.getKey("SERVER_SIGNING", "server-signing-v1");
    try {
      assert.match(signingKey.material.toString(), /BEGIN PRIVATE KEY/);
    } finally {
      signingKey.material.fill(0);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects later invalid key material after decoding earlier entries", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    const content = JSON.parse(keyFileContent()) as {
      version: number;
      activeKekId: string;
      keys: Array<{ keyId: string; purpose: string; algorithm: string; material: string }>;
    };

    // The valid KEK is decoded and retained temporarily before the later
    // signing-key validation fails. Initialization must reject the whole file.
    requiredAt(content.keys, 1).material = Buffer.from("not a private key", "utf8").toString("base64");
    await writeFile(keyFile, JSON.stringify(content), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile));

    // Invalid canonical Base64 is rejected by the decoder itself.
    requiredAt(content.keys, 1).material = "%%%";
    await writeFile(keyFile, JSON.stringify(content), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /invalid base64 key material/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider exposes a metadata-only key inventory and active KEK id", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, keyFileContent(), { mode: 0o600 });
    const provider = await FileKeyProvider.create(keyFile);
    assert.equal(await provider.getActiveKekId(), "kek-v1");
    const inventory = await provider.listKeys();
    assert.deepEqual(inventory, [
      { keyId: "kek-v1", purpose: "KEK", algorithm: "AES-256-GCM" },
      { keyId: "server-signing-v1", purpose: "SERVER_SIGNING", algorithm: "ECDSA_P256_PEM" },
      { keyId: "opaque-ristretto255-dummy-v1", purpose: "OPAQUE_DUMMY_RECORD", algorithm: "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1" },
    ]);
    assert.equal("material" in requiredAt(inventory, 0), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects an OPAQUE dummy record with an unexpected algorithm", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    const content = JSON.parse(keyFileContent()) as {
      version: number;
      activeKekId: string;
      keys: Array<{ keyId: string; purpose: string; algorithm: string; material: string }>;
    };
    content.keys.find((entry) => entry.purpose === "OPAQUE_DUMMY_RECORD")!.algorithm = "OPAQUE_P256_DUMMY_RECORD_V1";
    await writeFile(keyFile, JSON.stringify(content), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /dummy credential record has an invalid Ristretto255 format/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects permissive key file permissions", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    // Explicit chmod is required because the caller's umask may remove
    // group/other permission bits from writeFile's requested mode.
    await writeFile(keyFile, keyFileContent(), { mode: 0o644 });
    await chmod(keyFile, 0o644);
    await assert.rejects(() => FileKeyProvider.create(keyFile), /permissions are too broad/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects a missing active KEK", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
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
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const realFile = path.join(directory, "real-keys.json");
    const linkedFile = path.join(directory, "keys.json");
    await writeFile(realFile, keyFileContent(), { mode: 0o600 });
    await symlink(realFile, linkedFile);
    await assert.rejects(() => FileKeyProvider.create(linkedFile), /ELOOP|symbolic link/i);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects a directory path containing a symbolic link", async () => {
  const parent = await makeCanonicalTempDir("carve-time-key-parent-");
  const realDirectory = path.join(parent, "real");
  const linkedDirectory = path.join(parent, "linked");
  try {
    await mkdir(realDirectory, { mode: 0o700 });
    await chmod(realDirectory, 0o700);
    await writeFile(path.join(realDirectory, "keys.json"), keyFileContent(), { mode: 0o600 });
    await symlink(realDirectory, linkedDirectory, "dir");
    await assert.rejects(
      () => FileKeyProvider.create(path.join(linkedDirectory, "keys.json")),
      /directory path must not contain symbolic links/i,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("FileKeyProvider rejects permissive key directory permissions", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o755);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, keyFileContent(), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /directory permissions are too broad/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FileKeyProvider enforces the key file byte limit", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    await writeFile(keyFile, Buffer.alloc(64 * 1024 + 1, 0x20), { mode: 0o600 });
    await assert.rejects(() => FileKeyProvider.create(keyFile), /64 KiB size limit/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("FileKeyProvider keeps old KEKs available for unwrap after active KEK rotation", async () => {
  const directory = await makeCanonicalTempDir("carve-time-keys-");
  try {
    await chmod(directory, 0o700);
    const keyFile = path.join(directory, "keys.json");
    const oldKek = randomBytes(32);
    const newKek = randomBytes(32);
    const initialContent = JSON.parse(keyFileContent()) as {
      version: number;
      activeKekId: string;
      keys: Array<{ keyId: string; purpose: string; algorithm: string; material: string }>;
    };
    requiredAt(initialContent.keys, 0).material = oldKek.toString("base64");
    await writeFile(keyFile, JSON.stringify(initialContent), { mode: 0o600 });

    const oldProvider = await FileKeyProvider.create(keyFile);
    const dek = randomBytes(32);
    const oldEnvelope = await oldProvider.wrapDek(dek, "tenant:alpha:dek");

    // Simulate a key-file rotation: retain the old KEK for reads, add a new
    // KEK for writes, and switch only the active key id.
    const rotatedContent = {
      ...initialContent,
      activeKekId: "kek-v2",
      keys: [
        ...initialContent.keys,
        {
          keyId: "kek-v2",
          purpose: "KEK",
          algorithm: "AES-256-GCM",
          material: newKek.toString("base64"),
        },
      ],
    };
    await writeFile(keyFile, JSON.stringify(rotatedContent), { mode: 0o600 });

    const rotatedProvider = await FileKeyProvider.create(keyFile);
    const newEnvelope = await rotatedProvider.wrapDek(dek, "tenant:alpha:dek");

    assert.equal(oldEnvelope.keyId, "kek-v1");
    assert.equal(newEnvelope.keyId, "kek-v2");
    await assertUnwrapEquals(rotatedProvider, oldEnvelope, "tenant:alpha:dek", dek);
    await assertUnwrapEquals(rotatedProvider, newEnvelope, "tenant:alpha:dek", dek);

    const retiredContent = {
      ...rotatedContent,
      keys: rotatedContent.keys.filter((entry) => entry.keyId !== "kek-v1"),
    };
    await writeFile(keyFile, JSON.stringify(retiredContent), { mode: 0o600 });
    const withoutOldKek = await FileKeyProvider.create(keyFile);
    await assert.rejects(
      () => withoutOldKek.unwrapDek(oldEnvelope, "tenant:alpha:dek"),
      /Key not found for purpose KEK/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
