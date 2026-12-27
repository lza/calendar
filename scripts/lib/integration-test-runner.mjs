export function collectIntegrationRunnerFailures(testResult, cleanupResult) {
  const failures = [];

  for (const [stage, result] of [
    ["integration tests", testResult],
    ["audit-trigger cleanup", cleanupResult],
  ]) {
    if (result.error) {
      failures.push({
        stage,
        kind: "spawn",
        message: result.error.message,
      });
    } else if (result.status !== 0) {
      failures.push({
        stage,
        kind: "exit",
        status: result.status,
        signal: result.signal ?? null,
      });
    }
  }

  return failures;
}
