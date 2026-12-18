#!/usr/bin/env node
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, unlink } from "node:fs/promises";
import path from "node:path";

const target = process.argv[2];
if (!target || !path.isAbsolute(target) || path.resolve(target) !== target) {
  console.error("Usage: pnpm auth:keys:init /absolute/path/to/keys.json (normalized path required)");
  process.exit(2);
}
if (typeof process.getuid !== "function" || typeof process.geteuid !== "function") {
  throw new Error("Key initialization requires POSIX ownership metadata support");
}
if (process.geteuid() === 0) {
  throw new Error("Run key initialization as the dedicated non-root application service account");
}
if (process.getuid() !== process.geteuid()) {
  throw new Error("Key initialization does not support mismatched real and effective user IDs");
}
if (constants.O_NOFOLLOW === undefined) {
  throw new Error("The current platform does not support safe no-follow file creation");
}

const directory = path.dirname(target);
const resolvedDirectory = await realpath(directory);
if (resolvedDirectory !== directory) {
  throw new Error("Key directory path must not contain symbolic links");
}
const directoryStat = await lstat(directory);
if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
  throw new Error("Key directory must be a real directory, not a symlink");
}
if (directoryStat.uid !== process.geteuid()) {
  throw new Error("Key directory must be owned by the application service account");
}
if ((directoryStat.mode & 0o077) !== 0) {
  throw new Error("Key directory permissions are too broad; expected 0700 or stricter");
}

const signingPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const signingPrivateKeyPem = signingPair.privateKey.export({ type: "pkcs8", format: "pem" }).toString("utf8");
const payload = {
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
};

let handle: Awaited<ReturnType<typeof open>>;
try {
  handle = await open(
    target,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
} catch (error) {
  if (error instanceof Error && "code" in error && error.code === "EEXIST") {
    console.error(`Authentication key file already exists at ${target}; refusing to overwrite it.`);
    process.exit(1);
  }
  throw error;
}

try {
  const fileStat = await handle.stat();
  if (!fileStat.isFile() || fileStat.uid !== process.geteuid() || (fileStat.mode & 0o077) !== 0) {
    throw new Error("Created key file does not have the expected owner and restrictive permissions");
  }
  await handle.writeFile(JSON.stringify(payload, null, 2) + "\n", "utf8");
  await handle.sync();
} catch (error) {
  await handle.close();
  await unlink(target).catch(() => undefined);
  throw error;
}
await handle.close();

const directoryHandle = await open(directory, constants.O_RDONLY);
try {
  await directoryHandle.sync();
} finally {
  await directoryHandle.close();
}

console.log(`Created a new authentication key file at ${target}. Back it up securely before deploying; this command never overwrites an existing file.`);
