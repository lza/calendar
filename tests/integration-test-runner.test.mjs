import assert from "node:assert/strict";
import { test } from "node:test";
import { collectIntegrationRunnerFailures } from "../scripts/lib/integration-test-runner.mjs";

const success = { status: 0, signal: null, error: undefined };
const failure = { status: 1, signal: null, error: undefined };

test("returns no failures when tests and cleanup both succeed", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(success, success), []);
});

test("preserves the integration test failure when cleanup succeeds", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(failure, success), [
    { stage: "integration tests", kind: "exit", status: 1, signal: null },
  ]);
});

test("fails when cleanup fails after successful integration tests", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(success, failure), [
    { stage: "audit-trigger cleanup", kind: "exit", status: 1, signal: null },
  ]);
});

test("preserves both failures when tests and cleanup both fail", () => {
  assert.deepEqual(collectIntegrationRunnerFailures(failure, { status: 2, signal: null, error: undefined }), [
    { stage: "integration tests", kind: "exit", status: 1, signal: null },
    { stage: "audit-trigger cleanup", kind: "exit", status: 2, signal: null },
  ]);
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
