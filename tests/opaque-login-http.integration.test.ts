import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID, webcrypto } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { chmod, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import * as opaque from "@serenity-kit/opaque";
import { and, eq, sql } from "drizzle-orm";
import { db as drizzleDb } from "../lib/db/client";
import { authAuditEvent, authDevice, authSession, deviceEnrollmentChallenge, opaqueAccountRecovery, opaqueAccountRecoveryToken, opaqueRecoveryCode, opaqueRecoveryRegistrationChallenge, opaqueRegistrationChallenge, passwordResetToken, user, userCredential } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { hashOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code";
import "./helpers/install-audit-failure-trigger";
import {
  OPAQUE_DUMMY_USER_IDENTIFIER,
  OPAQUE_IDENTIFIERS,
  OPAQUE_KEY_STRETCHING,
} from "../lib/security/opaque-identifiers";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const explicitlyEnabled = process.env.OPAQUE_HTTP_TEST_ENABLED === "true";
const canUseFileKeyProvider =
  typeof process.geteuid === "function" && process.geteuid() !== 0;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function decodeQuotedPrintable(value: string): string {
  const input = Buffer.from(value, "utf8");
  const output: number[] = [];
  const isHexDigit = (byte: number | undefined) => byte !== undefined &&
    ((byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x46) || (byte >= 0x61 && byte <= 0x66));

  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === 0x3d) {
      if (input[index + 1] === 0x0d && input[index + 2] === 0x0a) {
        index += 2;
        continue;
      }
      const high = input[index + 1];
      const low = input[index + 2];
      if (high !== undefined && low !== undefined && isHexDigit(high) && isHexDigit(low)) {
        output.push(Number.parseInt(String.fromCharCode(high, low), 16));
        index += 2;
        continue;
      }
    }
    const byte = input[index];
    if (byte !== undefined) output.push(byte);
  }

  return Buffer.from(output).toString("utf8");
}

async function reservePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to reserve an HTTP test port");
  const port = address.port;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(child: ChildProcess, url: string) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("Isolated Next.js server exited before becoming ready");
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (response.status > 0) return;
    } catch {
      // The dev server is still compiling or binding its local port.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for the isolated Next.js HTTP server");
}

async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const forceKill = setTimeout(() => child.kill("SIGKILL"), 8_000);
    child.once("close", () => {
      clearTimeout(forceKill);
      resolve();
    });
    child.kill("SIGTERM");
  });
}


