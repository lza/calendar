import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import * as opaque from "@serenity-kit/opaque";
import {
  OPAQUE_IDENTIFIERS,
  OPAQUE_KEY_STRETCHING,
} from "../lib/security/opaque-identifiers";

const ITERATIONS_PER_ENTRYPOINT = 5_000;
const MAX_RSS_BYTES = 1024 * 1024 * 1024;
const CHILD_TIMEOUT_MS = 10 * 60 * 1000;

// Password inputs are opaque byte strings at this API boundary: the SDK accepts
// arbitrary strings (including the empty string). Keep password type-confusion
// cases separate from malformed protocol-message encodings.
const malformedPasswordValues: unknown[] = [
  null,
  undefined,
  0,
  1,
  {},
  [],
];

const malformedMessageValues: unknown[] = [
  null,
  undefined,
  0,
  1,
  {},
  [],
  "",
  "!",
  "not-base64url",
  "A".repeat(64),
  "AA==",
  "%%%___",
];

function sampleMemory(baseline: number, label: string) {
  const rss = process.memoryUsage().rss;
  if (rss > MAX_RSS_BYTES || rss - baseline > 512 * 1024 * 1024) {
    throw new Error(`OPAQUE malformed-input stress exceeded the RSS guard during ${label}`);
  }
}

function invokeMalformed(
  label: string,
  iterations: number,
  operation: (value: unknown) => unknown,
  baseline: number,
  values: unknown[] = malformedMessageValues,
) {
  let rejected = 0;
  for (let i = 0; i < iterations; i += 1) {
    let result: unknown;
    let threw = false;
    try {
      result = operation(values[i % values.length]);
    } catch {
      threw = true;
    }
    if (!threw && result !== undefined && result !== null && result !== false) {
      throw new Error(`OPAQUE unexpectedly accepted malformed input at ${label} iteration ${i + 1}`);
    }
    if (threw) rejected += 1;
    if ((i + 1) % 250 === 0) sampleMemory(baseline, label);
  }
  process.stdout.write(JSON.stringify({ entrypoint: label, iterations, exceptionsCaught: rejected }) + "\n");
}

const entrypoints = [
  "client.startRegistration",
  "client.startLogin",
  "client.finishRegistration",
  "client.finishLogin",
  "server.createRegistrationResponse",
  "server.startLogin",
  "server.finishLogin",
] as const;

type Entrypoint = (typeof entrypoints)[number];

