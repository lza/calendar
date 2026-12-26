import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { resolve } from "node:path";
const files = (await readdir("tests")).filter((name) => name.endsWith(".integration.test.ts")).sort().map((name) => resolve("tests", name));
const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], { stdio: "inherit", env: process.env });
const cleanup = spawnSync(process.execPath, ["scripts/cleanup-test-audit-triggers.mjs"], { stdio: "inherit", env: process.env });
if (result.error) throw result.error;
if (cleanup.error) throw cleanup.error;
if (cleanup.status !== 0) { console.error("Test audit-trigger cleanup failed; inspect the disposable test database before reuse."); process.exitCode = cleanup.status ?? 1; }
else process.exitCode = result.status ?? 1;
