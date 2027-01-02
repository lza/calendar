import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { REQUIRED, validateLegacyCalendarRoleCompatibilityContract } from "../scripts/lib/legacy-calendar-role-compatibility-policy.mjs";

const readDocuments = async () => ({
  adr36: await readFile(new URL("../docs/architecture/ADR-036-oidc-calendar-application-session-boundary.md", import.meta.url), "utf8"),
  adr37: await readFile(new URL("../docs/architecture/ADR-037-schema-scoped-drizzle-runtime-ownership.md", import.meta.url), "utf8"),
  gates: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md", import.meta.url), "utf8"),
  blueprint: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", import.meta.url), "utf8"),
  matrix: await readFile(new URL("../docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md", import.meta.url), "utf8"),
  decisionRegister: await readFile(new URL("../docs/architecture/PLATFORM-DECISION-REGISTER.md", import.meta.url), "utf8"),
});

test("accepts the actual approved ADR, G3 gate, blueprint, matrix and decision register", async () => {
  assert.deepEqual(validateLegacyCalendarRoleCompatibilityContract(await readDocuments()), []);
});

test("rejects malformed top-level document input", () => {
  const expected = ["Legacy Calendar Role Compatibility documents must be an object."];
  assert.deepEqual(validateLegacyCalendarRoleCompatibilityContract(null), expected);
  assert.deepEqual(validateLegacyCalendarRoleCompatibilityContract([]), expected);
});

test("reports missing or non-string documents and continues checking remaining documents", () => {
  const errors = validateLegacyCalendarRoleCompatibilityContract({
    adr36: null, adr37: 1, gates: undefined, blueprint: false, matrix: {}, decisionRegister: 0,
  });
  assert.equal(errors.length, 6);
  for (const name of ["adr36", "adr37", "gates", "blueprint", "matrix", "decisionRegister"]) {
    assert.ok(errors.some(error => error.includes(name + ".")));
  }
});

test("rejects every missing authoritative clause", async () => {
  const docs = await readDocuments();
  for (const name of Object.keys(docs)) docs[name] = "";
  const errors = validateLegacyCalendarRoleCompatibilityContract(docs);
  assert.equal(errors.length, 34);
  assert.ok(errors.some(error => error.includes("不得默认 USER")));
  assert.ok(errors.some(error => error.includes("G4 runtime / migration 验收")));
});


test("rejects each required authoritative clause independently", async () => {
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    for (const fragment of fragments) {
      const docs = await readDocuments();
      docs[name] = docs[name].replaceAll(fragment, "");
      const errors = validateLegacyCalendarRoleCompatibilityContract(docs);
      assert.ok(
        errors.some(error => error === name + " is missing required compatibility admission clause: " + fragment),
        "Expected removal of " + name + " clause to be rejected: " + fragment,
      );
    }
  }
});

test("rejects G3 documents that claim runtime implementation", async () => {
  const docs = await readDocuments();
  docs.gates += "\nG3 已实现旧 role adapter";
  assert.deepEqual(validateLegacyCalendarRoleCompatibilityContract(docs), [
    "G3 must not claim that the legacy adapter or Calendar runtime has been implemented.",
  ]);
  docs.gates = docs.gates.replace("G3 已实现旧 role adapter", "G3 已完成 Calendar ApplicationSession runtime");
  assert.deepEqual(validateLegacyCalendarRoleCompatibilityContract(docs), [
    "G3 must not claim that the legacy adapter or Calendar runtime has been implemented.",
  ]);
});
