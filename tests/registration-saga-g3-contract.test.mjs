import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validateRegistrationSagaG3Contract } from "../scripts/lib/registration-saga-g3-contract-policy.mjs";

const readDocuments = async () => ({
  adr: await readFile(new URL("../docs/architecture/ADR-037-schema-scoped-drizzle-runtime-ownership.md", import.meta.url), "utf8"),
  gates: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md", import.meta.url), "utf8"),
  blueprint: await readFile(new URL("../docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", import.meta.url), "utf8"),
});

test("accepts the actual ADR, G3 gate and blueprint contract documents", async () => {
  assert.deepEqual(validateRegistrationSagaG3Contract(await readDocuments()), []);
});

test("rejects malformed top-level document input", () => {
  assert.deepEqual(validateRegistrationSagaG3Contract(null), [
    "Registration saga G3 contract documents must be an object.",
  ]);
  assert.deepEqual(validateRegistrationSagaG3Contract([]), [
    "Registration saga G3 contract documents must be an object.",
  ]);
});

test("rejects missing document content and continues validating other documents", () => {
  const errors = validateRegistrationSagaG3Contract({ adr: 1, gates: null, blueprint: undefined });
  assert.equal(errors.length, 3);
  assert.ok(errors.some(error => error.includes("adr.")));
  assert.ok(errors.some(error => error.includes("gates.")));
  assert.ok(errors.some(error => error.includes("blueprint.")));
});

test("rejects missing authoritative clauses across all three documents", async () => {
  const documents = await readDocuments();
  documents.adr = documents.adr.replace("pg_advisory_xact_lock", "removed_lock");
  documents.adr = documents.adr.replace("## 10. 2026-12-31 — Calendar AuthAuditEvent direct-append transition exception (G0 approved)", "removed_transition_exception");
  documents.adr = documents.adr.replace("必须移除 Calendar 对 `AuthAuditEvent` 的直接 INSERT", "removed_exit_condition");
  documents.gates = documents.gates.replace("Seed-admin protection", "Removed seed-admin protection");
  documents.blueprint = documents.blueprint.replace("G4 负责真实 schema/constraints/SQL", "Removed G4 runtime owner");
  documents.blueprint = documents.blueprint.replace("## 130.11 GOV-ARCH-010 — Calendar audit direct-append transition exception (2026-12-31)", "removed_transition_exception");
  documents.blueprint = documents.blueprint.replace("Stage 6/7 物理 DB 分离必须移除直接 INSERT", "removed_exit_condition");
  documents.adr = documents.adr.replace("- **SSO pool：** `max = 3`", "SSO pool: unspecified");
  documents.adr = documents.adr.replace("- **Calendar pool：** `max = 2`", "Calendar pool: unspecified");
  documents.adr = documents.adr.replaceAll("3 + 2 = 5", "3 + 2 = unknown");
  documents.gates = documents.gates.replaceAll("SSO runtime pool 必须显式配置 `max = 3`", "SSO runtime pool unspecified");
  documents.gates = documents.gates.replaceAll("Calendar runtime pool 必须显式配置 `max = 2`", "Calendar runtime pool unspecified");
  documents.gates = documents.gates.replaceAll("per-process PostgreSQL connection budget 必须为 `5`", "per-process PostgreSQL connection budget unspecified");
  documents.blueprint = documents.blueprint.replaceAll("SSO `max = 3`", "SSO pool unspecified");
  documents.blueprint = documents.blueprint.replaceAll("Calendar `max = 2`", "Calendar pool unspecified");
  documents.blueprint = documents.blueprint.replaceAll("per-process aggregate connection budget 为 `5`", "per-process aggregate connection budget unspecified");
  const errors = validateRegistrationSagaG3Contract(documents);
  assert.equal(errors.length, 16);
  assert.ok(errors.some(error => error.includes("pg_advisory_xact_lock")));
  assert.ok(errors.some(error => error.includes("Seed-admin protection")));
  assert.ok(errors.some(error => error.includes("G4 负责真实 schema/constraints/SQL")));
  assert.ok(errors.some(error => error.includes("- **SSO pool：** `max = 3`")));
  assert.ok(errors.some(error => error.includes("- **Calendar pool：** `max = 2`")));
  assert.ok(errors.some(error => error.includes("3 + 2 = 5")));
  assert.ok(errors.some(error => error.includes("SSO runtime pool 必须显式配置 `max = 3`")));
  assert.ok(errors.some(error => error.includes("Calendar runtime pool 必须显式配置 `max = 2`")));
  assert.ok(errors.some(error => error.includes("per-process PostgreSQL connection budget 必须为 `5`")));
  assert.ok(errors.some(error => error.includes("SSO `max = 3`")));
  assert.ok(errors.some(error => error.includes("Calendar `max = 2`")));
  assert.ok(errors.some(error => error.includes("per-process aggregate connection budget 为 `5`")));
  assert.ok(errors.some(error => error.includes("Calendar AuthAuditEvent direct-append transition exception")));
  assert.ok(errors.some(error => error.includes("必须移除 Calendar 对 `AuthAuditEvent` 的直接 INSERT")));
  assert.ok(errors.some(error => error.includes("Calendar audit direct-append transition exception")));
  assert.ok(errors.some(error => error.includes("Stage 6/7 物理 DB 分离必须移除直接 INSERT")));
});

test("rejects a regression that assigns PostgreSQL runtime behavior to G3", async () => {
  const documents = await readDocuments();
  documents.gates += "\nG3 必须实现真实 PostgreSQL 多连接并发行为";
  const errors = validateRegistrationSagaG3Contract(documents);
  assert.deepEqual(errors, ["G3 must not claim G4 PostgreSQL runtime behavior."]);
});
