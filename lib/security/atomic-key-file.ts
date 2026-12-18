import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, rename, unlink } from "node:fs/promises";
import path from "node:path";

const MAX_KEY_FILE_BYTES = 64 * 1024;

export type AtomicKeyFileReplacement = {
  /** SHA-256 of the exact bytes currently stored in the target file. */
  expectedSha256: string;
  /** Complete replacement document. Callers are responsible for schema validation. */
  content: string | Uint8Array;
};

export type AtomicKeyFileReplacementResult = {
  sha256: string;
  byteLength: number;
};

/**
 * Replaces an existing protected key file without following symlinks.
 *
 * Writers using this module are serialized by an exclusive lock file in the
 * same owner-only directory. The expected digest is checked after acquiring
 * that lock, immediately before rename. This is a cooperative-writer CAS:
 * callers must not modify the key file outside this module.
 */
export async function replaceKeyFileAtomically(
  filePath: string,
  replacement: AtomicKeyFileReplacement,
): Promise<AtomicKeyFileReplacementResult> {
  if (!path.isAbsolute(filePath) || path.resolve(filePath) !== filePath) {
    throw new Error("Key file path must be a normalized absolute path");
  }
  if (!/^[a-f0-9]{64}$/.test(replacement.expectedSha256)) {
    throw new Error("Expected key file SHA-256 must be a lowercase hexadecimal digest");
  }

  const uid = await validateProtectedKeyFilePath(filePath);
  const directory = path.dirname(filePath);
  if (constants.O_NOFOLLOW === undefined) {
    throw new Error("The current platform does not support safe no-follow key file access");
  }

  const targetName = path.basename(filePath);
  const lockPath = path.join(directory, `.${targetName}.lock`);
  const temporaryPath = path.join(directory, `.${targetName}.${randomUUID()}.tmp`);
  let lockHandle: Awaited<ReturnType<typeof open>> | undefined;
  let temporaryHandle: Awaited<ReturnType<typeof open>> | undefined;
  let temporaryExists = false;
  let nextBytes: Buffer | undefined;
  // Once rename succeeds but directory fsync fails, preserve the lock. The
  // caller must reconcile durability before any subsequent writer is allowed.
  let preserveLockForRecovery = false;

  try {
    try {
      lockHandle = await open(
        lockPath,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600,
      );
    } catch (error) {
      if (isAlreadyExists(error)) {
        throw new Error("Another key file update is in progress; refusing concurrent replacement");
      }
      throw error;
    }

    const lockStat = await lockHandle.stat();
    if (!lockStat.isFile() || lockStat.uid !== uid || (lockStat.mode & 0o077) !== 0) {
      throw new Error("Key file update lock has unsafe ownership or permissions");
    }
    await lockHandle.writeFile(`pid=${process.pid}\n`);
    await lockHandle.sync();

    const currentBytes = await readProtectedTarget(filePath, uid);
    try {
      const currentSha256 = sha256(currentBytes);
      if (currentSha256 !== replacement.expectedSha256) {
        throw new Error("Key file changed since it was read; refusing to overwrite a newer version");
      }
    } finally {
      currentBytes.fill(0);
    }

    nextBytes = Buffer.from(replacement.content);
    if (nextBytes.length === 0 || nextBytes.length > MAX_KEY_FILE_BYTES) {
      throw new Error("Replacement key file must contain between 1 byte and 64 KiB");
    }

    temporaryHandle = await open(
      temporaryPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    );
    temporaryExists = true;
    await temporaryHandle.writeFile(nextBytes);
    await temporaryHandle.sync();
    const temporaryStat = await temporaryHandle.stat();
    if (
      !temporaryStat.isFile() ||
      temporaryStat.uid !== uid ||
      (temporaryStat.mode & 0o777) !== 0o600
    ) {
      throw new Error("Temporary key file did not retain the required 0600 permissions");
    }
    await temporaryHandle.close();
    temporaryHandle = undefined;

    // Re-read under the cooperative lock so a stale caller cannot replace a
    // file changed by another module writer while the temporary file was built.
    const latestBytes = await readProtectedTarget(filePath, uid);
    try {
      if (sha256(latestBytes) !== replacement.expectedSha256) {
        throw new Error("Key file changed before atomic replacement; refusing to overwrite it");
      }
    } finally {
      latestBytes.fill(0);
    }

    await rename(temporaryPath, filePath);
    temporaryExists = false;

    try {
      const directoryHandle = await open(directory, constants.O_RDONLY);
      try {
        await directoryHandle.sync();
      } finally {
        await directoryHandle.close();
      }
    } catch {
      // rename has happened, so rollback would risk destroying the only valid
      // copy. Report an explicit uncertain-durability failure to the caller.
      const error = new Error(
        "Key file replacement is visible, but parent directory fsync failed; keep writes disabled and inspect the file",
      );
      Object.assign(error, { replacementVisible: true });
      preserveLockForRecovery = true;
      throw error;
    }

    return { sha256: sha256(nextBytes), byteLength: nextBytes.length };
  } finally {
    nextBytes?.fill(0);
    if (temporaryHandle) {
      await temporaryHandle.close().catch(() => undefined);
    }
    if (temporaryExists) {
      await unlink(temporaryPath).catch(() => undefined);
    }
    if (lockHandle) {
      await lockHandle.close().catch(() => undefined);
      if (!preserveLockForRecovery) {
        await unlink(lockPath).catch(() => undefined);
      }
    }
  }
}


