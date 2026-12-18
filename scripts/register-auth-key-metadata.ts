import { prisma } from "../lib/prisma";
import { getKeyProvider } from "../lib/security/key-provider-factory";

try {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be explicitly set to the intended database before running this command.");
  }
  const provider = await getKeyProvider();
  const [fileKeys, activeKekId] = await Promise.all([
    provider.listKeys(),
    provider.getActiveKekId(),
  ]);

  const byId = new Map<string, (typeof fileKeys)[number]>();
  const byPurpose = new Map<string, number>();
  for (const key of fileKeys) {
    if (byId.has(key.keyId)) {
      throw new Error(`Key id ${key.keyId} is duplicated; database key IDs must be globally unique.`);
    }
    byId.set(key.keyId, key);
    byPurpose.set(key.purpose, (byPurpose.get(key.purpose) ?? 0) + 1);
  }

  for (const [purpose, count] of byPurpose) {
    if (purpose !== "KEK" && count > 1) {
      throw new Error(
        `Cannot safely infer the active ${purpose} key because the key file has ${count} versions and no active-key selector for this purpose. No database rows were changed.`,
      );
    }
  }

  const registeredCount = await prisma.$transaction(async (tx) => {
    const existing = await tx.opaqueServerKeyVersion.findMany();
    const existingById = new Map(existing.map((record) => [record.id, record]));

    for (const record of existing) {
      const fileKey = byId.get(record.id);
      if (!fileKey && record.status !== "RETIRED") {
        throw new Error(`Database key ${record.id} is ${record.status} but is absent from the key file.`);
      }
      if (fileKey && (record.purpose !== fileKey.purpose || record.algorithm !== fileKey.algorithm)) {
        throw new Error(`Database metadata for key ${record.id} does not match the key file.`);
      }
      if (fileKey && record.status === "RETIRED") {
        throw new Error(`Retired key ${record.id} is still present in the key file.`);
      }
      if (record.purpose === "KEK" && record.status === "ACTIVE" && record.id !== activeKekId) {
        throw new Error(`Database active KEK ${record.id} differs from key-file active KEK ${activeKekId}.`);
      }
      if (record.purpose === "KEK" && record.id === activeKekId && record.status !== "ACTIVE") {
        throw new Error(`Key-file active KEK ${activeKekId} is registered as ${record.status}, not ACTIVE.`);
      }
      if (record.purpose !== "KEK" && fileKey && record.status !== "ACTIVE") {
        throw new Error(`The single configured ${record.purpose} key ${record.id} must be ACTIVE during initial registration; found ${record.status}.`);
      }
    }

    const missing = fileKeys.filter((key) => !existingById.has(key.keyId));
    if (missing.length > 0) {
      await tx.opaqueServerKeyVersion.createMany({
        data: missing.map((key) => ({
          id: key.keyId,
          purpose: key.purpose,
          algorithm: key.algorithm,
          status: key.purpose === "KEK" && key.keyId !== activeKekId ? ("RETIRING" as const) : ("ACTIVE" as const),
          activatedAt: key.purpose === "KEK" && key.keyId !== activeKekId ? null : new Date(),
        })),
      });
    }

    return missing.length;
  }, { isolationLevel: "Serializable" });
  console.log(`Registered ${registeredCount} missing key metadata record(s); existing lifecycle states were not changed.`);
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown key metadata registration error";
  console.error(`Authentication key metadata registration failed: ${message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
