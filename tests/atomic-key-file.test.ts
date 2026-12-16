import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmod, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getKeyFileSha256, replaceKeyFileAtomically } from "../lib/security/atomic-key-file";

async function makeProtectedDirectory() {
  const created = await mkdtemp(path.join(os.tmpdir(), "carve-time-atomic-key-"));
  const directory = await realpath(created);
  await chmod(directory, 0o700);
  return directory;
}

function digest(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

test("atomic key file replacement writes a 0600 file and returns its digest", async () => {
  const directory = await makeProtectedDirectory();
  try {
    const filePath = path.join(directory, "keys.json");
    const original = Buffer.from('{"version":1,"activeKekId":"kek-v1","keys":[]}');
    const replacement = '{"version":1,"activeKekId":"kek-v2","keys":[]}';
    await writeFile(filePath, original, { mode: 0o600 });

    assert.equal(await getKeyFileSha256(filePath), digest(original));
    const result = await replaceKeyFileAtomically(filePath, {
      expectedSha256: await getKeyFileSha256(filePath),
      content: replacement,
    });

    assert.equal(await readFile(filePath, "utf8"), replacement);
    assert.equal(result.sha256, digest(replacement));
    assert.equal(result.byteLength, Buffer.byteLength(replacement));
    assert.equal((await lstat(filePath)).mode & 0o777, 0o600);
    assert.deepEqual((await readdir(directory)).sort(), ["keys.json"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("atomic key file replacement rejects a stale expected digest without changing the file", async () => {
  const directory = await makeProtectedDirectory();
  try {
    const filePath = path.join(directory, "keys.json");
    const current = '{"version":1,"activeKekId":"kek-v2","keys":[]}';
    await writeFile(filePath, current, { mode: 0o600 });

    await assert.rejects(
      () => replaceKeyFileAtomically(filePath, {
        expectedSha256: digest("stale contents"),
        content: '{"version":1,"activeKekId":"kek-v3","keys":[]}',
      }),
      /changed since it was read/,
    );
    assert.equal(await readFile(filePath, "utf8"), current);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("atomic key file replacement rejects a target symlink without touching its destination", async () => {
  const directory = await makeProtectedDirectory();
  try {
    const realFile = path.join(directory, "real-keys.json");
    const linkFile = path.join(directory, "keys.json");
    const original = '{"secret":"fixture-only"}';
    await writeFile(realFile, original, { mode: 0o600 });
    await symlink(realFile, linkFile);

    await assert.rejects(
      () => replaceKeyFileAtomically(linkFile, {
        expectedSha256: digest(original),
        content: '{"secret":"replacement"}',
      }),
      /ELOOP|symbolic link/i,
    );
    assert.equal(await readFile(realFile, "utf8"), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("atomic key file replacement rejects a symlinked parent directory", async () => {
  const parent = await makeProtectedDirectory();
  const realDirectory = path.join(parent, "real");
  const linkedDirectory = path.join(parent, "linked");
  try {
    await mkdir(realDirectory, { mode: 0o700 });
    await chmod(realDirectory, 0o700);
    const original = '{"fixture":true}';
    await writeFile(path.join(realDirectory, "keys.json"), original, { mode: 0o600 });
    await symlink(realDirectory, linkedDirectory, "dir");

    await assert.rejects(
      () => replaceKeyFileAtomically(path.join(linkedDirectory, "keys.json"), {
        expectedSha256: digest(original),
        content: '{"fixture":false}',
      }),
      /directory path must not contain symbolic links/i,
    );
    assert.equal(await readFile(path.join(realDirectory, "keys.json"), "utf8"), original);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("concurrent atomic replacements allow only one writer for the same snapshot", async () => {
  const directory = await makeProtectedDirectory();
  try {
    const filePath = path.join(directory, "keys.json");
    const original = '{"fixture":"original"}';
    const firstReplacement = '{"fixture":"first"}';
    const secondReplacement = '{"fixture":"second"}';
    await writeFile(filePath, original, { mode: 0o600 });
    const expectedSha256 = await getKeyFileSha256(filePath);

    const results = await Promise.allSettled([
      replaceKeyFileAtomically(filePath, { expectedSha256, content: firstReplacement }),
      replaceKeyFileAtomically(filePath, { expectedSha256, content: secondReplacement }),
    ]);

    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
    assert.ok([firstReplacement, secondReplacement].includes(await readFile(filePath, "utf8")));
    assert.deepEqual((await readdir(directory)).sort(), ["keys.json"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("directory fsync failure leaves the visible replacement and preserves the writer lock", async (t) => {
  const directory = await makeProtectedDirectory();
  let directoryHandle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const filePath = path.join(directory, "keys.json");
    const original = '{"fixture":"before"}';
    const replacement = '{"fixture":"after"}';
    await writeFile(filePath, original, { mode: 0o600 });
    const expectedSha256 = await getKeyFileSha256(filePath);

    // Patch FileHandle.sync only for this test. Regular-file fsync calls still
    // reach the original implementation; only the parent-directory fsync fails.
    directoryHandle = await open(directory, "r");
    type SyncHandle = Awaited<ReturnType<typeof open>>;
    const fileHandlePrototype = Object.getPrototypeOf(directoryHandle) as {
      sync: (this: SyncHandle) => Promise<void>;
    };
    const originalSync = fileHandlePrototype.sync;
    t.mock.method(fileHandlePrototype, "sync", async function (this: SyncHandle) {
      if ((await this.stat()).isDirectory()) {
        throw new Error("injected parent directory fsync failure");
      }
      return originalSync.call(this);
    });

    await assert.rejects(
      () => replaceKeyFileAtomically(filePath, { expectedSha256, content: replacement }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /replacement is visible, but parent directory fsync failed/);
        assert.equal((error as Error & { replacementVisible?: boolean }).replacementVisible, true);
        return true;
      },
    );

    assert.equal(await readFile(filePath, "utf8"), replacement);
    assert.deepEqual((await readdir(directory)).sort(), [".keys.json.lock", "keys.json"]);
    assert.match(await readFile(path.join(directory, ".keys.json.lock"), "utf8"), /^pid=\d+\n$/);

    // The retained lock is the fail-closed barrier: a later writer cannot
    // proceed until an operator completes the documented recovery procedure.
    await assert.rejects(
      () => replaceKeyFileAtomically(filePath, {
        expectedSha256: digest(replacement),
        content: '{"fixture":"third"}',
      }),
      /Another key file update is in progress/,
    );
  } finally {
    await directoryHandle?.close().catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
  }
});

test("atomic key file replacement refuses an existing writer lock", async () => {
  const directory = await makeProtectedDirectory();
  try {
    const filePath = path.join(directory, "keys.json");
    const original = '{"fixture":true}';
    await writeFile(filePath, original, { mode: 0o600 });
    await writeFile(path.join(directory, ".keys.json.lock"), "pid=other\n", { mode: 0o600 });

    await assert.rejects(
      () => replaceKeyFileAtomically(filePath, {
        expectedSha256: digest(original),
        content: '{"fixture":false}',
      }),
      /Another key file update is in progress/,
    );
    assert.equal(await readFile(filePath, "utf8"), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
