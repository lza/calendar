import * as opaque from "@serenity-kit/opaque";
import { getKeyProvider } from "./key-provider-factory";

const EXPECTED_SETUP_LENGTH = 171;

/**
 * Executes a server-side OPAQUE operation with the stable Ristretto255 setup.
 * The setup is loaded from the protected key provider; it is never generated
 * during application startup or silently replaced.
 */
export async function withOpaqueServer<T>(
  operation: (server: typeof opaque.server, serverSetup: string) => T | Promise<T>,
): Promise<T> {
  await opaque.ready;
  const provider = await getKeyProvider();
  const key = await provider.getKey("OPAQUE_SERVER_SETUP", "opaque-ristretto255-v1");
  try {
    const serverSetup = key.material.toString("utf8");
    if (serverSetup.length !== EXPECTED_SETUP_LENGTH) {
      throw new Error("Stored Ristretto255 OPAQUE server setup has an invalid format");
    }
    return await operation(opaque.server, serverSetup);
  } finally {
    key.material.fill(0);
  }
}

/** Wait until the bundled WASM runtime is initialized before client operations. */
export async function waitForOpaqueReady(): Promise<void> {
  await opaque.ready;
}
