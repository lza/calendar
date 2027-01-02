import { db as testDb } from "../lib/db/client";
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
import { getClientIp } from "../lib/auth-rate-limit";
import { authAuditEvent, authDevice, authRateLimit, authSession, deviceEnrollmentChallenge, opaqueAccountRecovery, opaqueAccountRecoveryToken, opaqueLoginState, opaqueRecoveryCode, opaqueRecoveryRegistrationChallenge, opaqueRegistrationChallenge, passwordResetToken, user, userCredential } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { generateOpaqueRecoveryCode, hashOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code";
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


async function startSmtpSink(): Promise<{ port: number; messages: string[]; commands: string[]; connections: number; diagnostics: () => string; rejectNextDelivery: () => void; close: () => Promise<void> }> {
  const messages: string[] = [];
  const commands: string[] = [];
  let connections = 0;
  let rejectNextRecipient = false;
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
        } else if (/^MAIL FROM:/i.test(line)) {
          socket.write("250 2.1.0 ok\r\n");
        } else if (/^RCPT TO:/i.test(line)) {
          if (rejectNextRecipient) {
            rejectNextRecipient = false;
            socket.write("550 5.1.1 rejected by isolated HTTP test sink\r\n");
          } else {
            socket.write("250 2.1.0 ok\r\n");
          }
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
    rejectNextDelivery: () => { rejectNextRecipient = true; },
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
    await createUserWithCredential(testDb, {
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

  const jsonRequest = (url: string, body: unknown, ip = testIp) => fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Node's fetch does not automatically send browser Fetch Metadata.
      // Exercise the proxy's explicit same-origin metadata fallback instead
      // of assuming Next's normalized request origin matches the raw URL host.
      "Sec-Fetch-Site": "same-origin",
      "X-Real-IP": ip,
    },
    body: JSON.stringify(body),
  });

  const startLogin = async (account: { email: string; password: string }, ip = testIp) => {
    const client = opaque.client.startLogin({ password: account.password });
    const response = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: account.email,
      startLoginRequest: client.startLoginRequest,
    }, ip);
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
    const opaqueLoginAuditFailureUser = await createOpaqueUser(
      `opaque-login-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const opaqueLoginFinishAuditFailureUser = await createOpaqueUser(
      `opaque-login-finish-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryStartAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-start-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryCodeAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-code-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryCodeCreateAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-code-create-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryCodeRotateAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-code-rotate-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryCodeRotateExistingHashes = Array.from(
      { length: 10 },
      () => hashOpaqueRecoveryCode(generateOpaqueRecoveryCode()),
    );
    await db.insert(opaqueRecoveryCode).values(recoveryCodeRotateExistingHashes.map((codeHash) => ({
      id: randomUUID(),
      userId: recoveryCodeRotateAuditFailureUser.id,
      credentialVersion: 4,
      codeHash,
    })));
    const recoveryRegistrationStartAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-registration-start-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryFinishAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-finish-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const recoveryConfirmAuditFailureUser = await createOpaqueUser(
      `opaque-recovery-confirm-audit-failure-${randomUUID()}@example.invalid`,
      randomBytes(24).toString("base64url"),
    );
    const failedRegistrationEmail = `audit-failure-register-${randomUUID()}@example.invalid`;
    const passwordResetRequestAuditFailureUser = await createUserWithCredential(testDb, {
      email: `password-reset-request-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });
    userIds.push(passwordResetRequestAuditFailureUser.id);
    const passwordResetAuditFailurePassword = randomBytes(24).toString("base64url");
    const passwordResetAuditFailureUser = requiredAt(await db.insert(user).values({
      id: randomUUID(),
      email: `password-reset-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(passwordResetAuditFailurePassword),
      updatedAt: new Date(),
    }).returning({ id: user.id, email: user.email }), 0);
    userIds.push(passwordResetAuditFailureUser.id);
    const passwordResetAuditFailureToken = randomBytes(32).toString("hex");
    const passwordResetAuditFailureTokenHash = hashToken(passwordResetAuditFailureToken);
    await db.insert(passwordResetToken).values({
      id: randomUUID(), userId: passwordResetAuditFailureUser.id,
      tokenHash: passwordResetAuditFailureTokenHash, expiresAt: await databaseFutureDate(),
    });
    const registrationStartAuditFailurePassword = randomBytes(24).toString("base64url");
    const registrationStartAuditFailureUser = requiredAt(await db.insert(user).values({
      id: randomUUID(),
      email: `opaque-registration-start-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(registrationStartAuditFailurePassword),
      updatedAt: new Date(),
    }).returning({ id: user.id, email: user.email }), 0);
    userIds.push(registrationStartAuditFailureUser.id);
    const deviceFinishAuditFailurePassword = randomBytes(24).toString("base64url");
    const deviceFinishAuditFailureUser = await createUserWithCredential(testDb, {
      email: `device-finish-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(deviceFinishAuditFailurePassword),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });
    userIds.push(deviceFinishAuditFailureUser.id);
    const registrationFinishAuditFailurePassword = randomBytes(24).toString("base64url");
    const registrationFinishAuditFailureUser = await createUserWithCredential(testDb, {
      email: `opaque-registration-finish-audit-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(registrationFinishAuditFailurePassword),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });
    userIds.push(registrationFinishAuditFailureUser.id);
    const recoveryFixtureNow = new Date();
    const recoveryFixtureExpiry = await databaseFutureDate();
    const recoveryRegistrationStartFixtureId = randomUUID();
    const recoveryFinishFixtureId = randomUUID();
    await db.insert(opaqueAccountRecovery).values([
      {
        id: recoveryRegistrationStartFixtureId,
        userId: recoveryRegistrationStartAuditFailureUser.id,
        credentialVersion: 4,
        status: "FACTOR_VERIFIED",
        expiresAt: recoveryFixtureExpiry,
        emailVerifiedAt: recoveryFixtureNow,
        factorVerifiedAt: recoveryFixtureNow,
        updatedAt: recoveryFixtureNow,
      },
      {
        id: recoveryFinishFixtureId,
        userId: recoveryFinishAuditFailureUser.id,
        credentialVersion: 4,
        status: "FACTOR_VERIFIED",
        expiresAt: recoveryFixtureExpiry,
        emailVerifiedAt: recoveryFixtureNow,
        factorVerifiedAt: recoveryFixtureNow,
        updatedAt: recoveryFixtureNow,
      },
    ]);
    const recoveryFinishChallengeId = randomUUID();
    await db.insert(opaqueRecoveryRegistrationChallenge).values({
      id: recoveryFinishChallengeId,
      userId: recoveryFinishAuditFailureUser.id,
      recoveryId: recoveryFinishFixtureId,
      credentialVersion: 4,
      expiresAt: recoveryFixtureExpiry,
    });
    const recoveryFinishCredentialBefore = requiredAt(await db.select({
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
      opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, recoveryFinishAuditFailureUser.id)), 0);
    const passwordAuditFailureSpec = Buffer.from(JSON.stringify([
      { table: "AuthAuditEvent", userId: passwordAuditFailureUser.id, eventType: "PASSWORD_CHANGED", message: "injected HTTP password change audit failure" },
      { table: "AuthAuditEvent", userId: passwordResetAuditFailureUser.id, eventType: "PASSWORD_RESET_COMPLETED", message: "injected HTTP password reset completion audit failure" },
      { table: "AuthAuditEvent", userId: passwordResetRequestAuditFailureUser.id, eventType: "PASSWORD_RESET_REQUESTED", message: "injected HTTP password reset request audit failure" },
      { table: "AuthAuditEvent", userId: opaqueLoginAuditFailureUser.id, eventType: "OPAQUE_LOGIN_CHALLENGE_ISSUED", message: "injected HTTP OPAQUE login challenge audit failure" },
      { table: "AuthAuditEvent", userId: opaqueLoginFinishAuditFailureUser.id, eventType: "LOGIN_SUCCESS", message: "injected HTTP OPAQUE login completion audit failure" },
      { table: "AuthAuditEvent", userId: recoveryStartAuditFailureUser.id, eventType: "OPAQUE_ACCOUNT_RECOVERY_STARTED", message: "injected HTTP OPAQUE recovery start audit failure" },
      { table: "AuthAuditEvent", userId: recoveryCodeAuditFailureUser.id, eventType: "OPAQUE_RECOVERY_CODE_CONSUMED", message: "injected HTTP OPAQUE recovery-code audit failure" },
      { table: "AuthAuditEvent", userId: recoveryCodeCreateAuditFailureUser.id, eventType: "OPAQUE_RECOVERY_CODES_CREATED", message: "injected HTTP OPAQUE recovery-code creation audit failure" },
      { table: "AuthAuditEvent", userId: recoveryCodeRotateAuditFailureUser.id, eventType: "OPAQUE_RECOVERY_CODES_ROTATED", message: "injected HTTP OPAQUE recovery-code rotation audit failure" },
      { table: "AuthAuditEvent", userId: recoveryRegistrationStartAuditFailureUser.id, eventType: "OPAQUE_RECOVERY_REGISTRATION_STARTED", message: "injected HTTP OPAQUE recovery registration start audit failure" },
      { table: "AuthAuditEvent", userId: recoveryFinishAuditFailureUser.id, eventType: "OPAQUE_ACCOUNT_RECOVERY_COMPLETED", message: "injected HTTP OPAQUE recovery completion audit failure" },
      { table: "AuthAuditEvent", userId: recoveryConfirmAuditFailureUser.id, eventType: "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED", message: "injected HTTP OPAQUE recovery confirmation audit failure" },
      { table: "AuthAuditEvent", email: failedRegistrationEmail, eventType: "USER_REGISTERED", message: "injected HTTP user registration audit failure" },
      { table: "AuthAuditEvent", userId: registrationStartAuditFailureUser.id, eventType: "OPAQUE_REGISTRATION_STARTED", message: "injected HTTP OPAQUE registration start audit failure" },
      { table: "AuthAuditEvent", userId: registrationFinishAuditFailureUser.id, eventType: "OPAQUE_REGISTRATION_COMPLETED", message: "injected HTTP OPAQUE registration finish audit failure" },
      { table: "AuthAuditEvent", userId: registrationFinishAuditFailureUser.id, eventType: "DEVICE_ENROLLMENT_CHALLENGE_ISSUED", message: "injected HTTP device enrollment challenge audit failure" },
      { table: "AuthAuditEvent", userId: deviceFinishAuditFailureUser.id, eventType: "DEVICE_ENROLLED", message: "injected HTTP device enrollment completion audit failure" },
      { table: "AuthAuditEvent", userId: registrationFinishAuditFailureUser.id, eventType: "LOGOUT", message: "injected HTTP logout audit failure" },
    ]), "utf8").toString("base64");

    const launchServer = (opaquePrototypeEnabled = true) => {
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
          OPAQUE_PROTOTYPE_ENABLED: opaquePrototypeEnabled ? "true" : "false",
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

    // Recovery-code consumption must atomically advance the recovery state,
    // consume the digest-only code, and append its audit event.
    const recoveryCodeStart = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/start`, {
      email: recoveryCodeAuditFailureUser.email,
    });
    assert.equal(recoveryCodeStart.status, 200);
    await waitForCondition(async () => smtpSink.messages.some((message) =>
      message.includes("/opaque-recovery/confirm#token=") && message.includes(recoveryCodeAuditFailureUser.email)),
    "recovery-code failure fixture email");
    const recoveryCodeEmail = smtpSink.messages.find((message) =>
      message.includes("/opaque-recovery/confirm#token=") && message.includes(recoveryCodeAuditFailureUser.email));
    assert.ok(recoveryCodeEmail);
    const recoveryCodeEmailToken = recoveryCodeEmail.match(/opaque-recovery\/confirm#token=([a-f0-9]{64})/i)?.[1];
    assert.ok(recoveryCodeEmailToken);
    const recoveryCodeConfirm = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/confirm-email`, {
      token: recoveryCodeEmailToken,
    });
    assert.equal(recoveryCodeConfirm.status, 200);
    const recoveryCodeConfirmPayload = await recoveryCodeConfirm.json() as { recoveryId: string };
    const knownRecoveryCode = "2BCD2345".repeat(3) + "2B";
    await db.insert(opaqueRecoveryCode).values({
      id: randomUUID(),
      userId: recoveryCodeAuditFailureUser.id,
      credentialVersion: 4,
      codeHash: hashOpaqueRecoveryCode(knownRecoveryCode),
    });
    const failedRecoveryCodeConsume = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/verify-code`, {
      recoveryId: recoveryCodeConfirmPayload.recoveryId, code: knownRecoveryCode,
    });
    assert.equal(failedRecoveryCodeConsume.status, 503);
    assert.deepEqual(await failedRecoveryCodeConsume.json(), { message: "暂时无法验证恢复码，请稍后重试。" });
    const preservedRecoveryCodeState = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryCodeConfirmPayload.recoveryId)), 0);
    assert.equal(preservedRecoveryCodeState.status, "EMAIL_VERIFIED");
    assert.equal(preservedRecoveryCodeState.factorVerifiedAt, null);
    const preservedRecoveryCode = requiredAt(await db.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, recoveryCodeAuditFailureUser.id),
      eq(opaqueRecoveryCode.codeHash, hashOpaqueRecoveryCode(knownRecoveryCode)),
    )), 0);
    assert.equal(preservedRecoveryCode.consumedAt, null);
    assert.equal(preservedRecoveryCode.consumedByRecoveryId, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryCodeAuditFailureUser.id), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED"),
    ))).length, 0);

    // Recovery-registration start failure must preserve FACTOR_VERIFIED state
    // and must not leave a pending challenge.
    const failedRecoveryRegistrationStart = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/start`, {
      recoveryId: recoveryRegistrationStartFixtureId,
      registrationRequest: opaque.client.startRegistration({ password: "recovery-registration-start-failure" }).registrationRequest,
    });
    assert.equal(failedRecoveryRegistrationStart.status, 503);
    assert.deepEqual(await failedRecoveryRegistrationStart.json(), { message: "暂时无法开始恢复注册，请稍后重试。" });
    assert.equal(failedRecoveryRegistrationStart.headers.get("cache-control"), "no-store");
    assert.equal((await db.select({ id: opaqueRecoveryRegistrationChallenge.id }).from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.recoveryId, recoveryRegistrationStartFixtureId))).length, 0);
    assert.equal(requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryRegistrationStartFixtureId)), 0).status, "FACTOR_VERIFIED");
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryRegistrationStartAuditFailureUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_REGISTRATION_STARTED"),
    ))).length, 0);

    // Recovery completion replaces the credential and revokes dependent
    // sessions/challenges only if its audit event commits in the same transaction.
    const recoveryFinishProof = await startLogin(recoveryFinishAuditFailureUser);
    const recoveryFinishLogin = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {
      email: recoveryFinishAuditFailureUser.email,
      challengeId: recoveryFinishProof.challengeId,
      finishLoginRequest: recoveryFinishProof.finishLoginRequest,
    });
    assert.equal(recoveryFinishLogin.status, 200);
    const recoveryFinishCookie = recoveryFinishLogin.headers.get("set-cookie");
    assert.ok(recoveryFinishCookie);
    const recoveryFinishCookiePair = recoveryFinishCookie.split(";")[0];
    assert.ok(recoveryFinishCookiePair);
    const recoveryFinishSessionToken = recoveryFinishCookiePair.slice("calendar_auth=".length);
    const failedRecoveryCompletion = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/finish`, {
      challengeId: recoveryFinishChallengeId,
      registrationRecord: Buffer.from("recovery-failure-test-record", "utf8").toString("base64url"),
    });
    assert.equal(failedRecoveryCompletion.status, 503);
    assert.deepEqual(await failedRecoveryCompletion.json(), { message: "暂时无法完成账号恢复，请稍后重试。" });
    const preservedRecoveryFinish = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryFinishFixtureId)), 0);
    assert.equal(preservedRecoveryFinish.status, "FACTOR_VERIFIED");
    assert.equal(preservedRecoveryFinish.completedAt, null);
    const preservedRecoveryFinishChallenge = requiredAt(await db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, recoveryFinishChallengeId)), 0);
    assert.equal(preservedRecoveryFinishChallenge.consumedAt, null);
    const preservedRecoveryFinishCredential = requiredAt(await db.select({
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
      opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, recoveryFinishAuditFailureUser.id)), 0);
    assert.equal(preservedRecoveryFinishCredential.credentialVersion, recoveryFinishCredentialBefore.credentialVersion);
    assert.deepEqual(Buffer.from(preservedRecoveryFinishCredential.opaqueRecord ?? []),
      Buffer.from(recoveryFinishCredentialBefore.opaqueRecord ?? []));
    assert.equal(preservedRecoveryFinishCredential.opaqueKeyId, recoveryFinishCredentialBefore.opaqueKeyId);
    const preservedRecoveryFinishSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(recoveryFinishSessionToken))), 0);
    assert.equal(preservedRecoveryFinishSession.revokedAt, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryFinishAuditFailureUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_COMPLETED"),
    ))).length, 0);

    // Recovery-start audit failure remains enumeration-safe: the public
    // response is identical, while the recovery transaction and bearer token
    // are not persisted and no email is queued.
    const recoveryStartFailureMessagesBefore = smtpSink.messages.length;
    const failedRecoveryStart = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/start`, {
      email: recoveryStartAuditFailureUser.email,
    });
    assert.equal(failedRecoveryStart.status, 200);
    assert.equal(failedRecoveryStart.headers.get("cache-control"), "no-store");
    assert.deepEqual(await failedRecoveryStart.json(), {
      message: "如果该邮箱对应可用的 OPAQUE 账号，你将收到一封账号恢复确认邮件。请检查收件箱。",
    });
    assert.equal((await db.select({ id: opaqueAccountRecovery.id }).from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, recoveryStartAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: opaqueAccountRecoveryToken.id }).from(opaqueAccountRecoveryToken)
      .innerJoin(opaqueAccountRecovery, eq(opaqueAccountRecoveryToken.recoveryId, opaqueAccountRecovery.id))
      .where(eq(opaqueAccountRecovery.userId, recoveryStartAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryStartAuditFailureUser.id), eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_STARTED"),
    ))).length, 0);
    assert.equal(smtpSink.messages.length, recoveryStartFailureMessagesBefore);

    // Email-token consumption and EMAIL_VERIFIED transition must roll back
    // together when the confirmation audit cannot be committed.
    const recoveryConfirmStart = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/start`, {
      email: recoveryConfirmAuditFailureUser.email,
    });
    assert.equal(recoveryConfirmStart.status, 200);
    await waitForCondition(async () => smtpSink.messages.some((message) =>
      message.includes(`/opaque-recovery/confirm#token=`) &&
      message.includes(recoveryConfirmAuditFailureUser.email)),
    "recovery confirmation email for audit-failure fixture");
    const recoveryConfirmMessage = smtpSink.messages.find((message) =>
      message.includes("/opaque-recovery/confirm#token=") &&
      message.includes(recoveryConfirmAuditFailureUser.email));
    assert.ok(recoveryConfirmMessage);
    const recoveryConfirmToken = recoveryConfirmMessage.match(/opaque-recovery\/confirm#token=([a-f0-9]{64})/i)?.[1];
    assert.ok(recoveryConfirmToken);
    const recoveryConfirmRow = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, recoveryConfirmAuditFailureUser.id)), 0);
    assert.equal(recoveryConfirmRow.status, "PENDING_EMAIL");
    const recoveryConfirmStoredToken = requiredAt(await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, recoveryConfirmRow.id)), 0);
    const failedRecoveryConfirm = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/confirm-email`, {
      token: recoveryConfirmToken,
    });
    assert.equal(failedRecoveryConfirm.status, 503);
    assert.deepEqual(await failedRecoveryConfirm.json(), { message: "暂时无法确认恢复请求，请稍后重试" });
    const preservedRecoveryConfirm = requiredAt(await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, recoveryConfirmRow.id)), 0);
    assert.equal(preservedRecoveryConfirm.status, "PENDING_EMAIL");
    const preservedRecoveryConfirmToken = requiredAt(await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.id, recoveryConfirmStoredToken.id)), 0);
    assert.equal(preservedRecoveryConfirmToken.consumedAt, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryConfirmAuditFailureUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED"),
    ))).length, 0);

    // PASSWORD_RESET_REQUESTED is a non-atomic request audit around an
    // external email side effect. Its failure must retain the anti-enumeration
    // response; delivery/token state is inspected separately, not called rollback.
    const passwordResetRequestEmail = passwordResetRequestAuditFailureUser.email;
    assert.ok(passwordResetRequestEmail);
    const failedPasswordResetRequest = await jsonRequest(`${baseUrl}/api/auth/forgot-password`, {
      email: passwordResetRequestAuditFailureUser.email,
    });
    assert.equal(failedPasswordResetRequest.status, 200);
    assert.deepEqual(await failedPasswordResetRequest.json(), {
      message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。",
    });
    await waitForCondition(async () => smtpSink.messages.some((message) =>
      message.includes("/reset-password?token=") && message.includes(passwordResetRequestEmail)),
    "password reset request audit-failure email delivery");
    const failedPasswordResetRequestMessage = smtpSink.messages.find((message) =>
      message.includes("/reset-password?token=") && message.includes(passwordResetRequestEmail));
    assert.ok(failedPasswordResetRequestMessage);
    const failedPasswordResetRequestToken = failedPasswordResetRequestMessage.match(/reset-password\?token=([a-f0-9]{64})/i)?.[1];
    assert.ok(failedPasswordResetRequestToken);
    assert.equal((await db.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.userId, passwordResetRequestAuditFailureUser.id))).length, 1);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, passwordResetRequestAuditFailureUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_RESET_REQUESTED"),
    ))).length, 0);

    // Password reset must preserve the original password, bearer token and
    // credential/session state when PASSWORD_RESET_COMPLETED cannot be audited.
    const passwordResetAuditFailureHashBefore = requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, passwordResetAuditFailureUser.id)), 0).passwordHash;
    const failedPasswordReset = await jsonRequest(`${baseUrl}/api/auth/reset-password`, {
      token: passwordResetAuditFailureToken,
      password: "Dd4-" + randomBytes(24).toString("base64url"),
    });
    assert.equal(failedPasswordReset.status, 500);
    assert.deepEqual(await failedPasswordReset.json(), { message: "密码重置失败，请稍后重试" });
    assert.equal(failedPasswordReset.headers.get("set-cookie"), null);
    assert.equal(requiredAt(await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, passwordResetAuditFailureUser.id)), 0).passwordHash,
    passwordResetAuditFailureHashBefore);
    assert.equal((await db.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.tokenHash, passwordResetAuditFailureTokenHash))).length, 1);
    assert.equal((await db.select({ id: userCredential.id }).from(userCredential)
      .where(eq(userCredential.userId, passwordResetAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, passwordResetAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, passwordResetAuditFailureUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
    ))).length, 0);

    // OPAQUE login challenge issuance must fail closed if its immutable audit
    // event cannot be appended. The encrypted protocol state must not survive.
    const failedOpaqueLoginClient = opaque.client.startLogin({ password: opaqueLoginAuditFailureUser.password });
    const failedOpaqueLoginStart = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: opaqueLoginAuditFailureUser.email, startLoginRequest: failedOpaqueLoginClient.startLoginRequest,
    });
    assert.equal(failedOpaqueLoginStart.status, 503);
    assert.deepEqual(await failedOpaqueLoginStart.json(), { message: "暂时无法登录，请稍后重试" });
    assert.equal(failedOpaqueLoginStart.headers.get("cache-control"), "no-store");
    assert.equal(failedOpaqueLoginStart.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: opaqueLoginState.id }).from(opaqueLoginState)
      .where(eq(opaqueLoginState.userId, opaqueLoginAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, opaqueLoginAuditFailureUser.id), eq(authAuditEvent.eventType, "OPAQUE_LOGIN_CHALLENGE_ISSUED"),
    ))).length, 0);

    // OPAQUE login completion must not issue a session cookie when LOGIN_SUCCESS
    // cannot be persisted. The single-use challenge is consumed, but no session
    // or successful audit event may survive the failed session transaction.
    const failedOpaqueLoginFinishClient = opaque.client.startLogin({ password: opaqueLoginFinishAuditFailureUser.password });
    const failedOpaqueLoginFinishStart = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: opaqueLoginFinishAuditFailureUser.email,
      startLoginRequest: failedOpaqueLoginFinishClient.startLoginRequest,
    });
    assert.equal(failedOpaqueLoginFinishStart.status, 200);
    const failedOpaqueLoginFinishStartPayload = await failedOpaqueLoginFinishStart.json() as { challengeId: string; loginResponse: string };
    const failedOpaqueLoginFinishProof = opaque.client.finishLogin({
      clientLoginState: failedOpaqueLoginFinishClient.clientLoginState,
      loginResponse: failedOpaqueLoginFinishStartPayload.loginResponse,
      password: opaqueLoginFinishAuditFailureUser.password,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    });
    assert.ok(failedOpaqueLoginFinishProof);
    const failedOpaqueLoginFinish = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {
      email: opaqueLoginFinishAuditFailureUser.email,
      challengeId: failedOpaqueLoginFinishStartPayload.challengeId,
      finishLoginRequest: failedOpaqueLoginFinishProof.finishLoginRequest,
    });
    assert.equal(failedOpaqueLoginFinish.status, 401);
    assert.deepEqual(await failedOpaqueLoginFinish.json(), { message: "邮箱或密码不正确" });
    assert.equal(failedOpaqueLoginFinish.headers.get("cache-control"), "no-store");
    assert.equal(failedOpaqueLoginFinish.headers.get("set-cookie"), null);
    const consumedFailedOpaqueLoginState = requiredAt(await db.select().from(opaqueLoginState)
      .where(eq(opaqueLoginState.id, failedOpaqueLoginFinishStartPayload.challengeId)), 0);
    assert.ok(consumedFailedOpaqueLoginState.consumedAt);
    assert.equal((await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, opaqueLoginFinishAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, opaqueLoginFinishAuditFailureUser.id), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"),
    ))).length, 0);

    // Device enrollment finish must roll challenge consumption, device
    // creation, session binding and DEVICE_ENROLLED audit into one transaction.
    const failedDeviceLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: deviceFinishAuditFailureUser.email, password: deviceFinishAuditFailurePassword,
    });
    assert.equal(failedDeviceLogin.status, 200);
    const failedDeviceCookie = failedDeviceLogin.headers.get("set-cookie")?.split(";")[0];
    assert.ok(failedDeviceCookie);
    const failedDeviceStart = await fetch(`${baseUrl}/api/auth/device-enrollment/start`, {
      method: "POST",
      headers: { "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Origin: baseUrl, Cookie: failedDeviceCookie },
    });
    assert.equal(failedDeviceStart.status, 200);
    const failedDeviceChallenge = await failedDeviceStart.json() as { challengeId: string; nonce: string; proofMessage: string };
    const failedDeviceKeyPair = await webcrypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
    ) as CryptoKeyPair;
    const failedDevicePublicKey = Buffer.from(await webcrypto.subtle.exportKey("spki", failedDeviceKeyPair.publicKey));
    const failedDeviceSignature = Buffer.from(await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" }, failedDeviceKeyPair.privateKey,
      new TextEncoder().encode(failedDeviceChallenge.proofMessage),
    ));
    const failedDeviceFinish = await fetch(`${baseUrl}/api/auth/device-enrollment/finish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": testIp, Origin: baseUrl, Cookie: failedDeviceCookie,
      },
      body: JSON.stringify({
        challengeId: failedDeviceChallenge.challengeId,
        nonce: failedDeviceChallenge.nonce,
        publicKeySpki: failedDevicePublicKey.toString("base64url"),
        signature: failedDeviceSignature.toString("base64url"),
        label: "Audit failure device",
      }),
    });
    assert.equal(failedDeviceFinish.status, 503);
    assert.deepEqual(await failedDeviceFinish.json(), { message: "设备登记暂时不可用，请稍后重试。" });
    assert.equal(failedDeviceFinish.headers.get("cache-control"), "no-store");
    assert.equal(failedDeviceFinish.headers.get("set-cookie"), null);
    const preservedFailedDeviceChallenge = requiredAt(await db.select().from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.id, failedDeviceChallenge.challengeId)), 0);
    assert.equal(preservedFailedDeviceChallenge.status, "PENDING");
    assert.equal(preservedFailedDeviceChallenge.consumedAt, null);
    assert.equal((await db.select({ id: authDevice.id }).from(authDevice)
      .where(eq(authDevice.userId, deviceFinishAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, deviceFinishAuditFailureUser.id), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ))).length, 0);
    const failedDeviceSessionToken = failedDeviceCookie.slice("calendar_auth=".length);
    assert.equal((await db.select({ deviceId: authSession.deviceId }).from(authSession)
      .where(eq(authSession.tokenHash, hashToken(failedDeviceSessionToken)))).at(0)?.deviceId, null);

    // OPAQUE registration start creates a missing credential row and a
    // challenge in one transaction. An audit failure must roll both back.
    const failedRegistrationStartLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: registrationStartAuditFailureUser.email, password: registrationStartAuditFailurePassword,
    });
    assert.equal(failedRegistrationStartLogin.status, 200);
    const failedRegistrationStartCookie = failedRegistrationStartLogin.headers.get("set-cookie")?.split(";")[0];
    assert.ok(failedRegistrationStartCookie);
    const failedRegistrationStartClient = opaque.client.startRegistration({ password: registrationStartAuditFailurePassword });
    const failedRegistrationStart = await fetch(`${baseUrl}/api/auth/opaque/registration/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Cookie: failedRegistrationStartCookie },
      body: JSON.stringify({ currentPassword: registrationStartAuditFailurePassword, registrationRequest: failedRegistrationStartClient.registrationRequest }),
    });
    assert.equal(failedRegistrationStart.status, 503);
    assert.deepEqual(await failedRegistrationStart.json(), { message: "暂时无法开始 OPAQUE 注册，请稍后重试" });
    assert.equal(failedRegistrationStart.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: userCredential.id }).from(userCredential).where(eq(userCredential.userId, registrationStartAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: opaqueRegistrationChallenge.id }).from(opaqueRegistrationChallenge).where(eq(opaqueRegistrationChallenge.userId, registrationStartAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationStartAuditFailureUser.id), eq(authAuditEvent.eventType, "OPAQUE_REGISTRATION_STARTED"),
    ))).length, 0);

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
    const legacyUserEmail = legacyUser.email;
    assert.ok(legacyUserEmail);
    try {
      await waitForCondition(async () => smtpSink.messages.some((message) =>
        message.includes("/reset-password?token=") && message.includes(legacyUserEmail)),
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
    const passwordResetMessage = smtpSink.messages.find((message) =>
      message.includes("/reset-password?token=") && message.includes(legacyUserEmail));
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
    const publicRegistrationPassword = "Aa1-" + randomBytes(24).toString("base64url");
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

    // A USER_REGISTERED audit failure must roll back account creation while
    // retaining the endpoint's generic infrastructure-error response.
    const failedRegistration = await jsonRequest(`${baseUrl}/api/auth/register`, {
      email: failedRegistrationEmail,
      password: "Aa1-" + randomBytes(24).toString("base64url"),
      nickname: "Audit failure fixture",
    });
    assert.equal(failedRegistration.status, 500);
    assert.deepEqual(await failedRegistration.json(), { message: "注册失败，请检查数据库配置后重试" });
    assert.equal((await db.select({ id: user.id }).from(user).where(eq(user.email, failedRegistrationEmail))).length, 0);
    // A successful registration-start challenge followed by an injected
    // completion-audit failure must leave the challenge pending and credential
    // unchanged; challenge consumption and credential replacement are atomic
    // with OPAQUE_REGISTRATION_COMPLETED.
    const failedRegistrationFinishLogin = await jsonRequest(`${baseUrl}/api/auth/login`, {
      email: registrationFinishAuditFailureUser.email, password: registrationFinishAuditFailurePassword,
    });
    assert.equal(failedRegistrationFinishLogin.status, 200);
    const failedRegistrationFinishCookie = failedRegistrationFinishLogin.headers.get("set-cookie")?.split(";")[0];
    assert.ok(failedRegistrationFinishCookie);
    // Logout must not revoke the persisted session if its LOGOUT audit event
    // cannot be committed. The route must fail before clearing the browser cookie.
    const failedLogoutSessionToken = failedRegistrationFinishCookie.slice("calendar_auth=".length);
    const failedLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Cookie: failedRegistrationFinishCookie },
    });
    assert.equal(failedLogout.status, 500);
    assert.deepEqual(await failedLogout.json(), { success: false, code: "LOGOUT_UNAVAILABLE" });
    assert.equal(failedLogout.headers.get("set-cookie"), null);
    const preservedLogoutSession = requiredAt(await db.select().from(authSession)
      .where(eq(authSession.tokenHash, hashToken(failedLogoutSessionToken))), 0);
    assert.equal(preservedLogoutSession.revokedAt, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationFinishAuditFailureUser.id), eq(authAuditEvent.eventType, "LOGOUT"),
    ))).length, 0);

    // Device enrollment challenge issuance shares the audit transaction.
    // A rejected audit insert must not leave a pending challenge.
    const failedDeviceEnrollmentStart = await fetch(`${baseUrl}/api/auth/device-enrollment/start`, {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp,
        Origin: baseUrl, Cookie: failedRegistrationFinishCookie,
      },
    });
    assert.equal(failedDeviceEnrollmentStart.status, 503);
    assert.deepEqual(await failedDeviceEnrollmentStart.json(), { message: "设备登记暂时不可用，请稍后重试。" });
    assert.equal(failedDeviceEnrollmentStart.headers.get("cache-control"), "no-store");
    assert.equal(failedDeviceEnrollmentStart.headers.get("set-cookie"), null);
    assert.equal((await db.select({ id: deviceEnrollmentChallenge.id }).from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.userId, registrationFinishAuditFailureUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationFinishAuditFailureUser.id),
      eq(authAuditEvent.eventType, "DEVICE_ENROLLMENT_CHALLENGE_ISSUED"),
    ))).length, 0);

    const failedRegistrationFinishClient = opaque.client.startRegistration({ password: registrationFinishAuditFailurePassword });
    const failedRegistrationFinishStart = await fetch(`${baseUrl}/api/auth/opaque/registration/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Cookie: failedRegistrationFinishCookie },
      body: JSON.stringify({ currentPassword: registrationFinishAuditFailurePassword, registrationRequest: failedRegistrationFinishClient.registrationRequest }),
    });
    assert.equal(failedRegistrationFinishStart.status, 200);
    const failedRegistrationFinishStartPayload = await failedRegistrationFinishStart.json() as { challengeId: string; registrationResponse: string };
    const failedRegistrationFinishRecord = opaque.client.finishRegistration({
      clientRegistrationState: failedRegistrationFinishClient.clientRegistrationState,
      registrationResponse: failedRegistrationFinishStartPayload.registrationResponse,
      password: registrationFinishAuditFailurePassword, identifiers: OPAQUE_IDENTIFIERS, keyStretching: OPAQUE_KEY_STRETCHING,
    }).registrationRecord;
    const failedRegistrationFinish = await fetch(`${baseUrl}/api/auth/opaque/registration/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "X-Real-IP": testIp, Cookie: failedRegistrationFinishCookie },
      body: JSON.stringify({ challengeId: failedRegistrationFinishStartPayload.challengeId, registrationRecord: failedRegistrationFinishRecord }),
    });
    assert.equal(failedRegistrationFinish.status, 503);
    assert.deepEqual(await failedRegistrationFinish.json(), { message: "暂时无法保存 OPAQUE 注册结果" });
    assert.equal(failedRegistrationFinish.headers.get("cache-control"), "no-store");
    assert.equal(failedRegistrationFinish.headers.get("set-cookie"), null);
    const preservedRegistrationFinishChallenge = requiredAt(await db.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.id, failedRegistrationFinishStartPayload.challengeId)), 0);
    assert.equal(preservedRegistrationFinishChallenge.consumedAt, null);
    const preservedRegistrationFinishCredential = requiredAt(await db.select({
      authScheme: userCredential.authScheme, credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord, opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, registrationFinishAuditFailureUser.id)), 0);
    assert.equal(preservedRegistrationFinishCredential.authScheme, "LEGACY_SCRYPT");
    assert.equal(preservedRegistrationFinishCredential.credentialVersion, 0);
    assert.equal(preservedRegistrationFinishCredential.opaqueRecord, null);
    assert.equal(preservedRegistrationFinishCredential.opaqueKeyId, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationFinishAuditFailureUser.id), eq(authAuditEvent.eventType, "OPAQUE_REGISTRATION_COMPLETED"),
    ))).length, 0);

    // Exercise both OPAQUE registration handlers using an authenticated legacy account.
    const registrationPassword = randomBytes(24).toString("base64url");
    const registrationUser = await createUserWithCredential(testDb, {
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
    const registrationRequest = (url: string, body: unknown, authenticated = true, ip = testIp) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "X-Real-IP": ip,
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
    const anonymousRegistrationFinish = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/finish`,
      { challengeId: randomUUID(), registrationRecord: "AQ==" },
      false,
      "192.0.2.190",
    );
    assert.equal(anonymousRegistrationFinish.status, 401);
    assert.equal(anonymousRegistrationFinish.headers.get("set-cookie"), null);

    const wrongCurrentPasswordClient = opaque.client.startRegistration({ password: registrationPassword });
    const wrongCurrentPasswordStart = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/start`,
      { currentPassword: "not-the-current-password", registrationRequest: wrongCurrentPasswordClient.registrationRequest },
      true,
      "192.0.2.191",
    );
    assert.equal(wrongCurrentPasswordStart.status, 401);
    assert.equal((await db.select({ id: opaqueRegistrationChallenge.id }).from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.userId, registrationUser.id))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, registrationUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_REGISTRATION_STARTED"),
    ))).length, 0);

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
    const invalidRegistrationFinish = await registrationRequest(
      `${baseUrl}/api/auth/opaque/registration/finish`,
      { challengeId: randomUUID(), registrationRecord: "!" },
      true,
      "192.0.2.192",
    );
    assert.equal(invalidRegistrationFinish.status, 422);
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
    const enrolledLegacyUser = await createUserWithCredential(testDb, {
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
    const enrolledNewPassword = "Aa1-" + randomBytes(24).toString("base64url");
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
    const authenticatedJsonRequest = (
      url: string,
      body: unknown,
      sessionCookie: string = cookieValue,
      ip: string = testIp,
    ) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": ip,
        Cookie: sessionCookie,
      },
      body: JSON.stringify(body),
    });
    const anonymousRecoveryCodes = await fetch(`${baseUrl}/api/account/opaque-recovery-codes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": "192.0.2.193",
      },
      body: JSON.stringify({}),
    });
    assert.equal(anonymousRecoveryCodes.status, 401);
    assert.equal(anonymousRecoveryCodes.headers.get("set-cookie"), null);
    const invalidRecoveryCodesShape = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "INVALID", challengeId: randomUUID(), finishLoginRequest: "AQ==" },
      cookieValue,
      "192.0.2.194",
    );
    assert.equal(invalidRecoveryCodesShape.status, 422);

    const initialRecoveryProof = await startLogin(account);

    // Persist the proof in this process, then exercise recovery-code issuance
    // in a fresh process with an empty key-provider cache.
    if (child) await stopServer(child);
    child = launchServer();
    await waitForServer(child, baseUrl);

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

    // A syntactically valid but cryptographically invalid fresh proof is
    // consumed once, rejected with 409, and cannot revoke the existing code set.
    const invalidFreshRecoveryProof = await startLogin(account);
    const invalidFreshProofBytes = Buffer.from(invalidFreshRecoveryProof.finishLoginRequest, "base64");
    const firstProofByte = invalidFreshProofBytes[0];
    assert.notEqual(firstProofByte, undefined);
    invalidFreshProofBytes[0] = firstProofByte! ^ 1;
    const invalidFreshProofResponse = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      {
        mode: "ROTATE",
        challengeId: invalidFreshRecoveryProof.challengeId,
        finishLoginRequest: invalidFreshProofBytes.toString("base64"),
      },
      cookieValue,
      "192.0.2.195",
    );
    assert.equal(invalidFreshProofResponse.status, 409);
    const [invalidFreshProofState] = await db.select({ consumedAt: opaqueLoginState.consumedAt })
      .from(opaqueLoginState).where(eq(opaqueLoginState.id, invalidFreshRecoveryProof.challengeId));
    assert.ok(invalidFreshProofState?.consumedAt);
    const codesAfterInvalidProof = await db.select().from(opaqueRecoveryCode)
      .where(eq(opaqueRecoveryCode.userId, account.id));
    assert.deepEqual(codesAfterInvalidProof.map((row) => row.codeHash).sort(),
      initialRecoveryRows.map((row) => row.codeHash).sort());
    assert.ok(codesAfterInvalidProof.every((row) => row.revokedAt === null && row.consumedAt === null));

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

    // The recovery-code lifecycle is one transaction boundary: the fresh
    // OPAQUE proof claim, INITIAL/ROTATE row mutations and success audit must
    // either all commit or all roll back through the actual HTTP handler.
    const establishRecoveryCodeSession = async (
      fixture: { email: string; password: string },
      ip: string,
    ) => {
      const loginProof = await startLogin(fixture, ip);
      const loginResponse = await jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {
        email: fixture.email,
        challengeId: loginProof.challengeId,
        finishLoginRequest: loginProof.finishLoginRequest,
      }, ip);
      const loginBody = await loginResponse.text();
      assert.equal(loginResponse.status, 200, `recovery-code fixture login failed: ${loginBody}\\n${serverOutput}`);
      const sessionCookie = loginResponse.headers.get("set-cookie")?.split(";")[0];
      assert.ok(sessionCookie, "recovery-code fixture must receive a cookie-backed session");
      return sessionCookie;
    };

    const createFailureIp = "192.0.2.10";
    const createFailureCookie = await establishRecoveryCodeSession(recoveryCodeCreateAuditFailureUser, createFailureIp);
    const createFailureProof = await startLogin(recoveryCodeCreateAuditFailureUser, createFailureIp);
    const failedRecoveryCodeCreation = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "INITIAL", ...createFailureProof },
      createFailureCookie,
      createFailureIp,
    );
    assert.equal(failedRecoveryCodeCreation.status, 503, serverOutput);
    assert.deepEqual(await failedRecoveryCodeCreation.json(), { message: "暂时无法签发恢复码，请稍后重试。" });
    assert.equal(failedRecoveryCodeCreation.headers.get("set-cookie"), null);
    assert.equal(failedRecoveryCodeCreation.headers.get("cache-control"), "no-store");
    const failedCreatedCodeRows = await db.select().from(opaqueRecoveryCode)
      .where(eq(opaqueRecoveryCode.userId, recoveryCodeCreateAuditFailureUser.id));
    assert.equal(failedCreatedCodeRows.length, 0);
    const [createProofAfterFailure] = await db.select({ consumedAt: opaqueLoginState.consumedAt })
      .from(opaqueLoginState).where(eq(opaqueLoginState.id, createFailureProof.challengeId));
    assert.ok(createProofAfterFailure);
    assert.equal(createProofAfterFailure.consumedAt, null);
    const failedCreatedAuditRows = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryCodeCreateAuditFailureUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_CREATED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(failedCreatedAuditRows.length, 0);

    const rotateFailureIp = "192.0.2.11";
    const rotateFailureCookie = await establishRecoveryCodeSession(recoveryCodeRotateAuditFailureUser, rotateFailureIp);
    const rotateFailureProof = await startLogin(recoveryCodeRotateAuditFailureUser, rotateFailureIp);
    const failedRecoveryCodeRotation = await authenticatedJsonRequest(
      `${baseUrl}/api/account/opaque-recovery-codes`,
      { mode: "ROTATE", ...rotateFailureProof },
      rotateFailureCookie,
      rotateFailureIp,
    );
    assert.equal(failedRecoveryCodeRotation.status, 503, serverOutput);
    assert.deepEqual(await failedRecoveryCodeRotation.json(), { message: "暂时无法签发恢复码，请稍后重试。" });
    assert.equal(failedRecoveryCodeRotation.headers.get("set-cookie"), null);
    assert.equal(failedRecoveryCodeRotation.headers.get("cache-control"), "no-store");
    const preservedRecoveryCodeRows = await db.select().from(opaqueRecoveryCode)
      .where(eq(opaqueRecoveryCode.userId, recoveryCodeRotateAuditFailureUser.id));
    assert.equal(preservedRecoveryCodeRows.length, 10);
    assert.deepEqual(
      preservedRecoveryCodeRows.map((row) => row.codeHash).sort(),
      [...recoveryCodeRotateExistingHashes].sort(),
    );
    assert.ok(preservedRecoveryCodeRows.every((row) => row.revokedAt === null && row.consumedAt === null));
    const [rotateProofAfterFailure] = await db.select({ consumedAt: opaqueLoginState.consumedAt })
      .from(opaqueLoginState).where(eq(opaqueLoginState.id, rotateFailureProof.challengeId));
    assert.ok(rotateProofAfterFailure);
    assert.equal(rotateProofAfterFailure.consumedAt, null);
    const failedRotatedAuditRows = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, recoveryCodeRotateAuditFailureUser.id),
      eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_ROTATED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(failedRotatedAuditRows.length, 0);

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

    // SMTP rejection is a deferred external side effect, not a database
    // transaction failure. The public password-reset response stays generic,
    // while the reserved token remains digest-only until its bounded expiry.
    const smtpFailurePassword = randomBytes(24).toString("base64url");
    const smtpFailureUser = await createUserWithCredential(testDb, {
      email: `smtp-failure-${randomUUID()}@example.invalid`,
      passwordHash: await hashPassword(smtpFailurePassword),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });
    userIds.push(smtpFailureUser.id);
    const resetMessagesBeforeFailure = smtpSink.messages.length;
    smtpSink.rejectNextDelivery();
    const rejectedResetEmail = await jsonRequest(
      `${baseUrl}/api/auth/forgot-password`,
      { email: smtpFailureUser.email },
      "192.0.2.180",
    );
    assert.equal(rejectedResetEmail.status, 200);
    assert.deepEqual(await rejectedResetEmail.json(), {
      message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。",
    });
    assert.equal(smtpSink.messages.length, resetMessagesBeforeFailure);
    const rejectedResetTokens = await db.select().from(passwordResetToken)
      .where(eq(passwordResetToken.userId, smtpFailureUser.id));
    assert.equal(rejectedResetTokens.length, 1);
    assert.match(rejectedResetTokens[0]?.tokenHash ?? "", /^[a-f0-9]{64}$/);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, smtpFailureUser.id),
      eq(authAuditEvent.eventType, "PASSWORD_RESET_REQUESTED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ))).length, 1);

    // OPAQUE recovery uses Next.js after(): the same public response is
    // returned before SMTP completes. A rejected recipient must leave the
    // pending recovery/token transaction intact and expose no token to HTTP.
    const recoveryFailureMessagesBefore = smtpSink.messages.length;
    const recoveryFailureConnectionsBefore = smtpSink.connections;
    smtpSink.rejectNextDelivery();
    const rejectedRecoveryEmail = await jsonRequest(
      `${baseUrl}/api/auth/opaque/recovery/start`,
      { email: account.email },
      "192.0.2.181",
    );
    assert.equal(rejectedRecoveryEmail.status, 200);
    assert.deepEqual(await rejectedRecoveryEmail.json(), {
      message: "如果该邮箱对应可用的 OPAQUE 账号，你将收到一封账号恢复确认邮件。请检查收件箱。",
    });
    await waitForCondition(async () => smtpSink.connections > recoveryFailureConnectionsBefore,
      "rejected OPAQUE recovery SMTP delivery attempt");
    await waitForCondition(async () => (await db.select({ id: opaqueAccountRecovery.id })
      .from(opaqueAccountRecovery).where(and(
        eq(opaqueAccountRecovery.userId, account.id),
        eq(opaqueAccountRecovery.status, "PENDING_EMAIL"),
      ))).length === 1, "pending OPAQUE recovery transaction after SMTP rejection");
    assert.equal(smtpSink.messages.length, recoveryFailureMessagesBefore);
    const rejectedRecoveryRow = requiredAt(await db.select({
      id: opaqueAccountRecovery.id,
    }).from(opaqueAccountRecovery).where(and(
      eq(opaqueAccountRecovery.userId, account.id),
      eq(opaqueAccountRecovery.status, "PENDING_EMAIL"),
    )), 0);
    const rejectedRecoveryToken = requiredAt(await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, rejectedRecoveryRow.id)), 0);
    assert.match(rejectedRecoveryToken.tokenHash, /^[a-f0-9]{64}$/);
    assert.equal(rejectedRecoveryToken.consumedAt, null);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, account.id),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_STARTED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ))).length, 1);

    const invalidRecoveryStartEmail = await jsonRequest(
      `${baseUrl}/api/auth/opaque/recovery/start`,
      { email: "not-an-email" },
      "192.0.2.196",
    );
    assert.equal(invalidRecoveryStartEmail.status, 422);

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
    await waitForCondition(async () => smtpSink.messages.some((message) =>
      message.includes("/opaque-recovery/confirm#token=") && message.includes(account.email)),
      "OPAQUE recovery confirmation email delivery");
    const opaqueRecoveryMessage = smtpSink.messages.find((message) =>
      message.includes("/opaque-recovery/confirm#token=") && message.includes(account.email));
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

    // Exercise every Auth/OPAQUE HTTP rate-limit bucket through the real
    // Route Handlers. Seed each bucket at its configured ceiling, then prove
    // the next request is rejected before parsing/service side effects. IP
    // identifiers are derived through the same trusted-proxy helper used by
    // production, so this remains deterministic with or without a trusted
    // X-Real-IP deployment setting.
    let rateLimitIpSequence = 40;
    const nextRateLimitIp = () => `192.0.2.${rateLimitIpSequence++}`;
    const rateLimitRequest = (
      url: string,
      options: { ip: string; method?: "POST" | "PATCH"; body?: unknown; cookie?: string; origin?: string },
    ) => {
      const headers = new Headers({
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": options.ip,
      });
      if (options.body !== undefined) headers.set("Content-Type", "application/json");
      if (options.cookie) headers.set("Cookie", options.cookie);
      if (options.origin) headers.set("Origin", options.origin);
      return fetch(url, {
        method: options.method ?? "POST",
        headers,
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });
    };
    let rateLimitAssertions = 0;
    const expectRateLimited = async (
      scope: string,
      identifier: string,
      limit: number,
      request: () => Promise<Response>,
    ) => {
      const key = createHash("sha256")
        .update(`${scope}:${identifier.trim().toLowerCase()}`)
        .digest("hex");
      const now = new Date();
      await db.insert(authRateLimit).values({
        key,
        count: limit,
        windowStartedAt: now,
        updatedAt: now,
      }).onConflictDoUpdate({
        target: authRateLimit.key,
        set: { count: limit, windowStartedAt: now, updatedAt: now },
      });
      try {
        const response = await request();
        assert.equal(response.status, 429, `${scope} did not enforce its HTTP rate limit: ${await response.clone().text()}\\n${serverOutput}`);
        assert.deepEqual(await response.json(), { message: "请求过于频繁，请稍后再试。" });
        const retryAfter = response.headers.get("retry-after");
        assert.ok(retryAfter && /^[1-9]\d*$/.test(retryAfter), `${scope} must return a positive Retry-After value`);
        assert.equal(response.headers.get("cache-control"), "no-store");
        rateLimitAssertions += 1;
      } finally {
        await db.delete(authRateLimit).where(eq(authRateLimit.key, key));
      }
    };
    const expectIpRateLimited = async (
      scope: string,
      limit: number,
      request: (ip: string) => Promise<Response>,
    ) => {
      const ip = nextRateLimitIp();
      // The isolated Next.js child is launched with AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip.
      // Mirror that exact trust configuration while deriving the bucket key in
      // this parent test process; its environment is otherwise independent.
      const previousTrustedHeader = process.env.AUTH_TRUSTED_CLIENT_IP_HEADER;
      process.env.AUTH_TRUSTED_CLIENT_IP_HEADER = "x-real-ip";
      let identifier: string;
      try {
        identifier = getClientIp(new Request(baseUrl, { headers: { "X-Real-IP": ip } }));
      } finally {
        if (previousTrustedHeader === undefined) delete process.env.AUTH_TRUSTED_CLIENT_IP_HEADER;
        else process.env.AUTH_TRUSTED_CLIENT_IP_HEADER = previousTrustedHeader;
      }
      await expectRateLimited(scope, identifier, limit, () => request(ip));
    };

    // IP buckets: every method that declares an IP bucket must fail closed
    // before body parsing or service execution when that bucket is exhausted.
    await expectIpRateLimited("register:ip", 8, (ip) => jsonRequest(`${baseUrl}/api/auth/register`, {}, ip));
    await expectIpRateLimited("login:ip", 30, (ip) => jsonRequest(`${baseUrl}/api/auth/login`, {}, ip));
    await expectIpRateLimited("forgot-password:ip", 10, (ip) => jsonRequest(`${baseUrl}/api/auth/forgot-password`, {}, ip));
    await expectIpRateLimited("reset-password:ip", 10, (ip) => jsonRequest(`${baseUrl}/api/auth/reset-password`, {}, ip));
    await expectIpRateLimited("device-enrollment-start:ip", 30, (ip) =>
      rateLimitRequest(`${baseUrl}/api/auth/device-enrollment/start`, { ip, cookie: registrationCookiePair, origin: baseUrl }));
    await expectIpRateLimited("device-enrollment-finish:ip", 20, (ip) =>
      rateLimitRequest(`${baseUrl}/api/auth/device-enrollment/finish`, { ip, cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    await expectIpRateLimited("opaque-login-start:ip", 20, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {}, ip));
    await expectIpRateLimited("opaque-login-finish:ip", 20, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, {}, ip));
    await expectIpRateLimited("opaque-register-start:ip", 5, (ip) =>
      rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/start`, { ip, cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    await expectIpRateLimited("opaque-register-finish:ip", 5, (ip) =>
      rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/finish`, { ip, cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    await expectIpRateLimited("opaque-recovery-start:ip", 10, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/recovery/start`, {}, ip));
    await expectIpRateLimited("opaque-recovery-confirm:ip", 20, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/recovery/confirm-email`, {}, ip));
    await expectIpRateLimited("opaque-recovery-code:ip", 20, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/recovery/verify-code`, {}, ip));
    await expectIpRateLimited("opaque-recovery-registration-start:ip", 5, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/start`, {}, ip));
    await expectIpRateLimited("opaque-recovery-registration-finish:ip", 5, (ip) => jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/finish`, {}, ip));
    await expectIpRateLimited("change-password:ip", 30, (ip) =>
      rateLimitRequest(`${baseUrl}/api/account/password`, { ip, method: "PATCH", cookie: registrationCookiePair, body: {} }));
    await expectIpRateLimited("opaque-recovery-codes:ip", 5, (ip) =>
      rateLimitRequest(`${baseUrl}/api/account/opaque-recovery-codes`, { ip, cookie: registrationCookiePair, body: {} }));

    // Secondary buckets: exercise email, user, recovery-transaction and
    // challenge identifiers independently of their preceding IP buckets.
    const registerLimitEmail = `rate-limit-register-${randomUUID()}@example.invalid`;
    await expectRateLimited("register:email", registerLimitEmail, 5, () =>
      jsonRequest(`${baseUrl}/api/auth/register`, { email: registerLimitEmail, password: "Aa1-" + randomBytes(24).toString("base64url"), nickname: "Rate limit" }, nextRateLimitIp()));
    const loginLimitEmail = `rate-limit-login-${randomUUID()}@example.invalid`;
    await expectRateLimited("login:email", loginLimitEmail, 10, () =>
      jsonRequest(`${baseUrl}/api/auth/login`, { email: loginLimitEmail, password: randomBytes(24).toString("base64url") }, nextRateLimitIp()));
    const forgotLimitEmail = `rate-limit-forgot-${randomUUID()}@example.invalid`;
    await expectRateLimited("forgot-password:email", forgotLimitEmail, 3, () =>
      jsonRequest(`${baseUrl}/api/auth/forgot-password`, { email: forgotLimitEmail }, nextRateLimitIp()));
    const opaqueLoginStartLimitEmail = `rate-limit-opaque-start-${randomUUID()}@example.invalid`;
    const opaqueLoginStartLimitClient = opaque.client.startLogin({ password: randomBytes(24).toString("base64url") });
    await expectRateLimited("opaque-login-start:email", opaqueLoginStartLimitEmail, 8, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, { email: opaqueLoginStartLimitEmail, startLoginRequest: opaqueLoginStartLimitClient.startLoginRequest }, nextRateLimitIp()));
    const opaqueLoginFinishLimitEmail = `rate-limit-opaque-finish-${randomUUID()}@example.invalid`;
    await expectRateLimited("opaque-login-finish:email", opaqueLoginFinishLimitEmail, 8, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/login/finish`, { email: opaqueLoginFinishLimitEmail, challengeId: randomUUID(), finishLoginRequest: Buffer.alloc(32, 7).toString("base64url") }, nextRateLimitIp()));
    const opaqueRecoveryLimitEmail = `rate-limit-opaque-recovery-${randomUUID()}@example.invalid`;
    await expectRateLimited("opaque-recovery-start:email", opaqueRecoveryLimitEmail, 3, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/recovery/start`, { email: opaqueRecoveryLimitEmail }, nextRateLimitIp()));

    await expectRateLimited("device-enrollment-start:user", registrationUser.id, 10, () =>
      rateLimitRequest(`${baseUrl}/api/auth/device-enrollment/start`, { ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl }));
    await expectRateLimited("device-enrollment-finish:user", registrationUser.id, 10, () =>
      rateLimitRequest(`${baseUrl}/api/auth/device-enrollment/finish`, { ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    await expectRateLimited("opaque-register-start:user", registrationUser.id, 5, () =>
      rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/start`, { ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    await expectRateLimited("opaque-register-finish:user", registrationUser.id, 5, () =>
      rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/finish`, { ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl, body: {} }));
    const transactionLimitRecoveryId = randomUUID();
    await expectRateLimited("opaque-recovery-code:transaction", transactionLimitRecoveryId, 10, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/recovery/verify-code`, { recoveryId: transactionLimitRecoveryId, code: generateOpaqueRecoveryCode() }, nextRateLimitIp()));
    const registrationStartLimitRecoveryId = randomUUID();
    const registrationStartLimitClient = opaque.client.startRegistration({ password: randomBytes(24).toString("base64url") });
    await expectRateLimited("opaque-recovery-registration-start:transaction", registrationStartLimitRecoveryId, 5, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/start`, { recoveryId: registrationStartLimitRecoveryId, registrationRequest: registrationStartLimitClient.registrationRequest }, nextRateLimitIp()));
    const registrationFinishLimitChallengeId = randomUUID();
    await expectRateLimited("opaque-recovery-registration-finish:challenge", registrationFinishLimitChallengeId, 5, () =>
      jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/finish`, { challengeId: registrationFinishLimitChallengeId, registrationRecord: Buffer.from("rate-limit-registration-record").toString("base64url") }, nextRateLimitIp()));
    await expectRateLimited("change-password:user", registrationUser.id, 10, () =>
      rateLimitRequest(`${baseUrl}/api/account/password`, { ip: nextRateLimitIp(), method: "PATCH", cookie: registrationCookiePair, body: {} }));
    await expectRateLimited("opaque-recovery-codes:user", registrationUser.id, 5, () =>
      rateLimitRequest(`${baseUrl}/api/account/opaque-recovery-codes`, { ip: nextRateLimitIp(), cookie: registrationCookiePair, body: {} }));
    assert.equal(rateLimitAssertions, 32, "all 17 IP and 15 secondary Auth/OPAQUE HTTP rate-limit buckets must be exercised");

    // Distinct OPAQUE parser budgets are asserted at the real HTTP boundary.
    const opaqueLoginOversized = await jsonRequest(`${baseUrl}/api/auth/opaque/login/start`, {
      email: `oversized-opaque-login-${randomUUID()}@example.invalid`,
      startLoginRequest: "A".repeat(13 * 1024),
    }, nextRateLimitIp());
    assert.equal(opaqueLoginOversized.status, 413);
    const opaqueRegistrationStartOversized = await rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/start`, {
      ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl,
      body: { currentPassword: "x", registrationRequest: "A".repeat(13 * 1024) },
    });
    assert.equal(opaqueRegistrationStartOversized.status, 413);
    const opaqueRecoveryRegistrationStartOversized = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/start`, {
      recoveryId: randomUUID(), registrationRequest: "A".repeat(13 * 1024),
    }, nextRateLimitIp());
    assert.equal(opaqueRecoveryRegistrationStartOversized.status, 413);
    const opaqueRecoveryCodesOversized = await rateLimitRequest(`${baseUrl}/api/account/opaque-recovery-codes`, {
      ip: nextRateLimitIp(), cookie: registrationCookiePair,
      body: { mode: "INITIAL", challengeId: randomUUID(), finishLoginRequest: "A".repeat(13 * 1024) },
    });
    assert.equal(opaqueRecoveryCodesOversized.status, 413);
    const opaqueRegistrationFinishOversized = await rateLimitRequest(`${baseUrl}/api/auth/opaque/registration/finish`, {
      ip: nextRateLimitIp(), cookie: registrationCookiePair, origin: baseUrl,
      body: { challengeId: randomUUID(), registrationRecord: "A".repeat(41 * 1024) },
    });
    assert.equal(opaqueRegistrationFinishOversized.status, 413);
    const opaqueRecoveryRegistrationFinishOversized = await jsonRequest(`${baseUrl}/api/auth/opaque/recovery/registration/finish`, {
      challengeId: randomUUID(), registrationRecord: "A".repeat(41 * 1024),
    }, nextRateLimitIp());
    assert.equal(opaqueRecoveryRegistrationFinishOversized.status, 413);

    // The 12 KiB OPAQUE login-finish budget and the default 16 KiB
    // OPAQUE email/code-recovery budgets are asserted at the real HTTP boundary.
    const opaqueDefaultLimitCases = [
      { path: "/api/auth/opaque/login/finish", maxBytes: 12 * 1024 },
      { path: "/api/auth/opaque/recovery/start", maxBytes: 16 * 1024 },
      { path: "/api/auth/opaque/recovery/confirm-email", maxBytes: 16 * 1024 },
      { path: "/api/auth/opaque/recovery/verify-code", maxBytes: 16 * 1024 },
    ];
    for (const item of opaqueDefaultLimitCases) {
      const response = await jsonRequest(
        `${baseUrl}${item.path}`,
        { payload: "x".repeat(item.maxBytes) },
        nextRateLimitIp(),
      );
      assert.equal(response.status, 413, `${item.path} must enforce its configured streaming body limit`);
      assert.deepEqual(await response.json(), { message: "请求内容过大" });
    }

    // The shared bounded JSON reader maps malformed UTF-8/JSON input to HTTP 400.
    const malformedJsonResponse = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        "X-Real-IP": nextRateLimitIp(),
      },
      body: "{",
    });
    assert.equal(malformedJsonResponse.status, 400);
    assert.deepEqual(await malformedJsonResponse.json(), { message: "请求内容必须是合法 JSON" });

    // Reboot the actual Next.js process with the prototype disabled. Seed every
    // OPAQUE IP bucket at its ceiling first: the feature gate must win before
    // rate limiting, authentication, parsing, SMTP or database side effects.
    if (child) await stopServer(child);
    child = launchServer(false);
    await waitForServer(child, baseUrl);

    const disabledOpaqueIp = "192.0.2.250";
    const previousTrustedHeader = process.env.AUTH_TRUSTED_CLIENT_IP_HEADER;
    process.env.AUTH_TRUSTED_CLIENT_IP_HEADER = "x-real-ip";
    let disabledOpaqueIpIdentifier: string;
    try {
      disabledOpaqueIpIdentifier = getClientIp(new Request(baseUrl, {
        headers: { "X-Real-IP": disabledOpaqueIp },
      }));
    } finally {
      if (previousTrustedHeader === undefined) delete process.env.AUTH_TRUSTED_CLIENT_IP_HEADER;
      else process.env.AUTH_TRUSTED_CLIENT_IP_HEADER = previousTrustedHeader;
    }

    const disabledOpaqueRoutes = [
      { path: "/api/auth/opaque/login/start", scope: "opaque-login-start:ip", limit: 20, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/auth/opaque/login/finish", scope: "opaque-login-finish:ip", limit: 20, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/auth/opaque/registration/start", scope: "opaque-register-start:ip", limit: 5, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/auth/opaque/registration/finish", scope: "opaque-register-finish:ip", limit: 5, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/auth/opaque/recovery/start", scope: "opaque-recovery-start:ip", limit: 10, message: "Not found" },
      { path: "/api/auth/opaque/recovery/confirm-email", scope: "opaque-recovery-confirm:ip", limit: 20, message: "Not found" },
      { path: "/api/auth/opaque/recovery/verify-code", scope: "opaque-recovery-code:ip", limit: 20, message: "Not found" },
      { path: "/api/auth/opaque/recovery/registration/start", scope: "opaque-recovery-registration-start:ip", limit: 5, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/auth/opaque/recovery/registration/finish", scope: "opaque-recovery-registration-finish:ip", limit: 5, message: "OPAQUE 原型接口尚未启用" },
      { path: "/api/account/opaque-recovery-codes", scope: "opaque-recovery-codes:ip", limit: 5, message: "Not found" },
    ] as const;
    const disabledBucketKeys: string[] = [];
    const disabledBucketTime = new Date();
    try {
      for (const route of disabledOpaqueRoutes) {
        const key = createHash("sha256")
          .update(`${route.scope}:${disabledOpaqueIpIdentifier.trim().toLowerCase()}`)
          .digest("hex");
        disabledBucketKeys.push(key);
        await db.insert(authRateLimit).values({
          key,
          count: route.limit,
          windowStartedAt: disabledBucketTime,
          updatedAt: disabledBucketTime,
        }).onConflictDoUpdate({
          target: authRateLimit.key,
          set: { count: route.limit, windowStartedAt: disabledBucketTime, updatedAt: disabledBucketTime },
        });
      }

      for (const route of disabledOpaqueRoutes) {
        const response = await jsonRequest(`${baseUrl}${route.path}`, {}, disabledOpaqueIp);
        assert.equal(response.status, 404, `${route.path} must remain unavailable when OPAQUE is disabled`);
        assert.deepEqual(await response.json(), { message: route.message });
        assert.equal(response.headers.get("set-cookie"), null);
        const key = createHash("sha256")
          .update(`${route.scope}:${disabledOpaqueIpIdentifier.trim().toLowerCase()}`)
          .digest("hex");
        const bucket = requiredAt(await db.select({ count: authRateLimit.count })
          .from(authRateLimit).where(eq(authRateLimit.key, key)), 0);
        assert.equal(bucket.count, route.limit, `${route.path} must return before consuming its rate-limit bucket`);
      }
    } finally {
      for (const key of disabledBucketKeys) {
        await db.delete(authRateLimit).where(eq(authRateLimit.key, key));
      }
    }

    // /api/auth/logout intentionally declares no rate-limit bucket; its
    // authentication/session and immutable-audit outcomes are asserted above.

  } finally {
    if (child) await stopServer(child);
    await smtpSink.close();
    await deleteUserFixtures(testDb, userIds);
    await rm(keyDirectory, { recursive: true, force: true });
    await rm(path.join(process.cwd(), distDir), { recursive: true, force: true });
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
