import { prisma } from "../lib/prisma";
import { getKeyProvider } from "../lib/security/key-provider-factory";
import { auditKeyRegistry } from "../lib/security/key-registry-audit";

try {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be explicitly set to the intended database before running this command.");
  }
  const provider = await getKeyProvider();
  const [fileKeys, activeKekId, registry] = await Promise.all([
    provider.listKeys(),
    provider.getActiveKekId(),
    prisma.opaqueServerKeyVersion.findMany({
      select: { id: true, purpose: true, status: true, algorithm: true },
    }),
  ]);

  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId,
    registry: registry.map((record) => ({
      ...record,
      purpose: record.purpose,
      status: record.status,
    })),
  });

  console.log(`Authentication key registry audit: ${fileKeys.length} file keys, ${registry.length} database records.`);
  if (findings.length === 0) {
    console.log("Key file inventory and database lifecycle metadata are consistent.");
  } else {
    for (const finding of findings) {
      console.error(`[${finding.code}] ${finding.message}`);
    }
    console.error(`Found ${findings.length} key registry inconsistency/inconsistencies. No data was changed.`);
    process.exitCode = 1;
  }
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown key registry audit error";
  console.error(`Authentication key registry audit failed: ${message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
