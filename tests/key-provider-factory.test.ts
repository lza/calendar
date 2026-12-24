import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getKeyProvider } from "../lib/security/key-provider-factory";

function keyFileContent(keyId: string) {
  return JSON.stringify({
    version: 1,
    activeKekId: keyId,
    keys: [{
      keyId,
      purpose: "KEK",
      algorithm: "AES-256-GCM",
      material: randomBytes(32).toString("base64"),
    }],
  });
}

test("key provider factory requires process restart when AUTH_KEY_FILE changes", async () => {
  const originalEnv = process.env.AUTH_KEY_FILE;
  // macOS commonly exposes /var via a symlink to /private/var. FileKeyProvider
  // intentionally rejects non-canonical paths, so test using each directory's
  // resolved physical path rather than weakening the production path checks.
  const firstDirectory = await realpath(await mkdtemp(path.join(os.tmpdir(), "carve-key-factory-a-")));
  const secondDirectory = await realpath(await mkdtemp(path.join(os.tmpdir(), "carve-key-factory-b-")));
  const firstPath = path.join(firstDirectory, "keys.json");
  const secondPath = path.join(secondDirectory, "keys.json");
  try {
    await chmod(firstDirectory, 0o700);
    await chmod(secondDirectory, 0o700);
    await writeFile(firstPath, keyFileContent("factory-a"), { mode: 0o600 });
    await writeFile(secondPath, keyFileContent("factory-b"), { mode: 0o600 });

    process.env.AUTH_KEY_FILE = firstPath;
    const provider = await getKeyProvider();
    assert.deepEqual(await provider.getActiveKekId(), "factory-a");

    process.env.AUTH_KEY_FILE = secondPath;
    assert.throws(
      () => getKeyProvider(),
      /AUTH_KEY_FILE changed after the key provider was initialized; restart the process/,
    );
    assert.deepEqual(await provider.getActiveKekId(), "factory-a");
  } finally {
    if (originalEnv === undefined) delete process.env.AUTH_KEY_FILE;
    else process.env.AUTH_KEY_FILE = originalEnv;
    await rm(firstDirectory, { recursive: true, force: true });
    await rm(secondDirectory, { recursive: true, force: true });
  }
});
