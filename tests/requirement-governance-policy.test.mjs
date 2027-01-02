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

test("requires a matching GOV row in a string traceability matrix", () => {
  const errors = validateRequirementGovernance(input({ traceability: "| GOV-OTHER-999 | ADR-027 |" }));
  assert.ok(errors.some(error => error.includes("traceability matrix")));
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

test("ignores empty tokens in a comma-separated implementation commit declaration", () => {
  const errors = validateRequirementGovernance(input({
    intake: { ...input().intake, implementationCommitSha: ", implsha, " },
  }));
  assert.deepEqual(errors, []);
});

test("rejects an unsupported new-requirement declaration", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "MAYBE" } })).some(error => error.includes("must declare"))));
test("requires a concrete reason when the reason is not a string", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "NO", reason: 42 } })).some(error => error.includes("concrete reason"))));
test("requires a concrete local-scope reason when the reason is not a string", () => assert.ok(validateRequirementGovernance(input({ intake: { newRequirement: "YES", globalScope: "NO", reason: null } })).some(error => error.includes("concrete reason"))));
test("evaluates traceability ADR matching when the declared ADR identifier is missing", () => {
  const errors = validateRequirementGovernance(input({
    intake: { ...input().intake, adrId: undefined },
    traceability: "| GOV-GOVERNANCE-001 | ADR-027 |",
  }));
  assert.ok(errors.some(error => error.includes("ADR ID")));
  assert.ok(!errors.some(error => error.includes("traceability matrix")));
});

test("requires explicit GOV and ADR identifiers when omitted", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, govId: undefined, adrId: undefined } }));
  assert.ok(errors.some(error => error.includes("GOV ID")));
  assert.ok(errors.some(error => error.includes("ADR ID")));
});
test("rejects a non-string authority document", () => assert.ok(validateRequirementGovernance(input({ intake: { ...input().intake, authorityDocument: null } })).some(error => error.includes("authoritative architecture document"))));
test("rejects an authority document outside markdown format", () => assert.ok(validateRequirementGovernance(input({ intake: { ...input().intake, authorityDocument: "docs/architecture/policy.txt" } })).some(error => error.includes("authoritative architecture document"))));
test("handles missing registry documents, decision register, and traceability safely", () => {
  const errors = validateRequirementGovernance(input({ registry: null, decisionRegister: null, traceability: null }));
  assert.ok(errors.some(error => error.includes("registered as AUTHORITATIVE")));
  assert.ok(errors.some(error => error.includes("must exist in PLATFORM-DECISION-REGISTER")));
  assert.ok(errors.some(error => error.includes("traceability matrix")));
});
test("does not classify non-source paths under implementation roots as implementation commits", () => {
  const paths = baseline.concat(["app/README.md", "docs/example.ts"]);
  const commits = [docsCommit, { sha: "docs-only", files: ["app/README.md", "docs/example.ts"] }];
  assert.deepEqual(validateRequirementGovernance(input({ changedPaths: paths, commits, intake: { ...input().intake, implementationCommitSha: "N/A", documentationCommitSha: "docsha" } })), []);
});
test("requires a nonblank implementation commit declaration", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, implementationCommitSha: "   " } }));
  assert.ok(errors.some(error => error.includes("must be declared")));
});
test("rejects a non-string implementation commit declaration", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, implementationCommitSha: 123 } }));
  assert.ok(errors.some(error => error.includes("must be declared")));
});
test("handles an absent registry document list", () => {
  const errors = validateRequirementGovernance(input({ registry: {} }));
  assert.ok(errors.some(error => error.includes("registered as AUTHORITATIVE")));
});

test("requires the authoritative document in the same baseline commit as all required governance files", () => {
  const incompleteAuthorityCommit = { sha: "baseline-without-authority", files: [...REQUIRED_GOVERNANCE_BASELINE_FILES] };
  const errors = validateRequirementGovernance(input({ commits: [incompleteAuthorityCommit, implementationCommit] }));
  assert.ok(errors.some(error => error.includes("single earlier documentation-baseline commit")));
});

test("requires the authority document path to match a registered document", () => {
  const errors = validateRequirementGovernance(input({ registry: { documents: [{ path: "docs/architecture/other-policy.md", status: "AUTHORITATIVE" }] } }));
  assert.ok(errors.some(error => error.includes("registered as AUTHORITATIVE")));
});

test("handles a globally scoped intake when the PR has no commits yet", () => {
  const errors = validateRequirementGovernance(input({
    commits: [],
    changedPaths: baseline,
    intake: { ...input().intake, documentationCommitSha: "", implementationCommitSha: "N/A" },
  }));
  assert.ok(errors.some(error => error.includes("single earlier documentation-baseline commit")));
});

test("recognizes every supported implementation root and source extension", () => {
  const cases = [
    ["apps/example/route.tsx", "tsx"],
    ["packages/example/index.js", "js"],
    ["lib/example/index.jsx", "jsx"],
    ["src/example/module.mjs", "mjs"],
    ["components/example/module.cjs", "cjs"],
    ["drizzle/0001_baseline.sql", "sql"],
    ["db/example/schema.ts", "ts"],
  ];
  const codeCommits = cases.map((entry, index) => ({ sha: "code-" + index, files: [entry[0]] }));
  const errors = validateRequirementGovernance(input({
    changedPaths: baseline.concat(cases.map(entry => entry[0])),
    commits: [docsCommit, ...codeCommits],
    intake: { ...input().intake, implementationCommitSha: codeCommits.map(commit => commit.sha).join(", ") },
  }));
  assert.deepEqual(errors, []);
});


test("requires an explicit documentation baseline commit SHA", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, documentationCommitSha: "" } }));
  assert.ok(errors.some(error => error.includes("must identify the verified documentation baseline commit SHA")));
});


test("rejects a non-string documentation baseline commit SHA", () => {
  const errors = validateRequirementGovernance(input({ intake: { ...input().intake, documentationCommitSha: null } }));
  assert.ok(errors.some(error => error.includes("must identify the verified documentation baseline commit SHA")));
});

test("rejects a declared documentation SHA when the PR has no matching baseline commit", () => {
  const errors = validateRequirementGovernance(input({
    commits: [],
    changedPaths: baseline,
    intake: { ...input().intake, documentationCommitSha: "declared-but-missing", implementationCommitSha: "N/A" },
  }));
  assert.ok(errors.some(error => error.includes("does not match the verified governance documentation commit")));
});
