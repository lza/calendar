import { readFile } from "node:fs/promises";
import { validatePoolTransactionRollbackG3Contract } from "./lib/pool-transaction-rollback-g3-policy.mjs";

const [adr, blueprint, gates, matrix, decisionRegister] = await Promise.all([
  "docs/architecture/ADR-037-schema-scoped-drizzle-runtime-ownership.md",
  "docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md",
  "docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md",
  "docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md",
  "docs/architecture/PLATFORM-DECISION-REGISTER.md",
].map(path => readFile(path, "utf8")));

const errors = validatePoolTransactionRollbackG3Contract({
  adr, blueprint, gates, matrix, decisionRegister,
});
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("Pool/transaction/rollback G3 static admission contract passed.");
}
