import { createDecipheriv, createCipheriv, createPrivateKey, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { KeyDescriptor, KeyMaterial, KeyProvider, KeyPurpose, WrappedKey } from "./key-provider";

const MAX_KEY_FILE_BYTES = 64 * 1024;
const keyEntrySchema = z.object({
  keyId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  purpose: z.enum(["KEK", "OPAQUE_SERVER_SETUP", "OPAQUE_DUMMY_RECORD", "SERVER_SIGNING"]),
  algorithm: z.string().min(1).max(80),
  material: z.string().min(1),
}).strict();

const keyFileSchema = z.object({
  version: z.literal(1),
  activeKekId: z.string().min(1).max(80),
  keys: z.array(keyEntrySchema).min(1),
}).strict();

function decodeMaterial(value: string) {
  const decoded = Buffer.from(value, "base64");
  if (decoded.length === 0 || decoded.toString("base64") !== value) {
    decoded.fill(0);
    throw new Error("Key file contains invalid base64 key material");
  }
  return decoded;
}

function aad(context: string, keyId: string) {
  if (!context || context.length > 512) throw new Error("Invalid key wrapping context");
  return Buffer.from(`carve-time:key-wrap:v1:${keyId}:${context}`, "utf8");
}

function currentUid() {
  if (typeof process.getuid !== "function" || typeof process.geteuid !== "function") {
    throw new Error("FileKeyProvider requires POSIX ownership metadata support");
  }
  const uid = process.geteuid();
  if (uid === 0) throw new Error("FileKeyProvider must not run with effective root privileges");
  if (process.getuid() !== uid) {
    throw new Error("FileKeyProvider does not support processes with mismatched real and effective user IDs");
  }
  return uid;
}

export class FileKeyProvider implements KeyProvider {
  private constructor(
    private readonly filePath: string,
    private readonly entries: Map<string, KeyMaterial>,
    private readonly activeKekId: string,
  ) {}

  static async create(filePath: string): Promise<FileKeyProvider> {
    if (!path.isAbsolute(filePath)) throw new Error("AUTH_KEY_FILE must be an absolute path");
    const resolvedPath = path.resolve(filePath);
    if (resolvedPath !== filePath) throw new Error("AUTH_KEY_FILE must use a normalized absolute path");

    const uid = currentUid();
    const directory = path.dirname(filePath);
    const resolvedDirectory = await realpath(directory);
    // Reject symlinks in any parent component, not just a symlink at the final directory.
    if (resolvedDirectory !== directory) {
      throw new Error("Key directory path must not contain symbolic links");
    }

    const projectRoot = await realpath(process.cwd());
    const relativeToProject = path.relative(projectRoot, path.join(resolvedDirectory, path.basename(filePath)));
    if (relativeToProject === "" || (!relativeToProject.startsWith(".." + path.sep) && relativeToProject !== ".." && !path.isAbsolute(relativeToProject))) {
      throw new Error("Key file must be stored outside the project directory");
    }

    const dirStat = await lstat(directory);
    if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) {
      throw new Error("Key directory must be a real directory, not a symlink");
    }
    if (dirStat.uid !== uid) {
      throw new Error("Key directory must be owned by the application service account");
    }
    if ((dirStat.mode & 0o077) !== 0) {
      throw new Error("Key directory permissions are too broad; expected 0700 or stricter");
    }

    if (constants.O_NOFOLLOW === undefined) {
      throw new Error("The current platform does not support safe no-follow key file access");
    }
    // O_NONBLOCK prevents an unexpected FIFO/device path from blocking before fstat.
    const flags = constants.O_RDONLY | constants.O_NOFOLLOW | (constants.O_NONBLOCK ?? 0);
    const fileHandle = await open(filePath, flags);
    let rawText: string;
    try {
      const fileStat = await fileHandle.stat();
      if (!fileStat.isFile()) throw new Error("Key file must be a regular file, not a symlink");
      if (fileStat.uid !== uid) {
        throw new Error("Key file must be owned by the application service account");
      }
      if (fileStat.size > MAX_KEY_FILE_BYTES) throw new Error("Key file exceeds the 64 KiB size limit");
      if ((fileStat.mode & 0o077) !== 0) {
        throw new Error("Key file permissions are too broad; expected 0600 or stricter");
      }

      // Read with a hard byte limit, even if the file grows after fstat.
      const chunks: Buffer[] = [];
      const readBuffer = Buffer.alloc(8192);
      let totalBytes = 0;
      try {
        while (true) {
          const remaining = MAX_KEY_FILE_BYTES + 1 - totalBytes;
          const { bytesRead } = await fileHandle.read(readBuffer, 0, Math.min(readBuffer.length, remaining), null);
          if (bytesRead === 0) break;
          totalBytes += bytesRead;
          if (totalBytes > MAX_KEY_FILE_BYTES) {
            throw new Error("Key file exceeds the 64 KiB size limit");
          }
          chunks.push(Buffer.from(readBuffer.subarray(0, bytesRead)));
        }
        const rawBytes = Buffer.concat(chunks, totalBytes);
        try {
          rawText = rawBytes.toString("utf8");
        } finally {
          rawBytes.fill(0);
        }
      } finally {
        readBuffer.fill(0);
        for (const chunk of chunks) chunk.fill(0);
      }
    } finally {
      await fileHandle.close();
    }

    const parsed = (() => {
      try {
        return keyFileSchema.safeParse(JSON.parse(rawText));
      } finally {
        // Drop the JavaScript string reference promptly; strings cannot be
        // reliably overwritten in place by the runtime.
        rawText = "";
      }
    })();
    if (!parsed.success) throw new Error("Key file format is invalid");
    const entries = new Map<string, KeyMaterial>();
    let pendingMaterial: Buffer | undefined;
    try {
      for (const item of parsed.data.keys) {
        const id = `${item.purpose}:${item.keyId}`;
        if (entries.has(id)) throw new Error("Duplicate key purpose and key id");
        try {
          pendingMaterial = decodeMaterial(item.material);
        } finally {
          // Release the parsed Base64 string reference after decoding, even
          // when strict Base64 validation rejects it.
          item.material = "";
        }
        if (item.purpose === "KEK" && (item.algorithm !== "AES-256-GCM" || pendingMaterial.length !== 32)) {
          throw new Error("KEK must use AES-256-GCM with exactly 32 bytes");
        }
        if (item.purpose === "OPAQUE_SERVER_SETUP" && (item.algorithm !== "OPAQUE_RISTRETTO255_SETUP_V1" || pendingMaterial.length !== 171)) {
          throw new Error("OPAQUE server setup must use the Ristretto255 setup format");
        }
        if (item.purpose === "OPAQUE_DUMMY_RECORD") {
          const record = pendingMaterial.toString("utf8");
          if (item.algorithm !== "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1" || record.length < 1 || record.length > 32768 || !/^[A-Za-z0-9_-]+$/.test(record)) {
            throw new Error("OPAQUE dummy credential record has an invalid Ristretto255 format");
          }
        }
        if (item.purpose === "SERVER_SIGNING") {
          if (!item.algorithm.includes("PEM")) throw new Error("Server signing key must declare a PEM algorithm");
          const privateKey = createPrivateKey(pendingMaterial);
          if (privateKey.asymmetricKeyType !== "ec" || privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
            throw new Error("Server signing key must be an ECDSA P-256 private key");
          }
        }
        entries.set(id, { keyId: item.keyId, purpose: item.purpose, algorithm: item.algorithm, material: pendingMaterial });
        // Ownership transfers to entries only after every validation for this key succeeds.
        pendingMaterial = undefined;
      }
      const active = entries.get(`KEK:${parsed.data.activeKekId}`);
      if (!active) throw new Error("Active KEK is missing from the key file");
      return new FileKeyProvider(filePath, entries, parsed.data.activeKekId);
    } catch (error) {
      pendingMaterial?.fill(0);
      for (const entry of entries.values()) entry.material.fill(0);
      entries.clear();
      throw error;
    }
  }

  async getKey(purpose: KeyPurpose, keyId?: string): Promise<KeyMaterial> {
    const selected = keyId ?? (purpose === "KEK" ? this.activeKekId : undefined);
    if (!selected) throw new Error(`A key id is required for purpose ${purpose}`);
    const entry = this.entries.get(`${purpose}:${selected}`);
    if (!entry) throw new Error(`Key not found for purpose ${purpose}`);
    return { ...entry, material: Buffer.from(entry.material) };
  }

  async listKeys(): Promise<KeyDescriptor[]> {
    return [...this.entries.values()].map(({ keyId, purpose, algorithm }) => ({ keyId, purpose, algorithm }));
  }

  async getActiveKekId(): Promise<string> {
    return this.activeKekId;
  }

  async wrapDek(dek: Uint8Array, context: string): Promise<WrappedKey> {
    if (dek.byteLength !== 32) throw new Error("DEK must be exactly 32 bytes");
    const key = await this.getKey("KEK");
    try {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key.material, nonce);
      cipher.setAAD(aad(context, key.keyId));
      const ciphertext = Buffer.concat([cipher.update(dek), cipher.final()]);
      return {
        version: 1,
        algorithm: "A256GCM",
        keyId: key.keyId,
        nonce: nonce.toString("base64url"),
        ciphertext: ciphertext.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url"),
      };
    } finally {
      // Best-effort zeroization of the caller-owned key copy on success or failure.
      key.material.fill(0);
    }
  }

  async unwrapDek(envelope: WrappedKey, context: string): Promise<Buffer> {
    if (envelope.version !== 1 || envelope.algorithm !== "A256GCM" ||
        !/^[a-zA-Z0-9._-]{1,80}$/.test(envelope.keyId) ||
        !/^[A-Za-z0-9_-]+$/.test(envelope.nonce) ||
        !/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext) ||
        !/^[A-Za-z0-9_-]+$/.test(envelope.tag)) {
      throw new Error("Unsupported wrapped key envelope");
    }
    const key = await this.getKey("KEK", envelope.keyId);
    try {
      const nonce = Buffer.from(envelope.nonce, "base64url");
      const ciphertext = Buffer.from(envelope.ciphertext, "base64url");
      const tag = Buffer.from(envelope.tag, "base64url");
      try {
        if (nonce.length !== 12 || tag.length !== 16 || ciphertext.length !== 32) {
          throw new Error("Invalid wrapped key envelope");
        }
        const decipher = createDecipheriv("aes-256-gcm", key.material, nonce);
        decipher.setAAD(aad(context, envelope.keyId));
        decipher.setAuthTag(tag);

        // GCM may emit unauthenticated plaintext from update() before final()
        // verifies the authentication tag. Always clear these intermediate
        // plaintext buffers, including when final() rejects the envelope.
        let updateOutput: Buffer | undefined;
        let finalOutput: Buffer | undefined;
        try {
          updateOutput = decipher.update(ciphertext);
          finalOutput = decipher.final();
          return Buffer.concat([updateOutput, finalOutput]);
        } finally {
          updateOutput?.fill(0);
          finalOutput?.fill(0);
        }
      } finally {
        nonce.fill(0);
        ciphertext.fill(0);
        tag.fill(0);
      }
    } finally {
      key.material.fill(0);
    }
  }

  async healthCheck() {
    const key = await this.getKey("KEK");
    key.material.fill(0);
    return { ok: true as const, provider: "file" };
  }

  get sourcePath() {
    return this.filePath;
  }
}
