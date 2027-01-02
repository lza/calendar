import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const DUMMY_SALT = "4f70617175654175746844756d6d7953";
const DUMMY_HASH = "0".repeat(KEY_LENGTH * 2);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, KEY_LENGTH) as Buffer;
  try {
    return `scrypt$${salt}$${derived.toString("hex")}`;
  } finally {
    derived.fill(0);
  }
}

export async function verifyPassword(password: string, storedHash: string | null) {
  const parts = storedHash?.split("$");
  const isValidFormat = Boolean(
    parts &&
    parts.length === 3 &&
    parts[0] === "scrypt" &&
    parts[1] &&
    parts[2] &&
    /^[a-f0-9]{32}$/i.test(parts[1]) &&
    /^[a-f0-9]{128}$/i.test(parts[2]),
  );
  // Unknown accounts and malformed legacy hashes still perform one scrypt
  // operation. This reduces the timing signal available for account discovery.
  const salt = isValidFormat ? (parts?.[1] ?? DUMMY_SALT) : DUMMY_SALT;
  const expectedHash = isValidFormat ? (parts?.[2] ?? DUMMY_HASH) : DUMMY_HASH;
  const expected = Buffer.from(expectedHash, "hex");
  let candidate: Buffer | undefined;
  try {
    candidate = await scrypt(password, salt, KEY_LENGTH) as Buffer;
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } finally {
    candidate?.fill(0);
    expected.fill(0);
  }
}
