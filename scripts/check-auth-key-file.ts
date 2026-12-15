import { getKeyProvider } from "../lib/security/key-provider-factory";

try {
  const provider = await getKeyProvider();
  const result = await provider.healthCheck();
  console.log(`Authentication key provider is healthy (provider: ${result.provider}).`);
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown key provider error";
  console.error(`Authentication key provider check failed: ${message}`);
  process.exitCode = 1;
}
