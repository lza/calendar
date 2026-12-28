import assert from "node:assert/strict";
import { test } from "node:test";
import { collectIntegrationRunnerFailures } from "../scripts/lib/integration-test-runner.mjs";

const success = { status: 0, signal: null, error: undefined };
const failure = { status: 1, signal: null, error: undefined };

test("returns no failures when test groups and cleanup all succeed", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      [["integration tests", success], ["isolated OPAQUE HTTP tests", success]],
      success,
    ),
    [],
  );
});

test("preserves the integration test failure when cleanup succeeds", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(failure, success), [
    { stage: "integration tests", kind: "exit", status: 1, signal: null },
  ]);
});

test("preserves failures from both sequential test groups", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      [["integration tests", failure], ["isolated OPAQUE HTTP tests", { status: 2, signal: null, error: undefined }]],
      success,
    ),
    [
      { stage: "integration tests", kind: "exit", status: 1, signal: null },
      { stage: "isolated OPAQUE HTTP tests", kind: "exit", status: 2, signal: null },
    ],
  );
});

test("fails when cleanup fails after successful integration tests", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(success, failure), [
    { stage: "audit-trigger cleanup", kind: "exit", status: 1, signal: null },
  ]);
});

test("preserves both test-group and cleanup failures", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      [["integration tests", failure], ["isolated OPAQUE HTTP tests", success]],
      { status: 2, signal: null, error: undefined },
    ),
    [
      { stage: "integration tests", kind: "exit", status: 1, signal: null },
      { stage: "audit-trigger cleanup", kind: "exit", status: 2, signal: null },
    ],
  );
});

test("preserves a test-runner spawn error when cleanup succeeds", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      { status: null, signal: null, error: new Error("test runner spawn failed") },
      success,
    ),
    [{ stage: "integration tests", kind: "spawn", message: "test runner spawn failed" }],
  );
});

test("preserves a sequential HTTP test spawn error", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      [["integration tests", success], ["isolated OPAQUE HTTP tests", { status: null, signal: null, error: new Error("HTTP test runner spawn failed") }]],
      success,
    ),
    [{ stage: "isolated OPAQUE HTTP tests", kind: "spawn", message: "HTTP test runner spawn failed" }],
  );
});

test("preserves a cleanup spawn error when integration tests succeed", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      success,
      { status: null, signal: null, error: new Error("cleanup spawn failed") },
    ),
    [{ stage: "audit-trigger cleanup", kind: "spawn", message: "cleanup spawn failed" }],
  );
});

test("preserves both spawn errors", () => {
  const testError = new Error("test runner spawn failed");
  const cleanupError = new Error("cleanup spawn failed");
  assert.deepEqual(
    collectIntegrationRunnerFailures(
      { status: null, signal: null, error: testError },
      { status: null, signal: null, error: cleanupError },
    ),
    [
      { stage: "integration tests", kind: "spawn", message: "test runner spawn failed" },
      { stage: "audit-trigger cleanup", kind: "spawn", message: "cleanup spawn failed" },
    ],
  );
});

test("treats a signalled child process as a failure", () => {
  assert.deepEqual(
    collectIntegrationRunnerFailures({ status: null, signal: "SIGTERM", error: undefined }, success),
    [{ stage: "integration tests", kind: "exit", status: null, signal: "SIGTERM" }],
  );
});
