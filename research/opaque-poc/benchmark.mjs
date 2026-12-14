import * as opaque from "@serenity-kit/opaque";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const iterations = Math.max(1, Number.parseInt(process.env.OPAQUE_BENCH_ITERATIONS ?? "3", 10));
const password = "Benchmark-only-password-!2026";
const identifiers = { client: "opaque-benchmark-user", server: "carve-time-calendar-benchmark" };

async function findPackageRoot(entry) {
  let current = dirname(fileURLToPath(entry));
  while (true) {
    try {
      const metadata = JSON.parse(await readFile(join(current, "package.json"), "utf8"));
      if (metadata.name === "@serenity-kit/opaque") return current;
    } catch {}
    const parent = dirname(current);
    if (parent === current) throw new Error("Unable to locate @serenity-kit/opaque package root");
    current = parent;
  }
}

async function directoryBytes(path) {
  let total = 0;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const target = join(path, entry.name);
    if (entry.isDirectory()) total += await directoryBytes(target);
    else if (entry.isFile()) total += (await readFile(target)).byteLength;
  }
  return total;
}

async function sample(index) {
  const userIdentifier = `opaque-benchmark-user-${index}`;
  const setup = opaque.server.createSetup();
  const stages = {};
  let start = performance.now();
  const { clientRegistrationState, registrationRequest } = opaque.client.startRegistration({ password });
  stages.clientRegistrationStartMs = performance.now() - start;
  start = performance.now();
  const { registrationResponse } = opaque.server.createRegistrationResponse({ serverSetup: setup, userIdentifier, registrationRequest });
  stages.serverRegistrationMs = performance.now() - start;
  start = performance.now();
  const { registrationRecord } = opaque.client.finishRegistration({ clientRegistrationState, registrationResponse, password, identifiers });
  stages.clientRegistrationFinishMs = performance.now() - start;
  start = performance.now();
  const { clientLoginState, startLoginRequest } = opaque.client.startLogin({ password });
  stages.clientLoginStartMs = performance.now() - start;
  start = performance.now();
  const { loginResponse, serverLoginState } = opaque.server.startLogin({ serverSetup: setup, userIdentifier, registrationRecord, startLoginRequest, identifiers });
  stages.serverLoginMs = performance.now() - start;
  start = performance.now();
  const clientResult = opaque.client.finishLogin({ clientLoginState, loginResponse, password, identifiers });
  stages.clientLoginFinishMs = performance.now() - start;
  if (!clientResult) throw new Error("OPAQUE benchmark login unexpectedly failed");
  start = performance.now();
  const serverResult = opaque.server.finishLogin({ finishLoginRequest: clientResult.finishLoginRequest, serverLoginState });
  stages.serverLoginFinishMs = performance.now() - start;
  if (!serverResult?.sessionKey) throw new Error("OPAQUE server did not derive a session key");
  stages.totalMs = Object.values(stages).reduce((sum, value) => sum + value, 0);
  return stages;
}

await opaque.ready;
const packageRoot = await findPackageRoot(import.meta.resolve("@serenity-kit/opaque"));
const packageBytes = await directoryBytes(packageRoot);
const memoryBefore = process.memoryUsage();
const results = [];
for (let i = 0; i < iterations + 1; i += 1) {
  const result = await sample(i);
  if (i > 0) results.push(result);
}
const memoryAfter = process.memoryUsage();
const fields = Object.keys(results[0]);
const averages = Object.fromEntries(fields.map((field) => [
  field, Number((results.reduce((sum, item) => sum + item[field], 0) / results.length).toFixed(2)),
]));
process.stdout.write(JSON.stringify({
  note: "Local Node.js measurements only; not browser/mobile measurements or a production capacity test.",
  node: process.version, platform: process.platform, architecture: process.arch,
  iterations, package: "@serenity-kit/opaque@1.1.0",
  installedPackageBytes: packageBytes,
  installedPackageMiB: Number((packageBytes / 1024 / 1024).toFixed(2)),
  averageTimingsMs: averages,
  memory: {
    rssBeforeBytes: memoryBefore.rss, rssAfterBytes: memoryAfter.rss,
    rssDeltaBytes: memoryAfter.rss - memoryBefore.rss,
    heapUsedBeforeBytes: memoryBefore.heapUsed, heapUsedAfterBytes: memoryAfter.heapUsed,
    heapUsedDeltaBytes: memoryAfter.heapUsed - memoryBefore.heapUsed,
  },
  samples: results,
}, null, 2) + "\n");
