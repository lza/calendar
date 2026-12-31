import { readFile } from "node:fs/promises";
import { validateLegacyCalendarRoleCompatibilityContract } from "./lib/legacy-calendar-role-compatibility-policy.mjs";

const [adr36, adr37, gates, blueprint, matrix, decisionRegister] = await Promise.all([
  "docs/architecture/ADR-036-oidc-calendar-application-session-boundary.md",
  "docs/architecture/ADR-037-schema-scoped-drizzle-runtime-ownership.md",
  "docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md",
  "docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md",
  "docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md",
  "docs/architecture/PLATFORM-DECISION-REGISTER.md",
].map(path => readFile(path, "utf8")));

const errors = validateLegacyCalendarRoleCompatibilityContract({
  adr36, adr37, gates, blueprint, matrix, decisionRegister,
});
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("Legacy Calendar Role Compatibility G3 admission contract passed.");
}
