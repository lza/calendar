import assert from "node:assert/strict";
import test from "node:test";
import { findTypeScriptSafetyFindings } from "../scripts/audit-typescript-safety";

test("TypeScript safety audit detects explicit any and assertions to any", () => {
  const source = [
    "type Payload = any;",
    "type Result = Promise<any>;",
    "const value = input as any;",
    "const other = <any>input;",
  ].join("\n");
  const findings = findTypeScriptSafetyFindings(source, "fixture.ts");
  assert.deepEqual(
    findings.map(({ category, line }) => ({ category, line })),
    [
      { category: "explicit-any", line: 1 },
      { category: "explicit-any", line: 2 },
      { category: "cast-as-any", line: 3 },
      { category: "explicit-any", line: 3 },
      { category: "cast-as-any", line: 4 },
      { category: "explicit-any", line: 4 },
    ],
  );
});

test("TypeScript safety audit detects suppression directives in line and block comments", () => {
  const source = [
    "// @ts-ignore",
    "/* @ts-nocheck */",
    "// @ts-expect-error -- legacy fixture",
    "// eslint-disable",
    "// eslint-disable-next-line @typescript-eslint/no-explicit-any",
    "// eslint-disable-line no-console",
  ].join("\n");
  const findings = findTypeScriptSafetyFindings(source, "fixture.ts");
  assert.deepEqual(
    findings.map(({ category, line }) => ({ category, line })),
    [
      { category: "typescript-suppression", line: 1 },
      { category: "typescript-suppression", line: 2 },
      { category: "typescript-suppression", line: 3 },
      { category: "eslint-suppression", line: 4 },
      { category: "eslint-suppression", line: 5 },
      { category: "eslint-suppression", line: 6 },
    ],
  );
});

test("TypeScript safety audit ignores directive-like text in strings and ordinary comments", () => {
  const source = [
    'const message = "@ts-ignore eslint-disable";',
    "// This comment discusses any but suppresses nothing.",
    "const value: unknown = message;",
  ].join("\n");
  assert.deepEqual(findTypeScriptSafetyFindings(source, "fixture.ts"), []);
});
