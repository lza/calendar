import { readFile } from "node:fs/promises";
import { validateSsoRateLimitCleanupG3Contract } from "./lib/sso-rate-limit-cleanup-g3-policy.mjs";
const [adr,gates,blueprint,inventory,matrix,decisionRegister,catalog]=await Promise.all(["docs/architecture/ADR-038-sso-rate-limit-cleanup-maintenance-job.md","docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md","docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md","docs/security/maintenance-operation-inventory.md","docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md","docs/architecture/PLATFORM-DECISION-REGISTER.md","config/audit-operation-catalog.json"].map(path=>readFile(path,"utf8")));
const errors=validateSsoRateLimitCleanupG3Contract({adr,gates,blueprint,inventory,matrix,decisionRegister,catalog});
if(errors.length){for(const error of errors) console.error("ERROR: "+error);process.exitCode=1;} else console.log("ADR-038 SSO rate-limit cleanup G3 static admission contract passed.");