async function startSmtpSink(): Promise<{ port: number; messages: string[]; commands: string[]; connections: number; diagnostics: () => string; close: () => Promise<void> }> {
  const messages: string[] = [];
  const commands: string[] = [];
  let connections = 0;
  let dataModeEverEntered = false;
  let dataChunkCount = 0;
  let maxDataBufferLength = 0;
  let lastDataTailHex = "";
  let terminatorDetected = false;
  let socketClosed = false;
  let socketEnded = false;
  const server = createServer((socket) => {
    connections += 1;
    let buffer = "";
    let dataMode = false;
    let authLoginStep = 0;
    let authPlainStep = false;
    let messageLines: string[] = [];
    socket.write("220 localhost ESMTP ready\r\n");
    socket.on("end", () => { socketEnded = true; });
    socket.on("close", () => { socketClosed = true; });
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let boundary = buffer.indexOf("\r\n");
      while (boundary >= 0 || dataMode) {
        if (dataMode) {
          dataChunkCount += 1;
          maxDataBufferLength = Math.max(maxDataBufferLength, buffer.length);
          lastDataTailHex = Buffer.from(buffer.slice(-16), "utf8").toString("hex");
          const terminator = buffer.indexOf("\r\n.\r\n");
          if (terminator < 0) break;
          terminatorDetected = true;
          const payload = buffer.slice(0, terminator);
          const unstuffedPayload = payload.split("\r\n").map((line) => line.startsWith("..") ? line.slice(1) : line).join("\r\n");
          // Nodemailer emits UTF-8 multipart alternatives using quoted-printable.
          // Decode transfer encoding before asserting on the human-readable reset URL.
          messages.push(decodeQuotedPrintable(unstuffedPayload));
          buffer = buffer.slice(terminator + 5);
          messageLines = [];
          dataMode = false;
          socket.write("250 2.0.0 message accepted\r\n");
          boundary = buffer.indexOf("\r\n");
          continue;
        }
        if (boundary < 0) break;
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        commands.push(/^AUTH\s/i.test(line) ? line.split(/\s+/).slice(0, 2).join(" ") : line.split(/\s+/)[0] ?? "");
        if (authPlainStep) {
          authPlainStep = false;
          socket.write("235 2.7.0 authentication successful\r\n");
        } else if (authLoginStep === 1) {
          authLoginStep = 2;
          socket.write("334 UGFzc3dvcmQ6\r\n");
        } else if (authLoginStep === 2) {
          authLoginStep = 0;
          socket.write("235 2.7.0 authentication successful\r\n");
        } else if (/^EHLO\s/i.test(line) || /^HELO\s/i.test(line)) {
          socket.write("250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 10485760\r\n");
        } else if (/^AUTH PLAIN\s+\S+/i.test(line)) {
          socket.write("235 2.7.0 authentication successful\r\n");
        } else if (/^AUTH PLAIN$/i.test(line)) {
          authPlainStep = true;
          socket.write("334 \r\n");
        } else if (/^AUTH LOGIN$/i.test(line)) {
          authLoginStep = 1;
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (/^MAIL FROM:/i.test(line) || /^RCPT TO:/i.test(line)) {
          socket.write("250 2.1.0 ok\r\n");
        } else if (/^DATA$/i.test(line)) {
          dataMode = true;
          dataModeEverEntered = true;
          messageLines = [];
          socket.write("354 end with <CRLF>.<CRLF>\r\n");
        } else if (/^RSET$/i.test(line) || /^NOOP$/i.test(line)) {
          socket.write("250 2.0.0 ok\r\n");
        } else if (/^QUIT$/i.test(line)) {
          socket.write("221 2.0.0 bye\r\n");
          socket.end();
        } else if (/^STARTTLS$/i.test(line)) {
          socket.write("454 4.7.0 TLS unavailable in isolated test sink\r\n");
        } else {
          socket.write("250 2.0.0 ok\r\n");
        }
        boundary = buffer.indexOf("\r\n");
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to start isolated SMTP sink");
  return {
    port: address.port,
    messages,
    commands,
    get connections() { return connections; },
    diagnostics: () => JSON.stringify({ dataModeEverEntered, dataChunkCount, maxDataBufferLength, lastDataTailHex, terminatorDetected, socketEnded, socketClosed }),
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

async function waitForCondition(condition: () => Promise<boolean>, description: string) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for " + description);
}

test("OPAQUE login HTTP routes issue a cookie only for a valid single-use challenge", {
  skip: !explicitlyEnabled || !databaseUrl || !canUseFileKeyProvider,
  timeout: 180_000,
}, async () => {
  if (!databaseUrl) return;
  await opaque.ready;

  const db = drizzleDb;
  const databaseFutureDate = async () => {
    const result = await db.execute(sql`SELECT clock_timestamp() + INTERVAL '5 minutes' AS "expiresAt"`);
    const value = (result.rows[0] as { expiresAt?: Date | string } | undefined)?.expiresAt;
    if (!value) throw new Error("Unable to calculate test session expiry");
    return value instanceof Date ? value : new Date(value);
  };
  const userIds: string[] = [];
  // FileKeyProvider rejects symlinked directory paths. macOS may expose
  // os.tmpdir() through a symlink (for example /var -> /private/var), so
  // canonicalize the isolated test directory before passing its key file path.
  const keyDirectory = await realpath(await mkdtemp(path.join(tmpdir(), "carve-opaque-http-")));
  const keyFile = path.join(keyDirectory, "auth-keys.json");
  const distDir = ".next-opaque-http-" + randomUUID();
  const port = await reservePort();
  const baseUrl = `http://localhost:${port}`;
  const testIp = `198.51.100.${1 + Math.floor(Math.random() * 253)}`;
  let child: ChildProcess | undefined;
  let serverOutput = "";
  const appendServerOutput = (chunk: Buffer | string) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-24_000);
  };

  const password = randomBytes(24).toString("base64url");
  const serverSetup = opaque.server.createSetup();
  const dummyPassword = randomBytes(32).toString("base64url");
  const dummyRegistration = opaque.client.startRegistration({ password: dummyPassword });
  const dummyResponse = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier: OPAQUE_DUMMY_USER_IDENTIFIER,
    registrationRequest: dummyRegistration.registrationRequest,
  });
  const dummyRecord = opaque.client.finishRegistration({
    clientRegistrationState: dummyRegistration.clientRegistrationState,
    registrationResponse: dummyResponse.registrationResponse,
    password: dummyPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  }).registrationRecord;

  const createOpaqueUser = async (email: string, userPassword: string) => {
    const id = randomUUID();
    const registration = opaque.client.startRegistration({ password: userPassword });
    const response = opaque.server.createRegistrationResponse({
      serverSetup,
      userIdentifier: id,
      registrationRequest: registration.registrationRequest,
    });
    const record = opaque.client.finishRegistration({
      clientRegistrationState: registration.clientRegistrationState,
      registrationResponse: response.registrationResponse,
      password: userPassword,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    }).registrationRecord;
    assert.match(record, /^[A-Za-z0-9_-]+$/);
    const recordBytes = Buffer.from(record, "base64url");
    assert.equal(recordBytes.toString("base64url"), record);
    await createUserWithCredential( {
      id,
      email,
      // Simulate the controlled rollback window: an OPAQUE account may
      // still retain its old scrypt hash, but password login must reject it.
      passwordHash: await hashPassword(userPassword),
    }, {
      authScheme: "OPAQUE",
      // Match production registration routes: persist decoded binary bytes.
      opaqueRecord: recordBytes,
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 4,
    });
    const storedCredentialRows = await db.select({ opaqueRecord: userCredential.opaqueRecord }).from(userCredential).where(eq(userCredential.userId, id));
    const storedCredential = requiredAt(storedCredentialRows, 0);
    assert.deepEqual(Buffer.from(storedCredential.opaqueRecord ?? []), recordBytes);
    recordBytes.fill(0);
    userIds.push(id);
    return { id, email, password: userPassword };
  };

  const jsonRequest = (url: string, body: unknown) => fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Node's fetch does not automatically send browser Fetch Metadata.
      // Exercise the proxy's explicit same-origin metadata fallback instead
      // of assuming Next's normalized request origin matches the raw URL host.
      "Sec-Fetch-Site": "same-origin",
      "X-Real-IP": testIp,
    },
    body: JSON.stringify(body),
  });

  const startLogin = async (account: { email: string; password: string }) => {
    const client = opaque.client.startLogin({ password: account.password });
    const response = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: account.email,
      startLoginRequest: client.startLoginRequest,
    });
    const responseBody = await response.text();
    assert.equal(
      response.status,
      200,
      `OPAQUE login start returned ${response.status}: ${responseBody}\nNext.js server output:\n${serverOutput}`,
    );
    const payload = JSON.parse(responseBody) as {
      challengeId: string;
      loginResponse: string;
      identifiers: typeof OPAQUE_IDENTIFIERS;
    };
    assert.match(payload.challengeId, /^[0-9a-f-]{36}$/i);
    assert.deepEqual(payload.identifiers, OPAQUE_IDENTIFIERS);
    const finish = opaque.client.finishLogin({
      clientLoginState: client.clientLoginState,
      loginResponse: payload.loginResponse,
      password: account.password,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    });
    assert.ok(finish && typeof finish.finishLoginRequest === "string");
    return { challengeId: payload.challengeId, finishLoginRequest: finish.finishLoginRequest };
  };

  const smtpSink = await startSmtpSink();

  try {
    await writeFile(keyFile, JSON.stringify({
      version: 1,
      activeKekId: "opaque-http-test-kek",
      keys: [
        {
          keyId: "opaque-http-test-kek",
          purpose: "KEK",
          algorithm: "AES-256-GCM",
          material: randomBytes(32).toString("base64"),
        },
        {
          keyId: "opaque-ristretto255-v1",
          purpose: "OPAQUE_SERVER_SETUP",
          algorithm: "OPAQUE_RISTRETTO255_SETUP_V1",
          material: Buffer.from(serverSetup, "utf8").toString("base64"),
        },
        {
          keyId: "opaque-ristretto255-dummy-v1",
          purpose: "OPAQUE_DUMMY_RECORD",
          algorithm: "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1",
          material: Buffer.from(dummyRecord, "utf8").toString("base64"),
        },
      ],
    }), { mode: 0o600 });
    await chmod(keyFile, 0o600);

    const account = await createOpaqueUser(
      `opaque-http-${randomUUID()}@example.invalid`,
      password,
    );
    const passwordAuditFailurePassword = randomBytes(24).toString("base64url");
    const passwordAuditFailureUser = requiredAt(await db.insert(user).values({
      id: randomUUID(),
      email: `legacy-password-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(passwordAuditFailurePassword),
      updatedAt: new Date(),
    }).returning({ id: user.id, email: user.email }), 0);
    userIds.push(passwordAuditFailureUser.id);
    const passwordAuditFailureToken = randomBytes(32).toString("hex");
    const passwordAuditFailureTokenHash = hashToken(passwordAuditFailureToken);
    await db.insert(passwordResetToken).values({
      id: randomUUID(),
      userId: passwordAuditFailureUser.id,
      tokenHash: passwordAuditFailureTokenHash,
      expiresAt: await databaseFutureDate(),
    });
    const passwordAuditFailureSpec = Buffer.from(JSON.stringify([{
      table: "AuthAuditEvent",
      userId: passwordAuditFailureUser.id,
      eventType: "PASSWORD_CHANGED",
      message: "injected HTTP password change audit failure",
    }]), "utf8").toString("base64");

    const launchServer = () => {
      const server = spawn(process.execPath, [
        path.join(process.cwd(), "node_modules/next/dist/bin/next"),
        "dev",
        "--hostname", "127.0.0.1",
        "--port", String(port),
      ], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          APP_URL: baseUrl,
          AUTH_KEY_FILE: keyFile,
          AUTH_TRUSTED_CLIENT_IP_HEADER: "x-real-ip",
          PGOPTIONS: [process.env["PGOPTIONS"]?.trim(), "-c carve_time.audit_failure_b64=" + passwordAuditFailureSpec].filter(Boolean).join(" "),
          OPAQUE_PROTOTYPE_ENABLED: "true",
          NEXT_DIST_DIR: distDir,
          NEXT_TELEMETRY_DISABLED: "1",
          SMTP_HOST: "127.0.0.1",
          SMTP_PORT: String(smtpSink.port),
          SMTP_SECURE: "false",
          SMTP_USER: "opaque-http-test",
          SMTP_PASS: "opaque-http-test-secret",
          SMTP_FROM: "no-reply@example.invalid",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      server.stdout?.on("data", appendServerOutput);
      server.stderr?.on("data", appendServerOutput);
      return server;
    };

    child = launchServer();
    await waitForServer(child, baseUrl);

    // An actual HTTP password change must fail closed when PASSWORD_CHANGED
    // cannot be appended: every credential/session/reset-token mutation shares
    // the service transaction with that immutable audit event.
    const failedPasswordLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: passwordAuditFailureUser.email,
      password: passwordAuditFailurePassword,
    });
    assert.equal(failedPasswordLogin.status, 200);
    const failedPasswordCookie = failedPasswordLogin.headers.get("set-cookie");
    assert.ok(failedPasswordCookie);
    const failedPasswordCookiePair = failedPasswordCookie.split(";")[0];
    assert.ok(failedPasswordCookiePair);
    assert.match(failedPasswordCookiePair, /^calendar_auth=[a-f0-9]{64}$/i);
    const failedPasswordSessionToken = failedPasswordCookiePair.slice("calendar_auth=".length);
    const failedPasswordSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(failedPasswordSessionToken))), 0);
    assert.equal(failedPasswordSession.revokedAt, null);
    const passwordHashBeforeAuditFailure = requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, passwordAuditFailureUser.id)), 0).passwordHash;
    const passwordFailureResponse = await fetch(`${baseUrl}/api/account/password`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: failedPasswordCookiePair,
      },
      body: JSON.stringify({
        currentPassword: passwordAuditFailurePassword,
        newPassword: "Aa1-" + randomBytes(24).toString("base64url"),
      }),
    });
    assert.equal(passwordFailureResponse.status, 500);
    assert.deepEqual(await passwordFailureResponse.json(), { message: "密码修改失败，请稍后重试" });
    assert.equal(passwordFailureResponse.headers.get("set-cookie"), null);
    assert.equal(requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, passwordAuditFailureUser.id)), 0).passwordHash, passwordHashBeforeAuditFailure);
    assert.equal((await db.select({ id: userCredential.id }).from(userCredential)
      .where(eq(userCredential.userId, passwordAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.tokenHash, passwordAuditFailureTokenHash))).length, 1);
    const preservedFailedPasswordSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.id, failedPasswordSession.id)), 0);
    assert.equal(preservedFailedPasswordSession.revokedAt, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, passwordAuditFailureUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
    ))).length, 0);

    // All four public password-auth endpoints must enforce the shared 16 KiB
    // body limit before schema parsing or password/database work.
    const oversizedJson = JSON.stringify({ payload: "x".repeat(16 * 1024) });
    assert.ok(Buffer.byteLength(oversizedJson, "utf8") > 16 * 1024);
    for (const route of [
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/forgot-password",
      "/api/auth/reset-password",
    ]) {
      const accountResponse: Response = await fetch(`${baseUrl}${route}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "same-origin",
          "X-Real-IP": testIp,
        },
        body: oversizedJson,
      });
      assert.equal(accountResponse.status, 413, `${route} must reject request bodies over 16 KiB`);
      assert.deepEqual(await accountResponse.json(), { message: "请求内容过大" });
    }

    // Wrong JSON shapes must be rejected by the route schema before any OPAQUE SDK call.
    const malformedStartBodies: unknown[] = [
      null,
      7,
      [],
      { email: `opaque-shape-${randomUUID()}@example.invalid`, startLoginRequest: null },
      { email: `opaque-shape-${randomUUID()}@example.invalid` },
      { email: `opaque-shape-${randomUUID()}@example.invalid`, startLoginRequest: "YQ==", unexpected: true },
    ];
    for (const malformedBody of malformedStartBodies) {
      const response = await jsonRequest(
        `${baseUrl}/api/auth/opaque/login/start`,
        malformedBody,
      );
      assert.equal(response.status, 422, `malformed login/start shape should be rejected: ${JSON.stringify(malformedBody)}`);
    }

    const malformedFinishBodies: unknown[] = [
      null,
      7,
      [],
      {
        email: `opaque-shape-${randomUUID()}@example.invalid`,
        challengeId: randomUUID(),
        finishLoginRequest: null,
      },
      {
        email: `opaque-shape-${randomUUID()}@example.invalid`,
        challengeId: randomUUID(),
      },
      {
        email: `opaque-shape-${randomUUID()}@example.invalid`,
        challengeId: randomUUID(),
        finishLoginRequest: "YQ==",
        unexpected: true,
      },
    ];
    for (const malformedBody of malformedFinishBodies) {
      const response = await jsonRequest(
        `${baseUrl}/api/auth/opaque/login/finish`,
        malformedBody,
      );
      assert.equal(response.status, 422, `malformed login/finish shape should be rejected: ${JSON.stringify(malformedBody)}`);
    }

    // Even while a legacy hash is retained for a controlled rollback window,
    // the legacy password endpoint must not authenticate an OPAQUE account.
    const legacyFallback = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: account.email,
      password: account.password,
    });
    assert.equal(legacyFallback.status, 401);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, account.id))).length, 0);
    assert.equal(legacyFallback.headers.get("set-cookie"), null);

    // Historical accounts without a UserCredential row remain compatible
    // with legacy login until an explicit credential row is provisioned.
    const legacyPassword = randomBytes(24).toString("base64url");
    const legacyUserId = randomUUID();
    const legacyUser = requiredAt(await db.insert(user).values({
      id: legacyUserId,
      email: `legacy-http-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(legacyPassword),
      updatedAt: new Date(),
    }).returning({ id: user.id, email: user.email }), 0);
    userIds.push(legacyUser.id);
    const legacyLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: legacyUser.email,
      password: legacyPassword,
    });
    assert.equal(legacyLogin.status, 200);

    const legacyLoginCookie = legacyLogin.headers.get("set-cookie");
    assert.ok(legacyLoginCookie, "successful legacy login must issue a session cookie");
    assert.match(legacyLoginCookie, /HttpOnly/i);
    assert.match(legacyLoginCookie, /SameSite=Lax/i);
    const legacyLoginToken = legacyLoginCookie.match(/(?:^|[,; ])calendar_auth=([a-f0-9]{64})(?:;|$)/i)?.[1];
    assert.ok(legacyLoginToken);
    const legacyLoginSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(legacyLoginToken))), 0);
    assert.equal(legacyLoginSession.userId, legacyUser.id);
    assert.equal(legacyLoginSession.credentialVersion, 0);
    const legacyLoginAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, legacyUser.id),
      eq(authAuditEvent.eventType, "LOGIN_SUCCESS"),
    )), 0);
    assert.equal(legacyLoginAudit.result, "SUCCESS");
    assert.equal((legacyLoginAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.login.post");


    // Exercise the legacy password-change handler with a real cookie-backed session.
    const legacyCookieValue = legacyLoginCookie.split(";")[0];
    assert.ok(legacyCookieValue);
    const passwordHashBeforeChange = requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, legacyUser.id)), 0).passwordHash;
    const wrongCurrentPassword = await fetch(baseUrl + "/api/account/password", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: legacyCookieValue,
      },
      body: JSON.stringify({
        currentPassword: randomBytes(24).toString("base64url"),
        newPassword: "Aa1-" + randomBytes(24).toString("base64url"),
      }),
    });
    assert.equal(wrongCurrentPassword.status, 400);
    assert.equal(requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, legacyUser.id)), 0).passwordHash, passwordHashBeforeChange);

    const changedPassword = "Aa1-" + randomBytes(24).toString("base64url");
    const passwordChangeResponse = await fetch(baseUrl + "/api/account/password", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: legacyCookieValue,
      },
      body: JSON.stringify({ currentPassword: legacyPassword, newPassword: changedPassword }),
    });
    assert.equal(passwordChangeResponse.status, 200, "legacy password change failed: " + await passwordChangeResponse.clone().text());
    assert.deepEqual(await passwordChangeResponse.json(), { success: true });
    const changedCookie = passwordChangeResponse.headers.get("set-cookie");
    assert.ok(changedCookie, "successful password change must issue a replacement session cookie");
    const changedToken = changedCookie.match(/(?:^|[,; ])calendar_auth=([a-f0-9]{64})(?:;|$)/i)?.[1];
    assert.ok(changedToken);
    const priorLegacySession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(legacyLoginToken))), 0);
    assert.ok(priorLegacySession.revokedAt);
    const replacementSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(changedToken))), 0);
    assert.equal(replacementSession.userId, legacyUser.id);
    assert.equal(replacementSession.credentialVersion, 1);
    assert.equal(replacementSession.revokedAt, null);
    const changedCredential = requiredAt(await db.select().from(userCredential)
      .where(eq(userCredential.userId, legacyUser.id)), 0);
    assert.equal(changedCredential.authScheme, "LEGACY_SCRYPT");
    assert.equal(changedCredential.credentialVersion, 1);
    assert.notEqual(requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, legacyUser.id)), 0).passwordHash, passwordHashBeforeChange);
    const passwordChangedAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, legacyUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
    )), 0);
    assert.equal(passwordChangedAudit.result, "SUCCESS");
    assert.equal((passwordChangedAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.account.password.patch");

    // Exercise successful password-reset mail delivery and consume its bearer token over HTTP.
    const forgotPasswordResponse = await jsonRequest(baseUrl + "/api/auth/forgot-password", {
      email: legacyUser.email,
    });
    assert.equal(forgotPasswordResponse.status, 200);
    assert.deepEqual(await forgotPasswordResponse.json(), {
      message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。",
    });
    try {
      await waitForCondition(async () => smtpSink.messages.some((message) => message.includes("/reset-password?token=")),
        "legacy password-reset email delivery");
    } catch (error) {
      throw new Error([
        error instanceof Error ? error.message : String(error),
        "SMTP sink connections: " + smtpSink.connections,
        "SMTP commands: " + smtpSink.commands.join(" | "),
        "SMTP DATA diagnostics: " + smtpSink.diagnostics(),
        "Next.js server output: " + serverOutput,
      ].join("\n"));
    }
    const passwordResetMessage = smtpSink.messages.find((message) => message.includes("/reset-password?token="));
    assert.ok(passwordResetMessage);
    const resetEmailToken = passwordResetMessage.match(/reset-password\?token=([a-f0-9]{64})/i)?.[1];
    assert.ok(resetEmailToken, "password-reset email must contain a 256-bit bearer token");
    const storedResetToken = requiredAt(await db.select().from(passwordResetToken)
      .where(eq(passwordResetToken.userId, legacyUser.id)), 0);
    assert.equal(storedResetToken.tokenHash, hashToken(resetEmailToken));
    const resetRequestAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, legacyUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_RESET_REQUESTED"),
    )), 0);
    assert.equal(resetRequestAudit.result, "SUCCESS");
    assert.equal((resetRequestAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.forgotpassword.post");

    const resetPassword = "Bb2-" + randomBytes(24).toString("base64url");
    const resetPasswordResponse = await jsonRequest(baseUrl + "/api/auth/reset-password", {
      token: resetEmailToken,
      password: resetPassword,
    });
    assert.equal(resetPasswordResponse.status, 200, "password reset failed: " + await resetPasswordResponse.clone().text());
    assert.deepEqual(await resetPasswordResponse.json(), { message: "密码已重置，请使用新密码登录。" });
    assert.equal((await db.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.userId, legacyUser.id))).length, 0);
    const resetEmailCredential = requiredAt(await db.select().from(userCredential)
      .where(eq(userCredential.userId, legacyUser.id)), 0);
    assert.equal(resetEmailCredential.credentialVersion, 2);
    const resetSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(changedToken))), 0);
    assert.ok(resetSession.revokedAt);
    assert.equal((await db.select({ id: authSession.id }).from(authSession)
      .where(and(eq(authSession.userId, legacyUser.id), sql`"revokedAt" IS NULL`))).length, 0);
    const resetCompletedAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, legacyUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
    )), 0);
    assert.equal(resetCompletedAudit.result, "SUCCESS");
    assert.equal((resetCompletedAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.resetpassword.post");
    const resetReplay = await jsonRequest(baseUrl + "/api/auth/reset-password", {
      token: resetEmailToken,
      password: resetPassword,
    });
    assert.equal(resetReplay.status, 400);

    const sessionsBeforeBadLogin = await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, legacyUser.id));
    const activeSessionsBeforeBadLogin = await db.select({ id: authSession.id }).from(authSession)
      .where(and(eq(authSession.userId, legacyUser.id), sql`"revokedAt" IS NULL`));
    assert.equal(activeSessionsBeforeBadLogin.length, 0);
    const badLegacyLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: legacyUser.email,
      password: randomBytes(24).toString("base64url"),
    });
    assert.equal(badLegacyLogin.status, 401);
    assert.deepEqual(await badLegacyLogin.json(), { message: "邮箱或密码不正确" });
    assert.equal(badLegacyLogin.headers.get("set-cookie"), null);
    const sessionsAfterBadLogin = await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, legacyUser.id));
    const activeSessionsAfterBadLogin = await db.select({ id: authSession.id }).from(authSession)
      .where(and(eq(authSession.userId, legacyUser.id), sql`"revokedAt" IS NULL`));
    assert.equal(sessionsAfterBadLogin.length, sessionsBeforeBadLogin.length,
      "failed login must not create a session");
    assert.equal(activeSessionsAfterBadLogin.length, 0,
      "failed login must not restore or create an active session");
    const failedLoginAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, legacyUser.id),
      eq(authAuditEvent.eventType, "LOGIN_FAILURE"),
    )), 0);
    assert.equal(failedLoginAudit.result, "FAILURE");
    assert.equal((failedLoginAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.login.post");

    const registrationEmail = `register-http-${randomUUID()}@example.invalid`;
    const publicRegistrationPassword = randomBytes(24).toString("base64url");
    const registrationBody = { email: registrationEmail, password: publicRegistrationPassword, nickname: "HTTP registration" };
    const invalidRegistration = await jsonRequest(`${baseUrl}/api/auth/register`, {
      email: registrationEmail, password: "short", nickname: "HTTP registration",
    });
    assert.equal(invalidRegistration.status, 422);
    assert.equal(invalidRegistration.headers.get("set-cookie"), null);
    const registeredResponse = await jsonRequest(`${baseUrl}/api/auth/register`, registrationBody);
    assert.equal(registeredResponse.status, 200, `registration failed: ${await registeredResponse.clone().text()}\\n${serverOutput}`);
    const registrationPayload = await registeredResponse.json();
    assert.deepEqual(registrationPayload, {
      message: "如果该邮箱尚未注册，账号创建成功后即可登录；如果已注册，请直接登录或找回密码。",
    });
    assert.equal(registeredResponse.headers.get("set-cookie"), null);
    const registeredUser = requiredAt(await db.select({
      id: user.id, email: user.email, nickname: user.nickname, role: user.role,
    }).from(user).where(eq(user.email, registrationEmail)), 0);
    userIds.push(registeredUser.id);
    assert.equal(registeredUser.nickname, "HTTP registration");
    assert.equal(registeredUser.role, "USER");
    assert.equal((await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, registeredUser.id))).length, 0);
    const registeredAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registeredUser.id),
      eq(authAuditEvent.eventType, "USER_REGISTERED"),
    )), 0);
    assert.equal(registeredAudit.result, "SUCCESS");
    assert.equal((registeredAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.register.post");
    const duplicateRegistration = await jsonRequest(`${baseUrl}/api/auth/register`, registrationBody);
    assert.equal(duplicateRegistration.status, 200);
    assert.deepEqual(await duplicateRegistration.json(), registrationPayload);
    assert.equal((await db.select({ id: user.id }).from(user).where(eq(user.email, registrationEmail))).length, 1);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registeredUser.id),
      eq(authAuditEvent.eventType, "USER_REGISTERED"),
    ))).length, 1);
    // Exercise both OPAQUE registration handlers using an authenticated legacy account.
    const registrationPassword = randomBytes(24).toString("base64url");
    const registrationUser = await createUserWithCredential({
      email: `opaque-registration-http-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(registrationPassword),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });
    userIds.push(registrationUser.id);
    const registrationLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: registrationUser.email, password: registrationPassword,
    });
    assert.equal(registrationLogin.status, 200);
    const registrationCookie = registrationLogin.headers.get("set-cookie");
    assert.ok(registrationCookie);
    const registrationCookiePair = registrationCookie.split(";")[0];
    assert.ok(registrationCookiePair);
    const registrationRequest = (url: string, body: unknown, authenticated = true) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp,
        ...(authenticated ? { Cookie: registrationCookiePair } : {}),
      },
      body: JSON.stringify(body),
    });
    const anonymousRegistrationStart = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/start`,
      { currentPassword: registrationPassword, registrationRequest: "AQ==" }, false,
    );
    assert.equal(anonymousRegistrationStart.status, 401);
    assert.equal(anonymousRegistrationStart.headers.get("set-cookie"), null);
    const clientRegistration = opaque.client.startRegistration({ password: registrationPassword });
    const registrationStartResponse = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/start`,
      { currentPassword: registrationPassword, registrationRequest: clientRegistration.registrationRequest },
    );
    assert.equal(registrationStartResponse.status, 200, `OPAQUE registration start failed: ${await registrationStartResponse.clone().text()}\n${serverOutput}`);
    assert.equal(registrationStartResponse.headers.get("cache-control"), "no-store");
    assert.equal(registrationStartResponse.headers.get("set-cookie"), null);
    const registrationStartPayload = await registrationStartResponse.json() as {
      challengeId: string; registrationResponse: string; identifiers: typeof OPAQUE_IDENTIFIERS;
    };
    assert.match(registrationStartPayload.challengeId, /^[0-9a-f-]{36}$/i);
    assert.deepEqual(registrationStartPayload.identifiers, OPAQUE_IDENTIFIERS);
    const clientRegistrationFinish = opaque.client.finishRegistration({
      clientRegistrationState: clientRegistration.clientRegistrationState,
      registrationResponse: registrationStartPayload.registrationResponse,
      password: registrationPassword, identifiers: OPAQUE_IDENTIFIERS, keyStretching: OPAQUE_KEY_STRETCHING,
    });
    const registrationFinishBody = {
      challengeId: registrationStartPayload.challengeId,
      registrationRecord: clientRegistrationFinish.registrationRecord,
    };
    const registrationFinishResponse = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/finish`, registrationFinishBody,
    );
    assert.equal(registrationFinishResponse.status, 200, `OPAQUE registration finish failed: ${await registrationFinishResponse.clone().text()}\n${serverOutput}`);
    assert.equal(registrationFinishResponse.headers.get("cache-control"), "no-store");
    assert.equal(registrationFinishResponse.headers.get("set-cookie"), null);
    assert.deepEqual(await registrationFinishResponse.json(), {
      success: true, message: "OPAQUE 凭据原型记录已保存；当前账号仍使用原有 scrypt 登录。",
    });
    const registrationEnrolledCredential = requiredAt(await db.select({
      authScheme: userCredential.authScheme, credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord, opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, registrationUser.id)), 0);
    assert.equal(registrationEnrolledCredential.authScheme, "LEGACY_SCRYPT");
    assert.equal(registrationEnrolledCredential.credentialVersion, 0);
    assert.equal(registrationEnrolledCredential.opaqueKeyId, "opaque-ristretto255-v1");
    assert.deepEqual(Buffer.from(registrationEnrolledCredential.opaqueRecord ?? []), Buffer.from(clientRegistrationFinish.registrationRecord, "base64url"));
    const consumedRegistrationChallenge = requiredAt(await db.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.id, registrationStartPayload.challengeId)), 0);
    assert.ok(consumedRegistrationChallenge.consumedAt);
    const registrationAudits = await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(eq(authAuditEvent.userId, registrationUser.id));
    assert.deepEqual(registrationAudits.map((event) => event.eventType).sort(),
      ["LOGIN_SUCCESS", "OPAQUE_REGISTRATION_COMPLETED", "OPAQUE_REGISTRATION_STARTED"].sort());
    for (const event of registrationAudits) assert.equal(event.result, "SUCCESS");
    const registrationStartAudit = registrationAudits.find((event) => event.eventType === "OPAQUE_REGISTRATION_STARTED");
    const registrationFinishAudit = registrationAudits.find((event) => event.eventType === "OPAQUE_REGISTRATION_COMPLETED");
    assert.equal((registrationStartAudit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.registration.start.post");
    assert.equal((registrationFinishAudit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.registration.finish.post");
    const replayedRegistrationFinish = await registrationRequest(`${baseUrl}/api/auth/opaque/registration/finish`, registrationFinishBody);
    assert.equal(replayedRegistrationFinish.status, 409);
    // Exercise the actual device-enrollment start/finish handlers with the
    // authenticated legacy session created above. The proof is bound to the
    // exact challenge, user, session, credential version and browser origin.
    const enrollmentOrigin = baseUrl;
    const enrollmentRequest = (
      url: string,
      options?: { body?: string; contentType?: string; authenticated?: boolean; origin?: string | null },
    ) => {
      const headers: Record<string, string> = {
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
      };
      if (options?.contentType) headers["Content-Type"] = options.contentType;
      if (options?.authenticated !== false && options?.origin !== null) headers["Origin"] = options?.origin ?? enrollmentOrigin;
      if (options?.authenticated !== false) headers["Cookie"] = registrationCookiePair;
      return fetch(url, {
        method: "POST",
        headers,
        ...(options?.body !== undefined ? { body: options.body } : {}),
      });
    };
    const enrollmentStartUrl = `${baseUrl}/api/auth/device-enrollment/start`;
    const enrollmentFinishUrl = `${baseUrl}/api/auth/device-enrollment/finish`;
    const anonymousEnrollment = await enrollmentRequest(enrollmentStartUrl, { authenticated: false });
    assert.equal(anonymousEnrollment.status, 401);
    const crossOriginEnrollment = await enrollmentRequest(enrollmentStartUrl, { origin: "https://attacker.example" });
    assert.equal(crossOriginEnrollment.status, 403);
    assert.equal(crossOriginEnrollment.headers.get("cache-control"), "no-store");

    // Exactly ten starts are allowed for this account in the test window;
    // each reissue revokes the prior pending challenge.
    let enrollmentChallenge: {
      challengeId: string; nonce: string; expiresAt: string; proofMessage: string;
    } | undefined;
    for (let index = 0; index < 10; index += 1) {
      const response = await enrollmentRequest(enrollmentStartUrl);
      const responseText = await response.clone().text();
      assert.equal(response.status, 200, `device enrollment start failed: ${responseText}\n${serverOutput}`);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("pragma"), "no-cache");
      assert.equal(response.headers.get("set-cookie"), null);
      enrollmentChallenge = await response.json() as {
        challengeId: string; nonce: string; expiresAt: string; proofMessage: string;
      };
    }
    const limitedEnrollmentStart = await enrollmentRequest(enrollmentStartUrl);
    assert.equal(limitedEnrollmentStart.status, 429);
    assert.ok(limitedEnrollmentStart.headers.get("retry-after"));
    assert.equal(limitedEnrollmentStart.headers.get("cache-control"), "no-store");
    assert.ok(enrollmentChallenge);
    assert.match(enrollmentChallenge.challengeId, /^[0-9a-f-]{36}$/i);
    assert.match(enrollmentChallenge.nonce, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(Number.isFinite(Date.parse(enrollmentChallenge.expiresAt)));
    assert.ok(enrollmentChallenge.proofMessage.includes(enrollmentChallenge.challengeId));

    const storedEnrollmentChallenge = requiredAt(await db.select().from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.id, enrollmentChallenge.challengeId)), 0);
    assert.equal(storedEnrollmentChallenge.userId, registrationUser.id);
    assert.equal(storedEnrollmentChallenge.status, "PENDING");
    assert.equal(storedEnrollmentChallenge.origin, enrollmentOrigin);
    assert.equal(storedEnrollmentChallenge.nonceHash, createHash("sha256").update(enrollmentChallenge.nonce).digest("hex"));
    const enrollmentStartAudits = await db.select({
      eventType: authAuditEvent.eventType, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationUser.id),
      eq(authAuditEvent.eventType, "DEVICE_ENROLLMENT_CHALLENGE_ISSUED"),
    ));
    assert.equal(enrollmentStartAudits.length, 10);
    for (const event of enrollmentStartAudits) {
      assert.equal((event.metadata as Record<string, unknown> | null)?.["operationKey"],
        "calendar.auth.deviceenrollment.start.post");
    }
    const revokedEnrollmentChallenges = await db.select().from(deviceEnrollmentChallenge).where(and(
      eq(deviceEnrollmentChallenge.userId, registrationUser.id),
      eq(deviceEnrollmentChallenge.status, "REVOKED"),
    ));
    assert.equal(revokedEnrollmentChallenges.length, 9);

    const enrollmentKeyPair = await webcrypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
    ) as CryptoKeyPair;
    const enrollmentPublicKey = Buffer.from(await webcrypto.subtle.exportKey("spki", enrollmentKeyPair.publicKey));
    const enrollmentSignature = Buffer.from(await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" }, enrollmentKeyPair.privateKey,
      new TextEncoder().encode(enrollmentChallenge.proofMessage),
    ));
    assert.ok(enrollmentPublicKey.byteLength >= 80 && enrollmentPublicKey.byteLength <= 128);
    assert.equal(enrollmentSignature.byteLength, 64);
    const enrollmentFinishBody = {
      challengeId: enrollmentChallenge.challengeId,
      nonce: enrollmentChallenge.nonce,
      publicKeySpki: enrollmentPublicKey.toString("base64url"),
      signature: enrollmentSignature.toString("base64url"),
      label: "HTTP integration test device",
    };
    const invalidEnrollmentProof = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify({ ...enrollmentFinishBody, signature: Buffer.alloc(64).toString("base64url") }),
      contentType: "application/json",
    });
    assert.equal(invalidEnrollmentProof.status, 409);
    const invalidEnrollmentContentType = await enrollmentRequest(enrollmentFinishUrl, {
      body: "{}", contentType: "text/plain",
    });
    assert.equal(invalidEnrollmentContentType.status, 415);
    const invalidEnrollmentOrigin = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify(enrollmentFinishBody), contentType: "application/json",
      origin: "https://attacker.example",
    });
    assert.equal(invalidEnrollmentOrigin.status, 403);
    const malformedEnrollment = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify({ challengeId: enrollmentChallenge.challengeId }),
      contentType: "application/json",
    });
    assert.equal(malformedEnrollment.status, 422);
    const oversizedEnrollment = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify({ padding: "x".repeat(5 * 1024) }),
      contentType: "application/json",
    });
    assert.equal(oversizedEnrollment.status, 413);
    const enrollmentFinishResponse = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify(enrollmentFinishBody), contentType: "application/json",
    });
    const enrollmentFinishText = await enrollmentFinishResponse.clone().text();
    assert.equal(enrollmentFinishResponse.status, 200,
      `device enrollment finish failed: ${enrollmentFinishText}\n${serverOutput}`);
    assert.equal(enrollmentFinishResponse.headers.get("cache-control"), "no-store");
    assert.equal(enrollmentFinishResponse.headers.get("pragma"), "no-cache");
    assert.equal(enrollmentFinishResponse.headers.get("set-cookie"), null);
    const enrollmentFinishPayload = await enrollmentFinishResponse.json() as { deviceId: string; status: string };
    assert.match(enrollmentFinishPayload.deviceId, /^[0-9a-f-]{36}$/i);
    assert.equal(enrollmentFinishPayload.status, "ACTIVE");

    const enrolledDevice = requiredAt(await db.select().from(authDevice)
      .where(eq(authDevice.id, enrollmentFinishPayload.deviceId)), 0);
    assert.equal(enrolledDevice.userId, registrationUser.id);
    assert.equal(enrolledDevice.status, "ACTIVE");
    assert.equal(enrolledDevice.algorithm, "ECDSA_P256_SHA256");
    assert.equal(enrolledDevice.label, "HTTP integration test device");
    assert.deepEqual(Buffer.from(enrolledDevice.publicKeySpki), enrollmentPublicKey);
    const consumedEnrollmentChallenge = requiredAt(await db.select().from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.id, enrollmentChallenge.challengeId)), 0);
    assert.equal(consumedEnrollmentChallenge.status, "CONSUMED");
    assert.ok(consumedEnrollmentChallenge.consumedAt);
    const registrationSessionToken = registrationCookiePair.split("=")[1];
    assert.ok(registrationSessionToken);
    const boundEnrollmentSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(registrationSessionToken))), 0);
    assert.equal(boundEnrollmentSession.userId, registrationUser.id);
    assert.equal(boundEnrollmentSession.deviceId, enrolledDevice.id);
    assert.equal(boundEnrollmentSession.deviceOwnerId, registrationUser.id);
    const enrollmentFinishAudits = await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, deviceId: authAuditEvent.deviceId,
      metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationUser.id),
      eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ));
    assert.equal(enrollmentFinishAudits.length, 1);
    assert.equal(enrollmentFinishAudits[0]?.result, "SUCCESS");
    assert.equal(enrollmentFinishAudits[0]?.deviceId, enrolledDevice.id);
    assert.equal((enrollmentFinishAudits[0]?.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.deviceenrollment.finish.post");
    const replayedEnrollmentFinish = await enrollmentRequest(enrollmentFinishUrl, {
      body: JSON.stringify(enrollmentFinishBody), contentType: "application/json",
    });
    assert.equal(replayedEnrollmentFinish.status, 409);

    // Fill the remaining per-user finish budget with schema-rejected requests;
    // the eleventh request must be rate-limited before body parsing.
    for (let index = 0; index < 5; index += 1) {
      const response = await enrollmentRequest(enrollmentFinishUrl, {
        body: "{}", contentType: "application/json",
      });
      assert.equal(response.status, 422);
    }
    const limitedEnrollmentFinish = await enrollmentRequest(enrollmentFinishUrl, {
      body: "{}", contentType: "application/json",
    });
    assert.equal(limitedEnrollmentFinish.status, 429);
    assert.ok(limitedEnrollmentFinish.headers.get("retry-after"));


    // The explicit L1 state (LEGACY_SCRYPT plus an enrolled OPAQUE record)
    // must continue to authenticate with scrypt until the user opts into cutover.
    const enrolledLegacyPassword = randomBytes(24).toString("base64url");
    const enrolledLegacyUser = await createUserWithCredential( {
      email: `legacy-enrolled-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(enrolledLegacyPassword),
    }, {
      authScheme: "LEGACY_SCRYPT",
      opaqueRecord: Buffer.from("test-enrollment-record", "utf8"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    userIds.push(enrolledLegacyUser.id);
    const enrolledLegacyLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: enrolledLegacyUser.email,
      password: enrolledLegacyPassword,
    });
    assert.equal(enrolledLegacyLogin.status, 200);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, enrolledLegacyUser.id))).length, 1);

    // L1 remains a legacy-authenticated account: password change is allowed
    // until an explicit OPAQUE cutover changes authScheme.
    const enrolledCookie = enrolledLegacyLogin.headers.get("set-cookie");
    assert.ok(enrolledCookie);
    const enrolledCookieValue = enrolledCookie.split(";")[0];
    assert.ok(enrolledCookieValue);
    const enrolledNewPassword = randomBytes(24).toString("base64url");
    const enrolledChange = await fetch(`${baseUrl}/api/account/password`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: enrolledCookieValue,
      },
      body: JSON.stringify({
        currentPassword: enrolledLegacyPassword,
        newPassword: enrolledNewPassword,
      }),
    });
    assert.equal(enrolledChange.status, 200);
    const enrolledCredential = (await db.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
    }).from(userCredential).where(eq(userCredential.userId, enrolledLegacyUser.id)))[0];
    assert.equal(enrolledCredential?.authScheme, "LEGACY_SCRYPT");
    assert.equal(enrolledCredential?.credentialVersion, 1);
    const enrolledRecord = enrolledCredential?.opaqueRecord;
    assert.ok(enrolledRecord, "L1 enrollment record must remain present after password change");
    assert.equal(new TextDecoder().decode(enrolledRecord), "test-enrollment-record");

    // Preserve the historical account-without-credential-row compatibility case
    // independently from the email-driven password-reset flow above.
    const historicalResetUserId = randomUUID();
    const historicalResetUser = requiredAt(await db.insert(user).values({
      id: historicalResetUserId,
      email: "historical-reset-" + randomUUID() + "@example.invalid",
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      updatedAt: new Date(),
    }).returning({ id: user.id }), 0);
    userIds.push(historicalResetUser.id);
    const historicalResetToken = randomBytes(32).toString("hex");
    await db.insert(passwordResetToken).values({
      id: randomUUID(),
      userId: historicalResetUser.id,
      tokenHash: hashToken(historicalResetToken),
      expiresAt: await databaseFutureDate(),
    });
    const historicalReset = await jsonRequest(`${baseUrl}/api/auth/reset-password`, {
      token: historicalResetToken,
      password: "Cc3-" + randomBytes(24).toString("base64url"),
    });
    assert.equal(historicalReset.status, 200, `historical reset failed: ${await historicalReset.clone().text()}`);
    const historicalResetCredential = requiredAt(await db.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
    }).from(userCredential).where(eq(userCredential.userId, historicalResetUser.id)), 0);
    assert.equal(historicalResetCredential.authScheme, "LEGACY_SCRYPT");
    assert.equal(historicalResetCredential.credentialVersion, 1);

    // A wrong password must fail in the client ceremony. It must not submit
    // a finish message or create an application session. The next valid start
    // supersedes this abandoned pending challenge for the same account.
    const wrongPassword = randomBytes(24).toString("base64url");
    const wrongClient = opaque.client.startLogin({ password: wrongPassword });
    const wrongStart = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: account.email,
      startLoginRequest: wrongClient.startLoginRequest,
    });
    assert.equal(wrongStart.status, 200);
    const wrongPayload = await wrongStart.json() as {
      loginResponse: string;
      identifiers: typeof OPAQUE_IDENTIFIERS;
    };
    assert.deepEqual(wrongPayload.identifiers, OPAQUE_IDENTIFIERS);
    const wrongFinish = opaque.client.finishLogin({
      clientLoginState: wrongClient.clientLoginState,
      loginResponse: wrongPayload.loginResponse,
      password: wrongPassword,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    });
    assert.equal(wrongFinish, undefined);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, account.id))).length, 0);

    // Correct protocol completion returns a real HttpOnly application cookie
    // and persists only the hash of its independent random session token.
    const valid = await startLogin(account);

    // serverLoginState is encrypted in PostgreSQL and its DEK is wrapped by
    // the stable local key file. The challenge must remain usable after the
    // Next.js process exits and a fresh process reloads the same key file.
    await stopServer(child);
    child = launchServer();
    await waitForServer(child, baseUrl);

    const finishBody = {
      email: account.email,
      challengeId: valid.challengeId,
      finishLoginRequest: valid.finishLoginRequest,
    };
    const [firstFinish, concurrentFinish] = await Promise.all([
      jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, finishBody),
      jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, finishBody),
    ]);
    const statuses = [firstFinish.status, concurrentFinish.status].sort();
    assert.deepEqual(statuses, [200, 401]);
    const success = firstFinish.status === 200 ? firstFinish : concurrentFinish;
    const failure = firstFinish.status === 401 ? firstFinish : concurrentFinish;
    assert.deepEqual(await failure.json(), { message: "邮箱或密码不正确" });
    assert.equal(failure.headers.get("set-cookie"), null);
    assert.equal(success.headers.get("cache-control"), "no-store");

    const cookie = success.headers.get("set-cookie");
    assert.ok(cookie, "successful login must return Set-Cookie");
    const cookieValue = cookie.split(";")[0];
    assert.ok(cookieValue, "successful login must return a cookie pair");
    assert.match(cookie, /(?:^|[,; ])calendar_auth=[a-f0-9]{64}(?:;|$)/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//i);
    const token = cookie.match(/(?:^|[,; ])calendar_auth=([a-f0-9]{64})(?:;|$)/i)?.[1];
    assert.ok(token, "application session cookie token must be present");
    const session = (await db.select().from(authSession).where(eq(authSession.tokenHash, hashToken(token))))[0];
    assert.ok(session);
    assert.equal(session.userId, account.id);
    assert.equal(session.credentialVersion, 4);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, account.id))).length, 1);

    // Recovery-code issuance requires a fresh OPAQUE proof, not merely the
    // authenticated application Session. The proof is consumed atomically
    // with the one-time code set and only code digests are persisted.
    const authenticatedJsonRequest = (url: string, body: unknown) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: cookieValue,
      },
      body: JSON.stringify(body),
    });
    const initialRecoveryProof = await startLogin(account);
    const initialRecoveryResponse = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "INITIAL", ...initialRecoveryProof },
    );
    assert.equal(
      initialRecoveryResponse.status,
      200,
      `initial recovery-code issue failed: ${await initialRecoveryResponse.clone().text()}\n${serverOutput}`,
    );
    assert.equal(initialRecoveryResponse.headers.get("set-cookie"), null);
    assert.equal(initialRecoveryResponse.headers.get("cache-control"), "no-store");
    const initialRecoveryPayload = await initialRecoveryResponse.json() as { codes: string[] };
    assert.equal(initialRecoveryPayload.codes.length, 10);
    assert.equal(new Set(initialRecoveryPayload.codes).size, 10);
    const initialRecoveryRows = await db.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, account.id),
      eq(opaqueRecoveryCode.credentialVersion, 4),
    ));
    assert.equal(initialRecoveryRows.length, 10);
    assert.deepEqual(
      new Set(initialRecoveryRows.map((row) => row.codeHash)),
      new Set(initialRecoveryPayload.codes.map(hashOpaqueRecoveryCode)),
    );
    assert.ok(initialRecoveryRows.every((row) =>
      !initialRecoveryPayload.codes.includes(row.codeHash) &&
      row.consumedAt === null && row.revokedAt === null
    ));

    // Replaying the same OPAQUE proof must not create or rotate another set.
    const recoveryProofReplay = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "INITIAL", ...initialRecoveryProof },
    );
    assert.equal(recoveryProofReplay.status, 409);
    assert.equal((await db.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(eq(opaqueRecoveryCode.userId, account.id))).length, 10);

    const rotationProof = await startLogin(account);
    const rotationResponse = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "ROTATE", ...rotationProof },
    );
    assert.equal(
      rotationResponse.status,
      200,
      `recovery-code rotation failed: ${await rotationResponse.clone().text()}\n${serverOutput}`,
    );
    assert.equal(rotationResponse.headers.get("set-cookie"), null);
    assert.equal(rotationResponse.headers.get("cache-control"), "no-store");
    const rotatedPayload = await rotationResponse.json() as { codes: string[] };
    assert.equal(rotatedPayload.codes.length, 10);
    assert.equal(new Set(rotatedPayload.codes).size, 10);
    assert.equal(rotatedPayload.codes.some((code) => initialRecoveryPayload.codes.includes(code)), false);
    const allRecoveryRows = await db.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, account.id),
      eq(opaqueRecoveryCode.credentialVersion, 4),
    ));
    assert.equal(allRecoveryRows.length, 20);
    assert.equal(allRecoveryRows.filter((row) => row.revokedAt !== null).length, 10);
    assert.equal(allRecoveryRows.filter((row) => row.revokedAt === null && row.consumedAt === null).length, 10);
    assert.deepEqual(
      new Set(allRecoveryRows.filter((row) => row.revokedAt === null).map((row) => row.codeHash)),
      new Set(rotatedPayload.codes.map(hashOpaqueRecoveryCode)),
    );
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, account.id), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_CREATED"), eq(authAuditEvent.result, "SUCCESS")))).length, 1);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, account.id), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_ROTATED"), eq(authAuditEvent.result, "SUCCESS")))).length, 1);

    // Authenticated account JSON endpoints share the same 16 KiB streaming body limit.
    for (const route of ["/api/account/password", "/api/account/profile"]) {
      const accountMutationResponse: Response = await fetch(`${baseUrl}${route}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "same-origin",
          "X-Real-IP": testIp,
          Cookie: cookieValue,
        },
        body: oversizedJson,
      });
      assert.equal(accountMutationResponse.status, 413, `${route} must reject request bodies over 16 KiB`);
      assert.deepEqual(await accountMutationResponse.json(), { message: "请求内容过大" });
    }

    // Recovery-start is enumeration-safe for unknown and legacy identities.
    const unknownRecoveryStart = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/start", {
      email: "unknown-recovery-" + randomUUID() + "@example.invalid",
    });
    const legacyRecoveryStart = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/start", {
      email: legacyUser.email,
    });
    assert.equal(unknownRecoveryStart.status, 200);
    assert.equal(legacyRecoveryStart.status, 200);
    assert.equal(unknownRecoveryStart.headers.get("cache-control"), "no-store");
    const unknownRecoveryPayload = await unknownRecoveryStart.json();
    assert.deepEqual(unknownRecoveryPayload, await legacyRecoveryStart.json());
    assert.deepEqual(unknownRecoveryPayload, {
      message: "如果该邮箱对应可用的 OPAQUE 账号，你将收到一封账号恢复确认邮件。请检查收件箱。",
    });
    assert.equal((await db.select({ id: opaqueAccountRecovery.id }).from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, legacyUser.id))).length, 0);

    // Exercise the actual OPAQUE recovery-start HTTP handler, including its deferred SMTP work.
    const recoveryStartResponse = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/start", {
      email: account.email,
    });
    assert.equal(recoveryStartResponse.status, 200);
    assert.equal(recoveryStartResponse.headers.get("cache-control"), "no-store");
    assert.deepEqual(await recoveryStartResponse.json(), unknownRecoveryPayload);
    await waitForCondition(async () => (await db.select({ id: opaqueAccountRecovery.id })
      .from(opaqueAccountRecovery).where(and(
        eq(opaqueAccountRecovery.userId, account.id),
        eq(opaqueAccountRecovery.status, "PENDING_EMAIL"),
      ))).length === 1, "OPAQUE recovery start transaction");
    await waitForCondition(async () => smtpSink.messages.some((message) => message.includes("/opaque-recovery/confirm#token=")),
      "OPAQUE recovery confirmation email delivery");
    const opaqueRecoveryMessage = smtpSink.messages.find((message) => message.includes("/opaque-recovery/confirm#token="));
    assert.ok(opaqueRecoveryMessage);
    const recoveryTokenMatch = opaqueRecoveryMessage.match(/opaque-recovery\/confirm#token=([a-f0-9]{64})/i);
    assert.ok(recoveryTokenMatch, "OPAQUE recovery email must contain its fragment-only bearer token");
    const recoveryToken = recoveryTokenMatch[1];
    assert.ok(recoveryToken);
    const recoveryRow = requiredAt(await db.select({
      id: opaqueAccountRecovery.id,
      credentialVersion: opaqueAccountRecovery.credentialVersion,
    }).from(opaqueAccountRecovery).where(and(
      eq(opaqueAccountRecovery.userId, account.id),
      eq(opaqueAccountRecovery.status, "PENDING_EMAIL"),
    )), 0);
    const recoveryStart = { recoveryId: recoveryRow.id, token: recoveryToken };
    const recoveryTokenHash = createHash("sha256")
      .update("carve-time:opaque-account-recovery-email:v1:", "utf8")
      .update(recoveryStart.token, "ascii")
      .digest("hex");
    assert.equal(requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryStart.recoveryId)), 0).status, "PENDING_EMAIL");
    const storedRecoveryToken = requiredAt(await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, recoveryStart.recoveryId)), 0);
    assert.equal(storedRecoveryToken.tokenHash, recoveryTokenHash);
    assert.equal(storedRecoveryToken.consumedAt, null);
    const recoveryStartedAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_STARTED"),
    )), 0);
    assert.equal(recoveryStartedAudit.result, "SUCCESS");
    assert.equal((recoveryStartedAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.opaque.recovery.start.post");

    const confirmRecovery = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/confirm-email", { token: recoveryStart.token });
    assert.equal(confirmRecovery.status, 200, "email confirmation failed: " + await confirmRecovery.clone().text() + "\n" + serverOutput);
    assert.equal(confirmRecovery.headers.get("cache-control"), "no-store");
    const confirmPayload = await confirmRecovery.json() as { recoveryId: string };
    assert.equal(confirmPayload.recoveryId, recoveryStart.recoveryId);
    assert.equal(requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryStart.recoveryId)), 0).status, "EMAIL_VERIFIED");
    assert.ok(requiredAt(await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, recoveryStart.recoveryId)), 0).consumedAt);
    const recoveryEmailAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED"),
    )), 0);
    assert.equal(recoveryEmailAudit.result, "SUCCESS");
    assert.equal((recoveryEmailAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.opaque.recovery.confirmemail.post");
    const confirmReplay = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/confirm-email", { token: recoveryStart.token });
    assert.equal(confirmReplay.status, 400);

    const invalidRecoveryCode = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/verify-code", {
      recoveryId: recoveryStart.recoveryId, code: "Z".repeat(26),
    });
    assert.equal(invalidRecoveryCode.status, 400);
    assert.equal(requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryStart.recoveryId)), 0).status, "EMAIL_VERIFIED");

    const recoveryCode = rotatedPayload.codes[0];
    assert.ok(recoveryCode);
    const verifyRecoveryCode = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/verify-code", {
      recoveryId: recoveryStart.recoveryId, code: recoveryCode,
    });
    assert.equal(verifyRecoveryCode.status, 200, "recovery-code verification failed: " + await verifyRecoveryCode.clone().text() + "\n" + serverOutput);
    assert.equal(verifyRecoveryCode.headers.get("cache-control"), "no-store");
    assert.deepEqual(await verifyRecoveryCode.json(), {
      message: "恢复码验证成功。下一步将创建新的 OPAQUE 凭据；当前凭据和登录会话尚未改变。",
      recoveryId: recoveryStart.recoveryId,
    });
    const verifiedRecovery = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryStart.recoveryId)), 0);
    assert.equal(verifiedRecovery.status, "FACTOR_VERIFIED");
    assert.ok(verifiedRecovery.factorVerifiedAt);
    const consumedRecoveryCode = requiredAt(await db.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, account.id),
      eq(opaqueRecoveryCode.codeHash, hashOpaqueRecoveryCode(recoveryCode)),
    )), 0);
    assert.ok(consumedRecoveryCode.consumedAt);
    assert.equal(consumedRecoveryCode.consumedByRecoveryId, recoveryStart.recoveryId);
    const recoveryCodeAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED"),
    )), 0);
    assert.equal(recoveryCodeAudit.result, "SUCCESS");
    assert.equal((recoveryCodeAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.opaque.recovery.verifycode.post");
    const recoveryCodeReplay = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/verify-code", {
      recoveryId: recoveryStart.recoveryId, code: recoveryCode,
    });
    assert.equal(recoveryCodeReplay.status, 400);

    const nextOpaquePassword = randomBytes(24).toString("base64url");
    const recoveryRegistration = opaque.client.startRegistration({ password: nextOpaquePassword });
    const recoveryRegistrationStart = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/registration/start", {
      recoveryId: recoveryStart.recoveryId,
      registrationRequest: recoveryRegistration.registrationRequest,
    });
    assert.equal(recoveryRegistrationStart.status, 200, "recovery registration start failed: " + await recoveryRegistrationStart.clone().text() + "\n" + serverOutput);
    assert.equal(recoveryRegistrationStart.headers.get("cache-control"), "no-store");
    const recoveryRegistrationPayload = await recoveryRegistrationStart.json() as {
      challengeId: string; registrationResponse: string; identifiers: typeof OPAQUE_IDENTIFIERS;
    };
    assert.match(recoveryRegistrationPayload.challengeId, /^[0-9a-f-]{36}$/i);
    assert.deepEqual(recoveryRegistrationPayload.identifiers, OPAQUE_IDENTIFIERS);
    const recoveryRegistrationStartedAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_REGISTRATION_STARTED"),
    )), 0);
    assert.equal(recoveryRegistrationStartedAudit.result, "SUCCESS");
    assert.equal((recoveryRegistrationStartedAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.opaque.recovery.registration.start.post");
    const recoveryRegistrationFinish = opaque.client.finishRegistration({
      clientRegistrationState: recoveryRegistration.clientRegistrationState,
      registrationResponse: recoveryRegistrationPayload.registrationResponse,
      password: nextOpaquePassword,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    });
    assert.ok(recoveryRegistrationFinish.registrationRecord);
    // Legacy password mutation endpoints must not alter an OPAQUE account,
    // even while its historical scrypt hash is retained for a controlled rollback.
    const opaqueHashBefore = (await db.select({ passwordHash: user.passwordHash }).from(user).where(eq(user.id, account.id)))[0]?.passwordHash;
    const legacyPasswordChange = await fetch(`${baseUrl}/api/account/password`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: cookieValue,
      },
      body: JSON.stringify({
        currentPassword: account.password,
        newPassword: `Aa1-${randomBytes(24).toString("base64url")}`,
      }),
    });
    assert.equal(legacyPasswordChange.status, 409);
    assert.equal((await db.select({ passwordHash: user.passwordHash }).from(user).where(eq(user.id, account.id)))[0]?.passwordHash, opaqueHashBefore);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(and(eq(authSession.userId, account.id), sql`"revokedAt" IS NULL`))).length, 1);

    // Logout is a real HTTP operation: it revokes the exact cookie-backed
    // session, writes its audit event, and expires the browser cookie.
    const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp,
        Cookie: cookieValue,
      },
    });
    assert.equal(logoutResponse.status, 200);
    assert.deepEqual(await logoutResponse.json(), { success: true });
    const logoutCookie = logoutResponse.headers.get("set-cookie");
    assert.ok(logoutCookie, "logout must expire the authentication cookie");
    assert.match(logoutCookie, /calendar_auth=/i);
    assert.match(logoutCookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);
    const loggedOutSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(token))), 0);
    assert.ok(loggedOutSession.revokedAt);
    const logoutAudit = requiredAt(await db.select({
      eventType: authAuditEvent.eventType, result: authAuditEvent.result, metadata: authAuditEvent.metadata,
    }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "LOGOUT"),
    )), 0);
    assert.equal(logoutAudit.result, "SUCCESS");
    assert.equal((logoutAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.logout.post");
    const replayedLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Cookie: cookieValue },
    });
    assert.equal(replayedLogout.status, 200);
    assert.deepEqual(await replayedLogout.json(), { success: true });
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "LOGOUT"),
    ))).length, 1);

    const finishRecovery = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/registration/finish", {
      challengeId: recoveryRegistrationPayload.challengeId,
      registrationRecord: recoveryRegistrationFinish.registrationRecord,
    });
    assert.equal(finishRecovery.status, 200, "recovery registration finish failed: " + await finishRecovery.clone().text() + "\n" + serverOutput);
    assert.equal(finishRecovery.headers.get("cache-control"), "no-store");
    assert.equal(finishRecovery.headers.get("set-cookie"), null);
    assert.deepEqual(await finishRecovery.json(), {
      success: true,
      message: "账号凭据已更新。请使用新凭据重新登录。",
      credentialVersion: 5,
    });
    const recoveredCredential = requiredAt(await db.select().from(userCredential)
      .where(eq(userCredential.userId, account.id)), 0);
    assert.equal(recoveredCredential.authScheme, "OPAQUE");
    assert.equal(recoveredCredential.credentialVersion, 5);
    assert.deepEqual(Buffer.from(recoveredCredential.opaqueRecord ?? []),
      Buffer.from(recoveryRegistrationFinish.registrationRecord, "base64url"));
    const recoverySessions = await db.select({ revokedAt: authSession.revokedAt }).from(authSession)
      .where(eq(authSession.userId, account.id));
    assert.equal(recoverySessions.filter((session) => session.revokedAt === null).length, 0);
    assert.equal(recoverySessions.length, 1);
    const completedRecovery = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryStart.recoveryId)), 0);
    assert.equal(completedRecovery.status, "COMPLETED");
    assert.ok(completedRecovery.completedAt);
    const completionAudit = requiredAt(await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_COMPLETED"),
      eq(authAuditEvent.result, "SUCCESS"),
    )), 0);
    assert.equal((completionAudit.metadata as Record<string, unknown> | null)?.["operationKey"],
      "calendar.auth.opaque.recovery.registration.finish.post");
    const finishReplay = await jsonRequest(baseUrl + "/api/auth/opaque/recovery/registration/finish", {
      challengeId: recoveryRegistrationPayload.challengeId,
      registrationRecord: recoveryRegistrationFinish.registrationRecord,
    });
    assert.equal(finishReplay.status, 409);



    // A reset token created before a possible credential cutover is consumed
    // but cannot mutate the retained scrypt hash after the account is OPAQUE.
    const resetToken = randomBytes(32).toString("hex");
    const resetTokenHash = hashToken(resetToken);
    await db.insert(passwordResetToken).values({
      id: randomUUID(),
      userId: account.id,
      tokenHash: resetTokenHash,
      expiresAt: await databaseFutureDate(),
    });
    const legacyPasswordReset = await jsonRequest(`${baseUrl}/api/auth/reset-password`, {
      token: resetToken,
      password: randomBytes(24).toString("base64url"),
    });
    assert.equal(legacyPasswordReset.status, 400);
    assert.equal((await db.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.tokenHash, resetTokenHash))).length, 0);
    assert.equal((await db.select({ passwordHash: user.passwordHash }).from(user).where(eq(user.id, account.id)))[0]?.passwordHash, opaqueHashBefore);

    // Forgot-password remains enumeration-safe and does not issue a legacy
    // reset token for an OPAQUE account.
    const resetCountBeforeRequest = (await db.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, account.id))).length;
    const forgotOpaque = await jsonRequest(`${baseUrl}/api/auth/forgot-password`, {
      email: account.email,
    });
    assert.equal(forgotOpaque.status, 200);
    assert.deepEqual(await forgotOpaque.json(), {
      message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。",
    });
    assert.equal(
      (await db.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, account.id))).length,
      resetCountBeforeRequest,
    );

    // Replaying the already consumed challenge cannot issue another cookie/session.
    const replay = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, finishBody);
    assert.equal(replay.status, 401);
    assert.equal(replay.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, account.id))).length, 1);

    // A tampered protocol message is rejected without a cookie or session.
    const tamperAccount = await createOpaqueUser(
      `opaque-http-tamper-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const tamper = await startLogin(tamperAccount);
    const tamperedBytes = Buffer.from(tamper.finishLoginRequest, "base64url");
    const tamperedFirstByte = tamperedBytes.at(0);
    if (tamperedFirstByte === undefined) throw new Error("Expected OPAQUE finish message bytes");
    tamperedBytes[0] = tamperedFirstByte ^ 0xff;
    const tamperedFinish = tamperedBytes.toString("base64url");
    tamperedBytes.fill(0);
    const tamperResponse = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {
      email: tamperAccount.email,
      challengeId: tamper.challengeId,
      finishLoginRequest: tamperedFinish,
    });
    assert.equal(tamperResponse.status, 401);
    assert.equal(tamperResponse.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, tamperAccount.id))).length, 0);

    // A credential-version change after start invalidates the old challenge.
    const staleAccount = await createOpaqueUser(
      `opaque-http-stale-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const stale = await startLogin(staleAccount);
    await db.update(userCredential)
      .set({ credentialVersion: sql`"credentialVersion" + 1` })
      .where(eq(userCredential.userId, staleAccount.id));
    const staleResponse = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {
      email: staleAccount.email,
      challengeId: stale.challengeId,
      finishLoginRequest: stale.finishLoginRequest,
    });
    assert.equal(staleResponse.status, 401);
    assert.equal(staleResponse.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, staleAccount.id))).length, 0);

    // Unknown users take the dummy OPAQUE start path with the same response shape.
    const unknownClient = opaque.client.startLogin({ password: randomBytes(24).toString("base64url") });
    const unknownStart = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: `unknown-${randomUUID()}@example.invalid`,
      startLoginRequest: unknownClient.startLoginRequest,
    });
    assert.equal(unknownStart.status, 200);
    const unknownPayload = await unknownStart.json() as Record<string, unknown>;
    assert.deepEqual(Object.keys(unknownPayload).sort(), ["challengeId", "identifiers", "loginResponse"]);

  } finally {
    if (child) await stopServer(child);
    await smtpSink.close();
    await deleteUserFixtures( userIds);
    await rm(keyDirectory, { recursive: true, force: true });
    await rm(path.join(process.cwd(), distDir), { recursive: true, force: true });
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