async function runChild(entrypoint: Entrypoint) {
  await opaque.ready;
  const serverSetup = opaque.server.createSetup();
  const password = randomBytes(24).toString("base64url");
  const userIdentifier = randomUUID();

  const registration = opaque.client.startRegistration({ password });
  const registrationResponse = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier,
    registrationRequest: registration.registrationRequest,
  });
  const registrationRecord = opaque.client.finishRegistration({
    clientRegistrationState: registration.clientRegistrationState,
    registrationResponse: registrationResponse.registrationResponse,
    password,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  }).registrationRecord;

  const login = opaque.client.startLogin({ password });
  const loginResponse = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest: login.startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const finishLogin = opaque.client.finishLogin({
    clientLoginState: login.clientLoginState,
    loginResponse: loginResponse.loginResponse,
    password,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(finishLogin);
  const baseline = process.memoryUsage().rss;

  switch (entrypoint) {
    case "client.startRegistration":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.client.startRegistration({ password: value as string }), baseline, malformedPasswordValues);
      break;
    case "client.startLogin":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.client.startLogin({ password: value as string }), baseline, malformedPasswordValues);
      break;
    case "client.finishRegistration":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.client.finishRegistration({
          // OPAQUE client state is single-ceremony state; never reuse it across fuzz iterations.
          clientRegistrationState: opaque.client.startRegistration({ password }).clientRegistrationState,
          registrationResponse: value as string,
          password: null as never,
          identifiers: OPAQUE_IDENTIFIERS,
          keyStretching: OPAQUE_KEY_STRETCHING,
        }), baseline);
      break;
    case "client.finishLogin":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.client.finishLogin({
          // OPAQUE client state is single-ceremony state; never reuse it across fuzz iterations.
          clientLoginState: opaque.client.startLogin({ password }).clientLoginState,
          loginResponse: value as string,
          password: null as never,
          identifiers: OPAQUE_IDENTIFIERS,
          keyStretching: OPAQUE_KEY_STRETCHING,
        }), baseline);
      break;
    case "server.createRegistrationResponse":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.server.createRegistrationResponse({
          serverSetup,
          userIdentifier,
          registrationRequest: value as string,
        }), baseline);
      break;
    case "server.startLogin":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.server.startLogin({
          serverSetup,
          userIdentifier,
          registrationRecord,
          startLoginRequest: value as string,
          identifiers: OPAQUE_IDENTIFIERS,
        }), baseline);
      break;
    case "server.finishLogin":
      invokeMalformed(entrypoint, ITERATIONS_PER_ENTRYPOINT, (value) =>
        opaque.server.finishLogin({
          finishLoginRequest: value as string,
          serverLoginState: loginResponse.serverLoginState,
        }), baseline);
      break;
  }

  // Each entrypoint runs in its own process. This valid ceremony detects whether
  // that entrypoint's malformed-input handling leaves its WASM instance unusable.
  const recoveryPassword = randomBytes(24).toString("base64url");
  const recoveryUserId = randomUUID();
  const recoveryRegistration = opaque.client.startRegistration({ password: recoveryPassword });
  const recoveryRegistrationResponse = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier: recoveryUserId,
    registrationRequest: recoveryRegistration.registrationRequest,
  });
  const recoveryRecord = opaque.client.finishRegistration({
    clientRegistrationState: recoveryRegistration.clientRegistrationState,
    registrationResponse: recoveryRegistrationResponse.registrationResponse,
    password: recoveryPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  }).registrationRecord;
  const recoveryLogin = opaque.client.startLogin({ password: recoveryPassword });
  const recoveryLoginResponse = opaque.server.startLogin({
    serverSetup,
    userIdentifier: recoveryUserId,
    registrationRecord: recoveryRecord,
    startLoginRequest: recoveryLogin.startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const recoveryClientResult = opaque.client.finishLogin({
    clientLoginState: recoveryLogin.clientLoginState,
    loginResponse: recoveryLoginResponse.loginResponse,
    password: recoveryPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(recoveryClientResult, "valid client login must still work after malformed-input stress");
  const recoveryServerResult = opaque.server.finishLogin({
    finishLoginRequest: recoveryClientResult.finishLoginRequest,
    serverLoginState: recoveryLoginResponse.serverLoginState,
  });
  assert.equal(recoveryClientResult.sessionKey, recoveryServerResult.sessionKey);
  sampleMemory(baseline, "post-stress valid recovery ceremony");
  process.stdout.write(JSON.stringify({
    result: "passed",
    entrypoint,
    malformedCalls: ITERATIONS_PER_ENTRYPOINT,
    recoveryHandshake: "passed",
    rssBytes: process.memoryUsage().rss,
  }) + "\n");
}

async function runParent() {
  for (const entrypoint of entrypoints) {
    const child = spawn(process.execPath, [
      "--max-old-space-size=512",
      "--import",
      "tsx",
      fileURLToPath(import.meta.url),
      "--child",
      entrypoint,
    ], {
      cwd: process.cwd(),
      // Do not pass database URLs, AUTH_KEY_FILE, or application secrets to the stress child.
      env: { PATH: process.env.PATH ?? "", NODE_ENV: "test" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => { stdout = (stdout + chunk).slice(-20_000); });
    child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-8_000); });

    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, CHILD_TIMEOUT_MS);

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    }).finally(() => clearTimeout(timeout));

    if (timedOut) throw new Error(`OPAQUE stress child for ${entrypoint} exceeded the 10-minute timeout`);
    if (exitCode !== 0) {
      throw new Error(`OPAQUE stress child for ${entrypoint} failed (exit ${exitCode}). stdout: ${stdout}\nstderr: ${stderr}`);
    }
    const lines = stdout.trim().split("\n").filter(Boolean);
    const summary = JSON.parse(lines.at(-1) ?? "{}") as {
      result?: string;
      entrypoint?: string;
      malformedCalls?: number;
      recoveryHandshake?: string;
    };
    assert.equal(summary.result, "passed");
    assert.equal(summary.entrypoint, entrypoint);
    assert.equal(summary.malformedCalls, ITERATIONS_PER_ENTRYPOINT);
    assert.equal(summary.recoveryHandshake, "passed");
    process.stdout.write(stdout);
  }
  process.stdout.write("OPAQUE malformed-input stress passed in seven isolated child processes.\n");
}

if (process.argv.includes("--child")) {
  const entrypoint = process.argv.at(-1);
  assert.ok(entrypoints.includes(entrypoint as Entrypoint), "child must receive a known entrypoint");
  await runChild(entrypoint as Entrypoint);
} else {
  await runParent();
}
