import { createHash, randomBytes } from "node:crypto";

const RECOVERY_CODE_BYTES = 16;
const RECOVERY_CODE_LENGTH = 26;
const RECOVERY_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const RECOVERY_CODE_DOMAIN = "carve-time:opaque-account-recovery-code:v1:";

/**
 * Encode 128 CSPRNG bits as 26 Crockford Base32 characters.
 * The two high padding bits are always zero, so the first character is 0-7.
 */
function encodeRecoveryCode(bytes: Buffer): string {
  if (bytes.length !== RECOVERY_CODE_BYTES) {
    throw new Error("OPAQUE recovery code entropy must be exactly 128 bits");
  }

  let value = BigInt(`0x${bytes.toString("hex")}`);
  const digits = new Array<string>(RECOVERY_CODE_LENGTH);
  for (let index = RECOVERY_CODE_LENGTH - 1; index >= 0; index -= 1) {
    digits[index] = RECOVERY_CODE_ALPHABET[Number(value & 31n)];
    value >>= 5n;
  }
  if (value !== 0n) throw new Error("OPAQUE recovery code encoding overflow");
  return digits.join("");
}

/** Normalize only the documented presentation separators and letter case. */
function normalizeRecoveryCode(code: string): string {
  if (typeof code !== "string") {
    throw new Error("OPAQUE recovery code must be a string");
  }
  const normalized = code.replaceAll("-", "").toUpperCase();
  if (!new RegExp(`^[0-7][${RECOVERY_CODE_ALPHABET}]{25}import { createHash, randomBytes } from "node:crypto";

const RECOVERY_CODE_BYTES = 16;
const RECOVERY_CODE_LENGTH = 26;
const RECOVERY_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const RECOVERY_CODE_DOMAIN = "carve-time:opaque-account-recovery-code:v1:";

/**
 * Encode 128 CSPRNG bits as 26 Crockford Base32 characters.
 * The two high padding bits are always zero, so the first character is 0-7.
 */
function encodeRecoveryCode(bytes: Buffer): string {
  if (bytes.length !== RECOVERY_CODE_BYTES) {
    throw new Error("OPAQUE recovery code entropy must be exactly 128 bits");
  }

  let value = BigInt(`0x${bytes.toString("hex")}`);
  const digits = new Array<string>(RECOVERY_CODE_LENGTH);
  for (let index = RECOVERY_CODE_LENGTH - 1; index >= 0; index -= 1) {
    digits[index] = RECOVERY_CODE_ALPHABET[Number(value & 31n)];
    value >>= 5n;
  }
  if (value !== 0n) throw new Error("OPAQUE recovery code encoding overflow");
  return digits.join("");
}

/** Normalize only the documented presentation separators and letter case. */
function normalizeRecoveryCode(code: string): string {
  if (typeof code !== "string") {
    throw new Error("OPAQUE recovery code must be a string");
  }
  const normalized = code.replaceAll("-", "").toUpperCase();
  if (!).test(normalized)) {
    throw new Error("OPAQUE recovery code has an invalid format");
  }
  return normalized;
}

/** Generate one display-once recovery code with 128 bits of CSPRNG entropy. */
export function generateOpaqueRecoveryCode(): string {
  const entropy = randomBytes(RECOVERY_CODE_BYTES);
  try {
    return encodeRecoveryCode(entropy);
  } finally {
    entropy.fill(0);
  }
}

/** Generate the initial set of ten independent recovery codes. */
export function generateOpaqueRecoveryCodeSet(): string[] {
  const codes = new Set<string>();
  while (codes.size < 10) codes.add(generateOpaqueRecoveryCode());
  return [...codes];
}

/**
 * Store only this digest. The fixed versioned domain prefix prevents this
 * digest from being interchangeable with hashes used for other token types.
 */
export function hashOpaqueRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return createHash("sha256")
    .update(RECOVERY_CODE_DOMAIN, "utf8")
    .update(normalized, "ascii")
    .digest("hex");
}

/** Format a canonical code for human entry without changing its value. */
export function formatOpaqueRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return [
    normalized.slice(0, 5),
    normalized.slice(5, 10),
    normalized.slice(10, 15),
    normalized.slice(15, 20),
    normalized.slice(20, 26),
  ].join("-");
}
