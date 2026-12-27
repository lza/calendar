export const REQUIRED_GOVERNANCE_BASELINE_FILES = Object.freeze([
  "docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md",
  "docs/architecture/PLATFORM-DECISION-REGISTER.md",
  "docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md",
  "docs/architecture/DOCUMENT-STATUS-REGISTRY.json",
  "AGENTS.md",
]);

const IMPLEMENTATION_ROOTS = ["app/", "apps/", "packages/", "lib/", "src/", "components/", "drizzle/", "db/"];
const IMPLEMENTATION_EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|sql)$/;

export function validateRequirementGovernance(input) {
  const errors = [];
  const { intake, changedPaths, registry, decisionRegister, traceability, commits } = input;
  if (!intake || !["YES", "NO"].includes(intake.newRequirement)) return ["Requirement intake must declare New user requirement as YES or NO."];
  if (intake.newRequirement === "NO") {
    if (typeof intake.reason !== "string" || intake.reason.trim().length < 12) errors.push("A change without a new user requirement must provide a concrete reason (at least 12 characters).");
    return errors;
  }
  if (!["YES", "NO"].includes(intake.globalScope)) {
    errors.push("A new user requirement must declare whether the user approved global scope (YES or NO).");
    return errors;
  }
  if (intake.globalScope === "NO") {
    if (typeof intake.reason !== "string" || intake.reason.trim().length < 12) errors.push("A requirement kept local must state its scope and a concrete reason (at least 12 characters).");
    return errors;
  }
  if (!/^GOV-[A-Z0-9]+-\d{3}$/.test(intake.govId ?? "")) errors.push("A globally approved requirement must provide one valid GOV ID.");
  if (!/^ADR-\d{3}$/.test(intake.adrId ?? "")) errors.push("A globally approved requirement must provide one valid ADR ID.");
  if (typeof intake.authorityDocument !== "string" || !intake.authorityDocument.startsWith("docs/architecture/") || !intake.authorityDocument.endsWith(".md")) errors.push("A globally approved requirement must identify its authoritative architecture document.");
  else if (!changedPaths.includes(intake.authorityDocument)) errors.push("The authoritative requirement document must be changed in this PR.");
  for (const path of REQUIRED_GOVERNANCE_BASELINE_FILES) if (!changedPaths.includes(path)) errors.push("Global requirement PR is missing governance baseline update: " + path);
  const registered = registry?.documents?.find(document => document.path === intake.authorityDocument);
  if (registered?.status !== "AUTHORITATIVE") errors.push("The authoritative requirement document must be registered as AUTHORITATIVE.");
  if (typeof decisionRegister !== "string" || !decisionRegister.includes(intake.adrId ?? "")) errors.push("The declared ADR must exist in PLATFORM-DECISION-REGISTER.md.");
  const traceRow = typeof traceability === "string" ? traceability.split("\n").find(line => line.startsWith("| " + (intake.govId ?? "") + " |")) : undefined;
  if (!traceRow || !traceRow.includes(intake.adrId ?? "")) errors.push("The GOV ID must exist in the traceability matrix and link to the declared ADR.");
  const documentationCommitIndex = commits.findIndex(commit => REQUIRED_GOVERNANCE_BASELINE_FILES.every(path => commit.files.includes(path)) && commit.files.includes(intake.authorityDocument));
  if (documentationCommitIndex < 0) errors.push("A single earlier documentation-baseline commit must contain the authority document, index, ADR register, registry, traceability matrix, and AGENTS.md.");
  const implementationCommitIndexes = [];
  for (let index = 0; index < commits.length; index += 1) {
    const touchesImplementation = commits[index].files.some(path => IMPLEMENTATION_ROOTS.some(root => path.startsWith(root)) && IMPLEMENTATION_EXTENSIONS.test(path));
    if (touchesImplementation) implementationCommitIndexes.push(index);
  }
  if (documentationCommitIndex >= 0 && implementationCommitIndexes.some(index => index <= documentationCommitIndex)) errors.push("Documentation baseline must be committed strictly before every business implementation commit; same-commit documentation and implementation is forbidden.");
  const documentationCommit = documentationCommitIndex >= 0 ? commits[documentationCommitIndex] : undefined;
  if (typeof intake.documentationCommitSha !== "string" || !intake.documentationCommitSha.trim()) errors.push("A globally approved requirement must identify the verified documentation baseline commit SHA.");
  else if (documentationCommit?.sha !== intake.documentationCommitSha) errors.push("Documentation baseline commit SHA does not match the verified governance documentation commit.");
  if (implementationCommitIndexes.length > 0) {
    if (typeof intake.implementationCommitSha !== "string" || !intake.implementationCommitSha.trim()) errors.push("Business implementation commits must be declared in the PR intake section.");
    else {
      const declared = intake.implementationCommitSha.split(/[\s,]+/).filter(Boolean);
      for (const index of implementationCommitIndexes) if (!declared.includes(commits[index].sha)) errors.push("Undeclared business implementation commit: " + commits[index].sha);
    }
  } else if (intake.implementationCommitSha !== "N/A") errors.push("If this PR contains no business implementation commit, Implementation commit(s) must be N/A.");
  return errors;
}
