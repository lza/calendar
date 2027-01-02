import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { resolve } from "node:path";
import { collectIntegrationRunnerFailures } from "./lib/integration-test-runner.mjs";

const opaqueHttpSuite = "tests/opaque-login-http.integration.test.ts";
const appRuntimeSuite = "tests/app-owned-runtime.integration.test.ts";
const ssoRequestRuntimeSuite = "tests/sso-request-rate-limit-runtime.integration.test.ts";
const appRuntimePreloads = [
  "./apps/sso/tests/runtime-test-bridge.ts",
  "./apps/calendar/tests/runtime-test-bridge.ts",
];
const files = (await readdir("tests"))
  .filter((name) => name.endsWith(".integration.test.ts"))
  .sort()
  .map((name) => resolve("tests", name));

const opaqueHttpFile = resolve(opaqueHttpSuite);
const appRuntimeFile = resolve(appRuntimeSuite);
const ssoRequestRuntimeFile = resolve(ssoRequestRuntimeSuite);
const coreFiles = files.filter((file) =>
  file !== opaqueHttpFile && file !== appRuntimeFile && file !== ssoRequestRuntimeFile
);
const coreResult = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", ...coreFiles],
  { stdio: "inherit", env: process.env },
);

// App-owned SSO and Calendar pools run in a dedicated child process after
// legacy-root integration tests have exited.
const appRuntimeResult = files.includes(appRuntimeFile)
  ? spawnSync(
      process.execPath,
      [
        "--import", "tsx",
        ...appRuntimePreloads.flatMap((modulePath) => ["--import", modulePath]),
        "--test", appRuntimeFile,
      ],
      { stdio: "inherit", env: { ...process.env, DATABASE_POOL_MAX: "1" } },
    )
  : { status: 0, signal: null, error: undefined };

// The request-rate-limit runtime uses its own one-connection Pool and dedicated
// database role; isolate it from both legacy and App-owned runtime processes.
const ssoRequestRuntimeResult = files.includes(ssoRequestRuntimeFile)
  ? spawnSync(
      process.execPath,
      [
        "--import", "tsx",
        "--import", "./apps/sso/tests/request-rate-limit-runtime-test-bridge.ts",
        "--test", ssoRequestRuntimeFile,
      ],
      { stdio: "inherit", env: process.env },
    )
  : { status: 0, signal: null, error: undefined };

// This suite starts a separate Next.js process and commits real HTTP audit rows.
// Run it after rollback-transaction integration tests to avoid contaminating
// global audit assertions in concurrently executing test files.
const opaqueHttpResult = files.includes(opaqueHttpFile)
  ? spawnSync(
      process.execPath,
      ["--import", "tsx", "--test", opaqueHttpFile],
      { stdio: "inherit", env: process.env },
    )
  : { status: 0, signal: null, error: undefined };

const cleanup = spawnSync(
  process.execPath,
  ["scripts/cleanup-test-audit-triggers.mjs"],
  { stdio: "inherit", env: process.env },
);

const failures = collectIntegrationRunnerFailures(
  [
    ["integration tests", coreResult],
    ["isolated App-owned runtime tests", appRuntimeResult],
    ["isolated SSO request-rate-limit runtime tests", ssoRequestRuntimeResult],
    ["isolated OPAQUE HTTP tests", opaqueHttpResult],
  ],
  cleanup,
);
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
