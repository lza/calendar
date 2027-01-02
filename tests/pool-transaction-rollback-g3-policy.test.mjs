import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  FORBIDDEN,
  REQUIRED,
  validatePoolTransactionRollbackG3Contract,
} from "../scripts/lib/pool-transaction-rollback-g3-policy.mjs";

const readDocuments = async () => ({
  adr: await readFile(new URL("../docs/architecture/ADR-037-schema-scoped-drizzle-runtime-ownership.md", import.meta.url), "utf8"),
  blueprint: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", import.meta.url), "utf8"),
  gates: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md", import.meta.url), "utf8"),
  matrix: await readFile(new URL("../docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md", import.meta.url), "utf8"),
  decisionRegister: await readFile(new URL("../docs/architecture/PLATFORM-DECISION-REGISTER.md", import.meta.url), "utf8"),
});

test("accepts the canonical ADR, Blueprint, G3 gate, matrix and decision register", async () => {
  assert.deepEqual(validatePoolTransactionRollbackG3Contract(await readDocuments()), []);
});

test("rejects malformed top-level input", () => {
  const expected = ["Pool/transaction/rollback G3 contract documents must be an object."];
  assert.deepEqual(validatePoolTransactionRollbackG3Contract(null), expected);
  assert.deepEqual(validatePoolTransactionRollbackG3Contract([]), expected);
});

test("reports missing and non-string documents while continuing validation", () => {
  const errors = validatePoolTransactionRollbackG3Contract({
    adr: null, blueprint: 1, gates: undefined, matrix: false, decisionRegister: {},
  });
  assert.equal(errors.length, 5);
  for (const name of Object.keys(REQUIRED)) {
    assert.ok(errors.includes("Missing pool/transaction/rollback G3 contract document: " + name + "."));
  }
});

test("rejects each required clause independently", async () => {
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    for (const fragment of fragments) {
      const documents = await readDocuments();
      documents[name] = documents[name].replaceAll(fragment, "");
      const errors = validatePoolTransactionRollbackG3Contract(documents);
      assert.ok(
        errors.includes(name + " is missing required pool/transaction/rollback clause: " + fragment),
        "Expected independent removal to fail for " + name + ": " + fragment,
      );
    }
  }
});

test("rejects G3 claims that runtime behavior is already implemented", async () => {
  for (const fragment of FORBIDDEN) {
    const documents = await readDocuments();
    documents.gates += "\n" + fragment;
    assert.deepEqual(validatePoolTransactionRollbackG3Contract(documents), [
      "G3 must not claim G4 PostgreSQL runtime implementation: " + fragment,
    ]);
  }
});
