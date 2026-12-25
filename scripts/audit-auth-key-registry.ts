import "dotenv/config";
import { db, pool } from "../lib/db/client";
import { opaqueServerKeyVersion } from "../lib/db/schema";
import { getKeyProvider } from "../lib/security/key-provider-factory";
import { auditKeyRegistry } from "../lib/security/key-registry-audit";
import { validateDatabaseTarget } from "../lib/database-target";

try {
  validateDatabaseTarget(process.env, "deploy");
  const provider = await getKeyProvider();
  const [fileKeys, activeKekId, registry] = await Promise.all([
    provider.listKeys(),
    provider.getActiveKekId(),
    db.select({
      id: opaqueServerKeyVersion.id, purpose: opaqueServerKeyVersion.purpose,
      status: opaqueServerKeyVersion.status, algorithm: opaqueServerKeyVersion.algorithm,
    }).from(opaqueServerKeyVersion),
  ]);
  const findings = auditKeyRegistry({ fileKeys, activeKekId, registry });
  console.log(`Authentication key registry audit: ${fileKeys.length} file keys, ${registry.length} database records.`);
  if (findings.length === 0) console.log("Key file inventory and database lifecycle metadata are consistent.");
  else {
    for (const finding of findings) console.error(`[${finding.code}] ${finding.message}`);
    console.error(`Found ${findings.length} key registry inconsistency/inconsistencies. No data was changed.`);
    process.exitCode = 1;
  }
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown key registry audit error";
  console.error(`Authentication key registry audit failed: ${message}`);
  process.exitCode = 1;
} finally { await pool.end(); }
