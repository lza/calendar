import { FileKeyProvider } from "./file-key-provider";
import type { KeyProvider } from "./key-provider";

let providerPromise: Promise<FileKeyProvider> | undefined;
let providerPath: string | undefined;

/**
 * Lazily load the configured server-side key provider.
 * Callers must not fall back to development fixtures or plaintext keys on failure.
 */
export function getKeyProvider(): Promise<KeyProvider> {
  const configuredPath = process.env.AUTH_KEY_FILE;
  if (!configuredPath) {
    throw new Error("AUTH_KEY_FILE is required before authentication key operations can run");
  }
  if (providerPromise && providerPath !== configuredPath) {
    throw new Error("AUTH_KEY_FILE changed after the key provider was initialized; restart the process to load the new key file");
  }
  if (!providerPromise) {
    providerPath = configuredPath;
    providerPromise = FileKeyProvider.create(configuredPath).catch((error: unknown) => {
      providerPromise = undefined;
      providerPath = undefined;
      throw error;
    });
  }
  return providerPromise;
}
