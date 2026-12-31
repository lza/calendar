export const REQUIRED = {
  adr: [
    "### 9.1 G1 runtime lifecycle, transaction injection and rollback harness contract (2026-12-31)",
    "Each app owns exactly one PostgreSQL `Pool` per Node.js process: SSO `max=3`; Calendar `max=2`.",
    "The approved max values are constants owned by each app runtime.",
    "Pool construction is app-owned and process-singleton.",
    "Each owner exposes an explicit idempotent asynchronous close operation that awaits `pool.end()`.",
    "Pool errors are observed and logged without connection strings, credentials or query parameters.",
    "No root shared business pool may coexist with the two production app pools.",
    "Each app exposes a typed transaction entrypoint derived from its own Drizzle database type.",
    "A supplied transaction client is authoritative:",
    "Only the owning app runtime may begin/commit/rollback its transaction.",
    "No external HTTP/SMTP/third-party network call may occur while an app transaction is open.",
    "Ordinary PostgreSQL integration tests receive the owning app database runtime and run the entire test body inside one outer transaction.",
    "The rollback helper is app-neutral only at the test utility level:",
    "Rollback is awaited before the test completes.",
    "Explicit non-rollback tests are limited to documented cases",
    "Tests must prove that ordinary test writes are absent after rollback",
    "G4 tests must verify exact pool count, immutable max 3/2, aggregate max 5",
    "This G1 contract is DOCUMENTED only.",
  ],
  blueprint: [
    "### 130.10.1 G1 — pool lifecycle, transaction injection and rollback harness contract",
    "fixed app-owned capacities SSO=3 and Calendar=2",
    "same-process aggregate is 5",
    "single-flight and immutable",
    "idempotent async close and awaits `pool.end()`",
    "Root pool plus two active app pools is forbidden.",
    "A supplied transaction is authoritative through nested service calls",
    "wraps each ordinary PostgreSQL test in one outer transaction",
    "nested savepoints where needed",
    "Explicit commit exceptions are restricted to actual separate-connection concurrency/lock-wait tests",
    "This contract is DOCUMENTED, not IMPLEMENTED.",
  ],
  gates: [
    "### 6.8 G1 pool / transaction / rollback contract — static admission requirements",
    "Exactly one owner-created pool per app process; fixed SSO max=3 and Calendar max=2; same-process aggregate max=5",
    "Single-flight initialization; immutable runtime configuration; idempotent awaited close",
    "Legacy root pool is transitional only.",
    "Owner-specific transaction types; caller-supplied transaction is authoritative across nested services",
    "Rollback helper receives the exact owner runtime; one outer transaction per ordinary integration test",
    "Explicit commit exceptions are limited to separately connected concurrency/lock-wait",
    "G3 validates the normative clauses and negative fixtures only.",
  ],
  matrix: [
    "pool lifecycle/transaction/rollback G1 contract DOCUMENTED（ADR-037 §9.1 / Blueprint §130.10.1）",
    "pool lifecycle G3 checker implemented at commit a57065b1",
    "G3 static admission CI_PENDING",
    "G4 runtime admission 待验证 pool 数量/max/close、事务注入、逐用例 rollback",
    "pool lifecycle contract G3 PENDING",
    "G4 pool/transaction/test rollback runtime admission PENDING",
  ],
  decisionRegister: [
    "pool lifecycle/transaction/rollback G1 contract DOCUMENTED（ADR-037 §9.1）",
    "G3 static admission implementation commit a57065b1",
    "G3 acceptance PENDING",
    "G4 runtime acceptance PENDING",
  ],
};

export const FORBIDDEN = [
  "G3 已实现真实 PostgreSQL Pool lifecycle",
  "G3 已完成事务注入与逐用例 rollback runtime",
];

export function validatePoolTransactionRollbackG3Contract(documents) {
  if (documents === null || typeof documents !== "object" || Array.isArray(documents)) {
    return ["Pool/transaction/rollback G3 contract documents must be an object."];
  }

  const errors = [];
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    const content = documents[name];
    if (typeof content !== "string") {
      errors.push("Missing pool/transaction/rollback G3 contract document: " + name + ".");
      continue;
    }
    for (const fragment of fragments) {
      if (!content.includes(fragment)) {
        errors.push(name + " is missing required pool/transaction/rollback clause: " + fragment);
      }
    }
  }

  const gates = documents.gates;
  if (typeof gates === "string") {
    for (const fragment of FORBIDDEN) {
      if (gates.includes(fragment)) {
        errors.push("G3 must not claim G4 PostgreSQL runtime implementation: " + fragment);
      }
    }
  }
  return errors;
}
