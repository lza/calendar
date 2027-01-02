import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { FORBIDDEN, REQUIRED, validateSsoRateLimitCleanupG3Contract } from "../scripts/lib/sso-rate-limit-cleanup-g3-policy.mjs";
const readDocuments = async () => ({
  adr: await readFile(new URL("../docs/architecture/ADR-038-sso-rate-limit-cleanup-maintenance-job.md", import.meta.url), "utf8"),
  gates: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md", import.meta.url), "utf8"),
  blueprint: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", import.meta.url), "utf8"),
  inventory: await readFile(new URL("../docs/security/maintenance-operation-inventory.md", import.meta.url), "utf8"),
  matrix: await readFile(new URL("../docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md", import.meta.url), "utf8"),
  decisionRegister: await readFile(new URL("../docs/architecture/PLATFORM-DECISION-REGISTER.md", import.meta.url), "utf8"),
  catalog: await readFile(new URL("../config/audit-operation-catalog.json", import.meta.url), "utf8"),
});
test("accepts complete ADR-038 G3 documents and planned catalog entry", async () => assert.deepEqual(validateSsoRateLimitCleanupG3Contract(await readDocuments()), []));
test("rejects malformed top-level input", () => { const expected=["SSO rate-limit cleanup G3 contract documents must be an object."]; assert.deepEqual(validateSsoRateLimitCleanupG3Contract(null),expected); assert.deepEqual(validateSsoRateLimitCleanupG3Contract([]),expected); });
test("reports missing or non-string documents", async () => { const documents=await readDocuments(); for (const name of Object.keys(REQUIRED)) documents[name]=null; const errors=validateSsoRateLimitCleanupG3Contract(documents); assert.equal(errors.length,Object.keys(REQUIRED).length); for (const name of Object.keys(REQUIRED)) assert.ok(errors.includes("Missing SSO rate-limit cleanup G3 contract document: "+name+".")); });
test("rejects every required clause independently", async () => { for (const [name,fragments] of Object.entries(REQUIRED)) for (const fragment of fragments) { const documents=await readDocuments(); documents[name]=documents[name].replaceAll(fragment,"removed normative clause"); const errors=validateSsoRateLimitCleanupG3Contract(documents); assert.ok(errors.includes(name+" is missing required ADR-038 G3 clause: "+fragment),name+": "+fragment); } });
test("rejects deferred G4 runtime claims", async () => { for (const fragment of FORBIDDEN) { const documents=await readDocuments(); documents.gates+="\n"+fragment; assert.ok(validateSsoRateLimitCleanupG3Contract(documents).includes("G3 must not claim deferred G4 runtime behavior: "+fragment)); } });
test("rejects malformed and incomplete planned catalog records", async () => {
  const canonical=await readDocuments();
  assert.ok(validateSsoRateLimitCleanupG3Contract({...canonical,catalog:"{"}).includes("Canonical audit operation catalog must be valid JSON."));
  assert.ok(validateSsoRateLimitCleanupG3Contract({...canonical,catalog:JSON.stringify({version:1})}).includes("Canonical audit operation catalog must declare plannedMaintenanceOperations."));
  assert.ok(validateSsoRateLimitCleanupG3Contract({...canonical,catalog:JSON.stringify({plannedMaintenanceOperations:[]})}).includes("Canonical audit operation catalog is missing maintenance.authratelimit.cleanup."));
  const mutations=[["owner","calendar","Planned cleanup catalog owner must be sso."],["entrypoint","scripts/cleanup.ts","Planned cleanup catalog entrypoint is incorrect."],["implementationStatus","verified","Planned cleanup catalog status must remain planned."],["auditRequired",false,"Planned cleanup catalog must require audit."],["actorType","user","Planned cleanup catalog actorType must be workload."],["eventTypes",["STARTED"],"Planned cleanup catalog event phases are incomplete or out of order."],["metadataFields",["token"],"Planned cleanup catalog metadata allowlist is invalid."],["reason","","Planned cleanup catalog requires an explicit G4 deferral reason."],["reason",null,"Planned cleanup catalog requires an explicit G4 deferral reason."]];
  for (const [key,value,expected] of mutations) { const documents=await readDocuments(); const catalog=JSON.parse(documents.catalog); catalog.plannedMaintenanceOperations[0][key]=value; documents.catalog=JSON.stringify(catalog); assert.ok(validateSsoRateLimitCleanupG3Contract(documents).includes(expected),key); }
});
