export function collectIntegrationRunnerFailures(testResults, cleanupResult) {
  const failures = [];
  const stages = Array.isArray(testResults)
    ? testResults
    : [["integration tests", testResults]];

  for (const [stage, result] of [
    ...stages,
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
