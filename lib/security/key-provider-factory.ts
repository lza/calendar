import { FileKeyProvider } from "./file-key-provider";
import type { KeyProvider } from "./key-provider";

let providerPromise: Promise<FileKeyProvider> | undefined;

/**
 * Lazily load the configured server-side key provider.
 * Callers must not fall back to development fixtures or plaintext keys on failure.
 */
export function getKeyProvider(): Promise<KeyProvider> {
  const configuredPath = process.env.AUTH_KEY_FILE;
  if (!configuredPath) {
    throw new Error("AUTH_KEY_FILE is required before authentication key operations can run");
  }
  if (!providerPromise) {
    providerPromise = FileKeyProvider.create(configuredPath).catch((error: unknown) => {
      providerPromise = undefined;
      throw error;
    });
  }
  return providerPromise;
}