/** Returns the digest used as the compare-and-swap token for a replacement. */
export async function getKeyFileSha256(filePath: string): Promise<string> {
  const uid = await validateProtectedKeyFilePath(filePath);
  const bytes = await readProtectedTarget(filePath, uid);
  try {
    return sha256(bytes);
  } finally {
    bytes.fill(0);
  }
}

async function validateProtectedKeyFilePath(filePath: string): Promise<number> {
  if (!path.isAbsolute(filePath) || path.resolve(filePath) !== filePath) {
    throw new Error("Key file path must be a normalized absolute path");
  }
  const uid = getCurrentUid();
  const directory = path.dirname(filePath);
  const resolvedDirectory = await realpath(directory);
  if (resolvedDirectory !== directory) {
    throw new Error("Key directory path must not contain symbolic links");
  }
  const projectRoot = await realpath(process.cwd());
  const relativeToProject = path.relative(projectRoot, filePath);
  if (
    relativeToProject === "" ||
    (!relativeToProject.startsWith(".." + path.sep) &&
      relativeToProject !== ".." &&
      !path.isAbsolute(relativeToProject))
  ) {
    throw new Error("Key file must be stored outside the project directory");
  }
  const directoryStat = await lstat(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
    throw new Error("Key directory must be a real directory, not a symlink");
  }
  if (directoryStat.uid !== uid) {
    throw new Error("Key directory must be owned by the current application account");
  }
  if ((directoryStat.mode & 0o077) !== 0) {
    throw new Error("Key directory permissions are too broad; expected 0700 or stricter");
  }
  if (constants.O_NOFOLLOW === undefined) {
    throw new Error("The current platform does not support safe no-follow key file access");
  }
  return uid;
}

async function readProtectedTarget(filePath: string, uid: number): Promise<Buffer> {
  const handle = await open(
    filePath,
    constants.O_RDONLY | constants.O_NOFOLLOW | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error("Key file must be a regular file, not a symlink");
    if (stat.uid !== uid) throw new Error("Key file must be owned by the current application account");
    if ((stat.mode & 0o077) !== 0) {
      throw new Error("Key file permissions are too broad; expected 0600 or stricter");
    }
    if (stat.size > MAX_KEY_FILE_BYTES) throw new Error("Key file exceeds the 64 KiB size limit");

    const chunks: Buffer[] = [];
    let total = 0;
    const buffer = Buffer.alloc(8192);
    try {
      while (true) {
        const remaining = MAX_KEY_FILE_BYTES + 1 - total;
        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, remaining), null);
        if (bytesRead === 0) break;
        total += bytesRead;
        if (total > MAX_KEY_FILE_BYTES) throw new Error("Key file exceeds the 64 KiB size limit");
        chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
      }
      return Buffer.concat(chunks, total);
    } finally {
      buffer.fill(0);
      for (const chunk of chunks) chunk.fill(0);
    }
  } finally {
    await handle.close();
  }
}

function getCurrentUid(): number {
  if (typeof process.getuid !== "function" || typeof process.geteuid !== "function") {
    throw new Error("Atomic key file updates require POSIX ownership metadata support");
  }
  const uid = process.geteuid();
  if (uid === 0) throw new Error("Atomic key file updates must not run with effective root privileges");
  if (process.getuid() !== uid) {
    throw new Error("Atomic key file updates do not support mismatched real and effective user IDs");
  }
  return uid;
}

function sha256(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as NodeJS.ErrnoException).code === "EEXIST";
}
