import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("auth key initialization refuses to overwrite an existing file with a concise error", async () => {
  const temporaryPath = await mkdtemp(path.join(os.tmpdir(), "carve-time-auth-key-init-"));
  const directory = await realpath(temporaryPath);
  const keyFile = path.join(directory, "keys.json");
  const originalContent = "preserve-existing-key-material\n";

  try {
    await chmod(directory, 0o700);
    await writeFile(keyFile, originalContent, { mode: 0o600 });

    const scriptPath = path.resolve(process.cwd(), "scripts/init-auth-key-file.ts");
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", scriptPath, keyFile],
      { cwd: process.cwd(), encoding: "utf8" },
    );

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Authentication key file already exists/);
    assert.doesNotMatch(result.stderr, /node:internal\/fs\/promises|Error: EEXIST| at async /);
    assert.equal(await readFile(keyFile, "utf8"), originalContent);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
