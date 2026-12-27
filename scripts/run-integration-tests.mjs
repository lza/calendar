import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { resolve } from "node:path";
import { collectIntegrationRunnerFailures } from "./lib/integration-test-runner.mjs";

const files = (await readdir("tests"))
  .filter((name) => name.endsWith(".integration.test.ts"))
  .sort()
  .map((name) => resolve("tests", name));

const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", ...files],
  { stdio: "inherit", env: process.env },
);
const cleanup = spawnSync(
  process.execPath,
  ["scripts/cleanup-test-audit-triggers.mjs"],
  { stdio: "inherit", env: process.env },
);

const failures = collectIntegrationRunnerFailures(result, cleanup);
for (const failure of failures) {
  if (failure.kind === "spawn") {
    console.error(`Integration runner ${failure.stage} failed to start: ${failure.message}`);
  } else {
    console.error(
      `Integration runner ${failure.stage} failed: status=${failure.status ?? "null"}, signal=${failure.signal ?? "none"}`,
    );
  }
}

if (failures.some((failure) => failure.stage === "audit-trigger cleanup")) {
  console.error("Test audit-trigger cleanup failed; inspect the disposable test database before reuse.");
}

process.exitCode = failures.length === 0 ? 0 : 1;
