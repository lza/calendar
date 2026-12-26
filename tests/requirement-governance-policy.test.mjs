import assert from "node:assert/strict";
import { test } from "node:test";
import { REQUIRED_GOVERNANCE_BASELINE_FILES, validateRequirementGovernance } from "../scripts/lib/requirement-governance-policy.mjs";

const gov = "GOV-GOVERNANCE-001";
const adr = "ADR-027";
const authority = "docs/architecture/requirement-intake-and-governance-lifecycle.md";
const baseline = [...REQUIRED_GOVERNANCE_BASELINE_FILES, authority];
const docsCommit = { sha: "docsha", files: baseline };
const implementationCommit = { sha: "implsha", files: ["app/example/route.ts"] };
const input = (overrides = {}) => ({
  intake: { newRequirement: "YES", globalScope: "YES", govId: gov, adrId: adr, authorityDocument: authority, documentationCommitSha: "docsha", implementationCommitSha: "implsha" },
  changedPaths: baseline.concat(["app/example/route.ts"]),
  registry: { documents: [{ path: authority, status: "AUTHORITATIVE" }] },
  decisionRegister: "ADR-027 approved",
  traceability: "| GOV-GOVERNANCE-001 | ADR-027 | requirement |",
  commits: [docsCommit, implementationCommit],
  ...overrides,
});

test("accepts global requirements whose complete documentation commit precedes implementation", () => assert.deepEqual(validateRequirementGovernance(input()), []));
test("rejects missing intake declaration", () => assert.ok(validateRequirementGovernance(input({ intake: undefined })).some(error => error.includes("must declare"))));
test("requires a reason when no new requirement is declared", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "NO", reason: "" } })).some(error => error.includes("concrete reason"))));
test("accepts a justified change without a new requirement", () => assert.deepEqual(validateRequirementGovernance(input({ intake: { newRequirement: "NO", reason: "This is a dependency-only maintenance update." } })), []));
test("requires global-scope declaration for new requirements", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "YES" } })).some(error => error.includes("approved global scope"))));
test("requires a reason for a locally scoped requirement", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "YES", globalScope: "NO", reason: "" } })).some(error => error.includes("concrete reason"))));
test("accepts a justified local requirement without globalizing it", () => assert.deepEqual(validateRequirementGovernance(input({ intake: { newRequirement: "YES", globalScope: "NO", reason: "This applies only to the Calendar holiday editor." } })), []));
test("validates GOV and ADR identifiers", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, govId: "bad", adrId: "bad" } }));
  assert.ok(errors.some(error => error.includes("GOV ID")));
  assert.ok(errors.some(error => error.includes("ADR ID")));
});
test("requires an authority document path and a PR change", () => {
  const invalid = validateRequirementGovernance(input({ intake: { ...input().intake, authorityDocument: "README.md" } }));
  assert.ok(invalid.some(error => error.includes("authoritative architecture document")));
  const missing = validateRequirementGovernance(input({ changedPaths: baseline.filter(path => path !== authority) }));
  assert.ok(missing.some(error => error.includes("must be changed")));
});
test("requires all governance baseline files", () => {
  const errors = validateRequirementGovernance(input({ changedPaths: baseline.filter(path => path !== "AGENTS.md") }));
  assert.ok(errors.some(error => error.includes("AGENTS.md")));
});
test("requires the authority document to be registered as authoritative", () => {
  const errors = validateRequirementGovernance(input({ registry: { documents: [{ path: authority, status: "ACTIVE" }] } }));
  assert.ok(errors.some(error => error.includes("registered as AUTHORITATIVE")));
});
test("requires ADR existence and GOV-to-ADR traceability", () => {
  const errors = validateRequirementGovernance(input({ decisionRegister: "No decision", traceability: "| GOV-GOVERNANCE-001 | ADR-999 |" }));
  assert.ok(errors.some(error => error.includes("must exist")));
  assert.ok(errors.some(error => error.includes("link to the declared ADR")));
});
test("requires a single complete documentation baseline commit", () => {
  const errors = validateRequirementGovernance(input({ commits: [{ sha: "one", files: baseline.slice(0, 3) }, { sha: "two", files: baseline.slice(3) }, implementationCommit] }));
  assert.ok(errors.some(error => error.includes("single earlier documentation-baseline commit")));
});
test("rejects implementation committed before documentation", () => {
  const errors = validateRequirementGovernance(input({ commits: [implementationCommit, docsCommit] }));
  assert.ok(errors.some(error => error.includes("strictly before")));
});
test("rejects implementation and documentation in the same commit", () => {
  const combined = { sha: "combined", files: baseline.concat(["app/example/route.ts"]) };
  const errors = validateRequirementGovernance(input({ commits: [combined] }));
  assert.ok(errors.some(error => error.includes("strictly before")));
});
test("checks declared documentation commit SHA", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, documentationCommitSha: "wrong" } }));
  assert.ok(errors.some(error => error.includes("does not match")));
});
test("requires declaration of every implementation commit", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, implementationCommitSha: "other" } }));
  assert.ok(errors.some(error => error.includes("Undeclared business implementation commit")));
});
test("requires N/A when no business implementation is present", () => {
  const errors = validateRequirementGovernance(input({ changedPaths: baseline, commits: [docsCommit], intake: { ...input().intake, implementationCommitSha: "" } }));
  assert.ok(errors.some(error => error.includes("must be N/A")));
});
test("accepts documentation-only governance updates with N/A implementation", () => assert.deepEqual(validateRequirementGovernance(input({ changedPaths: baseline, commits: [docsCommit], intake: { ...input().intake, implementationCommitSha: "N/A" } })), []));
