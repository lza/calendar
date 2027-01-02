import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../lib/db/client";
import { authAuditEvent, authDevice, authSession, user } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import "./helpers/install-audit-failure-trigger";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const explicitlyEnabled = process.env["ACCOUNT_HTTP_TEST_ENABLED"] === "true";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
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

async function waitForServer(child: ChildProcess, url: string, output: () => string) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("Isolated Next.js server exited before becoming ready.\n" + output());
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (response.status > 0) return;
    } catch {
      // The isolated dev server is still compiling or binding its local port.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for the isolated Next.js HTTP server.\n" + output());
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

type SessionFixture = { id: string; token: string };

test("account profile, avatar and device routes expose their HTTP and persisted outcomes", {
  skip: !explicitlyEnabled || !databaseUrl,
  timeout: 240_000,
}, async () => {
  if (!databaseUrl) return;

  const userIds: string[] = [];
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const distDir = ".next-account-http-" + randomUUID();
  const ownerIp = "198.51.100." + (1 + Math.floor(Math.random() * 253));
  const rateLimitIp = "203.0.113." + (1 + Math.floor(Math.random() * 253));
  let child: ChildProcess | undefined;
  let serverOutput = "";
  const appendServerOutput = (chunk: Buffer | string) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-24_000);
  };

  const createAccount = async (prefix: string) => {
    const created = await createUserWithCredential(testDb, {
      id: randomUUID(),
      email: prefix + "-" + randomUUID() + "@example.invalid",
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      nickname: "HTTP验收用户",
      role: "USER",
      updatedAt: new Date(),
    }, {
      authScheme: "LEGACY_SCRYPT",
      credentialVersion: 0,
      updatedAt: new Date(),
    });
    userIds.push(created.id);
    return created.id;
  };

  const createDevice = async (userId: string) => {
    const id = randomUUID();
    await db.insert(authDevice).values({
      id,
      userId,
      publicKeySpki: Buffer.from([0x30, 0x00]),
      label: "HTTP acceptance device",
    });
    return id;
  };

  const createSession = async (userId: string, deviceId: string | null): Promise<SessionFixture> => {
    const token = randomBytes(32).toString("hex");
    const id = randomUUID();
    const expiryResult = await db.execute(sql.raw(
      "SELECT clock_timestamp() + INTERVAL '10 minutes' AS expiresat",
    ));
    const rawExpiry = (expiryResult.rows[0] as { expiresat?: Date | string } | undefined)?.expiresat;
    if (!rawExpiry) throw new Error("Unable to calculate HTTP test session expiry");
    const expiresAt = rawExpiry instanceof Date ? rawExpiry : new Date(rawExpiry);
    await db.insert(authSession).values({
      id,
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      credentialVersion: 0,
      deviceId,
      deviceOwnerId: deviceId ? userId : null,
    });
    return { id, token };
  };

  const send = async (route: string, init: RequestInit = {}, token?: string, ip = ownerIp) => {
    const headers = new Headers(init.headers);
    headers.set("Sec-Fetch-Site", "same-origin");
    headers.set("X-Real-IP", ip);
    if (token) headers.set("Cookie", "calendar_auth=" + token);
    return fetch(baseUrl + route, { ...init, headers });
  };
  const sendCrossSite = async (route: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Sec-Fetch-Site", "cross-site");
    headers.set("X-Real-IP", ownerIp);
    return fetch(baseUrl + route, { ...init, headers });
  };

  try {
    const ownerId = await createAccount("account-http-owner");
    const rateLimitUserId = await createAccount("account-http-rate");
    const foreignUserId = await createAccount("account-http-foreign");
    const profileRateLimitUserId = await createAccount("account-http-profile-rate");
    const avatarDeleteRateLimitUserId = await createAccount("account-http-avatar-delete-rate");
    const deviceListRateLimitUserId = await createAccount("account-http-device-list-rate");
    const deviceRevokeRateLimitUserId = await createAccount("account-http-device-revoke-rate");
    const raceUserId = await createAccount("account-http-device-race");

    const deviceA = await createDevice(ownerId);
    const deviceB = await createDevice(ownerId);
    const foreignDevice = await createDevice(foreignUserId);
    const raceDevice = await createDevice(raceUserId);
    const raceTargetSession = await createSession(raceUserId, raceDevice);
    const raceActorSession = await createSession(raceUserId, null);
    const currentSession = await createSession(ownerId, deviceA);
    const secondarySession = await createSession(ownerId, deviceB);
    const rateLimitSession = await createSession(rateLimitUserId, null);
    const profileRateLimitSession = await createSession(profileRateLimitUserId, null);
    const avatarDeleteRateLimitSession = await createSession(avatarDeleteRateLimitUserId, null);
    const deviceListRateLimitSession = await createSession(deviceListRateLimitUserId, null);
    const deviceRevokeRateLimitSession = await createSession(deviceRevokeRateLimitUserId, null);
    const auditFailureUserId = await createAccount("account-http-audit-failure");
    const auditFailureSession = await createSession(auditFailureUserId, null);
    const avatarAuditFailureUserId = await createAccount("account-http-avatar-audit-failure");
    const avatarAuditFailureSession = await createSession(avatarAuditFailureUserId, null);
    const avatarDeleteAuditFailureUserId = await createAccount("account-http-avatar-delete-audit-failure");
    const avatarDeleteAuditFailureSession = await createSession(avatarDeleteAuditFailureUserId, null);
    const avatarReadAuditFailureUserId = await createAccount("account-http-avatar-read-audit-failure");
    const avatarReadAuditFailureSession = await createSession(avatarReadAuditFailureUserId, null);
    const devicesListAuditFailureUserId = await createAccount("account-http-devices-list-audit-failure");
    const devicesListAuditFailureSession = await createSession(devicesListAuditFailureUserId, null);
    const deviceRevokeAuditFailureUserId = await createAccount("account-http-device-revoke-audit-failure");
    const deviceRevokeTargetDevice = await createDevice(deviceRevokeAuditFailureUserId);
    const deviceRevokeActorSession = await createSession(deviceRevokeAuditFailureUserId, null);
    const deviceRevokeTargetSession = await createSession(deviceRevokeAuditFailureUserId, deviceRevokeTargetDevice);
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await db.update(user).set({ avatarData: pngBytes, avatarMimeType: "image/png", avatarUpdatedAt: new Date() })
      .where(eq(user.id, avatarDeleteRateLimitUserId));
    const seededAvatarUpdatedAt = new Date("2026-12-29T00:00:00.000Z");
    await db.update(user).set({ avatarData: pngBytes, avatarMimeType: "image/png", avatarUpdatedAt: seededAvatarUpdatedAt })
      .where(eq(user.id, avatarDeleteAuditFailureUserId));
    await db.update(user).set({ avatarData: pngBytes, avatarMimeType: "image/png", avatarUpdatedAt: seededAvatarUpdatedAt })
      .where(eq(user.id, avatarReadAuditFailureUserId));
    const auditFailureSpecs = Buffer.from(JSON.stringify([
      {
        table: "AuthAuditEvent",
        userId: auditFailureUserId,
        eventType: "PROFILE_UPDATED",
        message: "injected HTTP profile audit failure",
      },
      {
        table: "AuthAuditEvent",
        userId: avatarAuditFailureUserId,
        eventType: "AVATAR_UPLOADED",
        message: "injected HTTP avatar upload audit failure",
      },
      {
        table: "AuthAuditEvent",
        userId: avatarDeleteAuditFailureUserId,
        eventType: "AVATAR_DELETED",
        message: "injected HTTP avatar deletion audit failure",
      },
      { table: "AuthAuditEvent", userId: avatarReadAuditFailureUserId, eventType: "AVATAR_ACCESSED", message: "injected HTTP avatar access audit failure" },
      { table: "AuthAuditEvent", userId: devicesListAuditFailureUserId, eventType: "DEVICES_LISTED", message: "injected HTTP device list audit failure" },
      { table: "AuthAuditEvent", userId: deviceRevokeAuditFailureUserId, eventType: "DEVICE_REVOKED", message: "injected HTTP device revoke audit failure" },
    ]), "utf8").toString("base64");
    const auditFailurePgOptions = "-c carve_time.audit_failure_b64=" + auditFailureSpecs;

    child = spawn(process.execPath, [
      path.join(process.cwd(), "node_modules/next/dist/bin/next"),
      "dev",
      "--hostname", "127.0.0.1",
      "--port", String(port),
    ], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        DATABASE_ENVIRONMENT: "test",
        PGOPTIONS: [process.env["PGOPTIONS"]?.trim(), auditFailurePgOptions].filter(Boolean).join(" "),
        AUTH_TRUSTED_CLIENT_IP_HEADER: "x-real-ip",
        NEXT_DIST_DIR: distDir,
        NEXT_TELEMETRY_DISABLED: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", appendServerOutput);
    child.stderr?.on("data", appendServerOutput);
    await waitForServer(child, baseUrl + "/api/account/devices", () => serverOutput);

    // Authentication gates are checked before request parsing or route-specific work.
    assert.equal((await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "未登录" }),
    })).status, 401);
    assert.equal((await send("/api/account/avatar")).status, 401);
    assert.equal((await send("/api/account/avatar", { method: "POST" })).status, 401);
    assert.equal((await send("/api/account/avatar", { method: "DELETE" })).status, 401);
    assert.equal((await send("/api/account/devices")).status, 401);
    assert.equal((await send("/api/account/devices/" + deviceA, { method: "DELETE" })).status, 401);
    const expiredSession = await createSession(ownerId, null);
    const revokedSession = await createSession(ownerId, null);
    await db.update(authSession).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(authSession.id, expiredSession.id));
    await db.update(authSession).set({ revokedAt: new Date() }).where(eq(authSession.id, revokedSession.id));
    for (const invalidToken of [expiredSession.token, revokedSession.token]) {
      assert.equal((await send("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" }, invalidToken)).status, 401);
      assert.equal((await send("/api/account/avatar", {}, invalidToken)).status, 401);
      assert.equal((await send("/api/account/avatar", { method: "POST", body: new FormData() }, invalidToken)).status, 401);
      assert.equal((await send("/api/account/avatar", { method: "DELETE" }, invalidToken)).status, 401);
      assert.equal((await send("/api/account/devices", {}, invalidToken)).status, 401);
      assert.equal((await send("/api/account/devices/" + deviceA, { method: "DELETE" }, invalidToken)).status, 401);
    }
    const crossSiteAvatar = new FormData();
    crossSiteAvatar.append("avatar", new Blob([pngBytes], { type: "image/png" }), "blocked.png");
    const crossSiteResponses = await Promise.all([
      sendCrossSite("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nickname: "跨站修改" }) }),
      sendCrossSite("/api/account/avatar", { method: "POST", body: crossSiteAvatar }),
      sendCrossSite("/api/account/avatar", { method: "DELETE" }),
      sendCrossSite("/api/account/devices/" + deviceB, { method: "DELETE" }),
    ]);
    for (const response of crossSiteResponses) {
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
      assert.equal(response.headers.get("set-cookie"), null);
    }
    const [crossSiteOwner] = await db.select({ nickname: user.nickname, avatarData: user.avatarData }).from(user).where(eq(user.id, ownerId));
    assert.equal(crossSiteOwner?.nickname, "HTTP验收用户");
    assert.equal(crossSiteOwner?.avatarData, null);
    const [crossSiteDevice] = await db.select({ status: authDevice.status }).from(authDevice).where(eq(authDevice.id, deviceB));
    assert.equal(crossSiteDevice?.status, "ACTIVE");
    const [crossSiteSession] = await db.select({ revokedAt: authSession.revokedAt }).from(authSession).where(eq(authSession.id, secondarySession.id));
    assert.equal(crossSiteSession?.revokedAt, null);

    // Profile JSON parsing, bounded body, strict Zod shape and successful persistence.
    const malformedProfile = await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{",
    }, currentSession.token);
    assert.equal(malformedProfile.status, 400);

    const oversizedProfile = await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "x".repeat(20 * 1024) }),
    }, currentSession.token);
    assert.equal(oversizedProfile.status, 413);

    const invalidProfile = await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "合法昵称", role: "ADMIN" }),
    }, currentSession.token);
    assert.equal(invalidProfile.status, 422);

    const profileUpdate = await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "HTTP验收昵称" }),
    }, currentSession.token);
    assert.equal(profileUpdate.status, 200, serverOutput);
    const profileBody = await profileUpdate.json() as { user: { id: string; email: string; nickname: string; role: string } };
    assert.equal(profileBody.user.id, ownerId);
    assert.equal(profileBody.user.nickname, "HTTP验收昵称");
    assert.equal(profileBody.user.role, "USER");
    const [storedProfile] = await db.select({ nickname: user.nickname }).from(user).where(eq(user.id, ownerId));
    assert.equal(storedProfile?.nickname, "HTTP验收昵称");
    for (let i = 0; i < 20; i += 1) {
      const response = await send("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{" },
        profileRateLimitSession.token, "198.18.0." + (i + 1));
      assert.equal(response.status, 400);
    }
    const profileRateLimited = await send("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{" },
      profileRateLimitSession.token, "198.18.1.1");
    assert.equal(profileRateLimited.status, 429);
    assert.ok(Number(profileRateLimited.headers.get("Retry-After")) > 0);
    assert.equal(profileRateLimited.headers.get("Cache-Control"), "no-store");

    // A separate HTTP-process PostgreSQL startup GUC injects an audit append
    // failure after the profile UPDATE. The handler must fail closed and the
    // service transaction must roll back the nickname mutation.
    const [profileBeforeInjectedFailure] = await db.select({ nickname: user.nickname })
      .from(user).where(eq(user.id, auditFailureUserId));
    assert.ok(profileBeforeInjectedFailure);
    const injectedProfileFailure = await send("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: "不得持久化" }),
    }, auditFailureSession.token);
    assert.equal(injectedProfileFailure.status, 500, serverOutput);
    assert.deepEqual(await injectedProfileFailure.json(), { message: "个人信息保存失败，请稍后重试" });
    const [profileAfterInjectedFailure] = await db.select({ nickname: user.nickname })
      .from(user).where(eq(user.id, auditFailureUserId));
    assert.equal(profileAfterInjectedFailure?.nickname, profileBeforeInjectedFailure.nickname);
    const failedProfileAuditRows = await db.select({ id: authAuditEvent.id })
      .from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, auditFailureUserId),
        eq(authAuditEvent.eventType, "PROFILE_UPDATED"),
      ));
    assert.equal(failedProfileAuditRows.length, 0);

    // The upload handler must not persist avatar bytes when its success audit
    // cannot be appended. The database transaction must roll back both fields.
    const failedAvatarForm = new FormData();
    failedAvatarForm.append("avatar", new Blob([pngBytes], { type: "image/png" }), "failed-avatar.png");
    const failedAvatarUpload = await send("/api/account/avatar", {
      method: "POST",
      body: failedAvatarForm,
    }, avatarAuditFailureSession.token);
    assert.equal(failedAvatarUpload.status, 500, serverOutput);
    assert.deepEqual(await failedAvatarUpload.json(), { message: "头像上传失败，请稍后重试" });
    const [avatarAfterInjectedFailure] = await db.select({
      avatarData: user.avatarData,
      avatarMimeType: user.avatarMimeType,
      avatarUpdatedAt: user.avatarUpdatedAt,
    }).from(user).where(eq(user.id, avatarAuditFailureUserId));
    assert.equal(avatarAfterInjectedFailure?.avatarData, null);
    assert.equal(avatarAfterInjectedFailure?.avatarMimeType, null);
    assert.equal(avatarAfterInjectedFailure?.avatarUpdatedAt, null);
    const failedAvatarAuditRows = await db.select({ id: authAuditEvent.id })
      .from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, avatarAuditFailureUserId),
        eq(authAuditEvent.eventType, "AVATAR_UPLOADED"),
      ));
    assert.equal(failedAvatarAuditRows.length, 0);

    // The delete handler must preserve the existing avatar when its success
    // audit cannot be appended. The avatar update and audit share one transaction.
    const [avatarBeforeInjectedDeleteFailure] = await db.select({
      avatarData: user.avatarData,
      avatarMimeType: user.avatarMimeType,
      avatarUpdatedAt: user.avatarUpdatedAt,
    }).from(user).where(eq(user.id, avatarDeleteAuditFailureUserId));
    assert.deepEqual(Buffer.from(avatarBeforeInjectedDeleteFailure?.avatarData ?? []), pngBytes);
    assert.equal(avatarBeforeInjectedDeleteFailure?.avatarMimeType, "image/png");
    assert.equal(avatarBeforeInjectedDeleteFailure?.avatarUpdatedAt?.getTime(), seededAvatarUpdatedAt.getTime());
    const failedAvatarDelete = await send("/api/account/avatar", {
      method: "DELETE",
    }, avatarDeleteAuditFailureSession.token);
    assert.equal(failedAvatarDelete.status, 500, serverOutput);
    assert.deepEqual(await failedAvatarDelete.json(), { message: "头像删除失败，请稍后重试" });
    const [avatarAfterInjectedDeleteFailure] = await db.select({
      avatarData: user.avatarData,
      avatarMimeType: user.avatarMimeType,
      avatarUpdatedAt: user.avatarUpdatedAt,
    }).from(user).where(eq(user.id, avatarDeleteAuditFailureUserId));
    assert.deepEqual(Buffer.from(avatarAfterInjectedDeleteFailure?.avatarData ?? []), pngBytes);
    assert.equal(avatarAfterInjectedDeleteFailure?.avatarMimeType, "image/png");
    assert.equal(avatarAfterInjectedDeleteFailure?.avatarUpdatedAt?.getTime(), seededAvatarUpdatedAt.getTime());
    const failedAvatarDeleteAuditRows = await db.select({ id: authAuditEvent.id })
      .from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, avatarDeleteAuditFailureUserId),
        eq(authAuditEvent.eventType, "AVATAR_DELETED"),
      ));
    assert.equal(failedAvatarDeleteAuditRows.length, 0);

    const failedAvatarRead = await send("/api/account/avatar", {}, avatarReadAuditFailureSession.token);
    assert.equal(failedAvatarRead.status, 500, serverOutput);
    const failedAvatarReadBytes = Buffer.from(await failedAvatarRead.arrayBuffer());
    assert.equal(failedAvatarReadBytes.includes(pngBytes), false);
    assert.equal(failedAvatarReadBytes.toString("base64").includes(pngBytes.toString("base64")), false);
    const failedAvatarReadEvents = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, avatarReadAuditFailureUserId), eq(authAuditEvent.eventType, "AVATAR_ACCESSED"),
    ));
    assert.equal(failedAvatarReadEvents.length, 0);

    // Avatar GET is audited even when no avatar exists.
    const missingAvatar = await send("/api/account/avatar", {}, currentSession.token);
    assert.equal(missingAvatar.status, 404);
    assert.equal(missingAvatar.headers.get("Cache-Control"), "private, no-store");

    const invalidContentType = await send("/api/account/avatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }, currentSession.token);
    assert.equal(invalidContentType.status, 400);

    const emptyForm = new FormData();
    const missingFile = await send("/api/account/avatar", { method: "POST", body: emptyForm }, currentSession.token);
    assert.equal(missingFile.status, 400);

    const extraFieldForm = new FormData();
    extraFieldForm.append("avatar", "not-a-file");
    extraFieldForm.append("extra", "unexpected");
    const extraFields = await send("/api/account/avatar", { method: "POST", body: extraFieldForm }, currentSession.token);
    assert.equal(extraFields.status, 400);

    const textAvatarForm = new FormData();
    textAvatarForm.append("avatar", "not-a-file");
    const invalidAvatarValue = await send("/api/account/avatar", { method: "POST", body: textAvatarForm }, currentSession.token);
    assert.equal(invalidAvatarValue.status, 400);

    const emptyFileForm = new FormData();
    emptyFileForm.append("avatar", new Blob([], { type: "image/png" }), "empty.png");
    const emptyFile = await send("/api/account/avatar", { method: "POST", body: emptyFileForm }, currentSession.token);
    assert.equal(emptyFile.status, 413);

    const invalidMimeForm = new FormData();
    invalidMimeForm.append("avatar", new Blob([Buffer.from([1, 2, 3, 4])], { type: "image/png" }), "invalid.png");
    const invalidMime = await send("/api/account/avatar", { method: "POST", body: invalidMimeForm }, currentSession.token);
    assert.equal(invalidMime.status, 415);

    const oversizedBytes = Buffer.alloc(2 * 1024 * 1024 + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(oversizedBytes);
    const oversizedForm = new FormData();
    oversizedForm.append("avatar", new Blob([oversizedBytes], { type: "image/png" }), "oversized.png");
    const oversizedAvatar = await send("/api/account/avatar", { method: "POST", body: oversizedForm }, currentSession.token);
    assert.equal(oversizedAvatar.status, 413);
    const oversizedRequestForm = new FormData();
    oversizedRequestForm.append("avatar", new Blob([pngBytes], { type: "image/png" }), "small.png");
    oversizedRequestForm.append("extra", "x".repeat(2 * 1024 * 1024 + 64 * 1024));
    assert.equal((await send("/api/account/avatar", { method: "POST", body: oversizedRequestForm }, currentSession.token)).status, 413);

    const uploadForm = new FormData();
    uploadForm.append("avatar", new Blob([pngBytes], { type: "image/png" }), "avatar.png");
    const avatarUpload = await send("/api/account/avatar", { method: "POST", body: uploadForm }, currentSession.token);
    assert.equal(avatarUpload.status, 200, serverOutput);
    assert.equal(avatarUpload.headers.get("set-cookie"), null);
    assert.deepEqual(await avatarUpload.json(), { success: true });

    const [storedAvatar] = await db.select({
      avatarData: user.avatarData,
      avatarMimeType: user.avatarMimeType,
    }).from(user).where(eq(user.id, ownerId));
    assert.deepEqual(Buffer.from(storedAvatar?.avatarData ?? []), pngBytes);
    assert.equal(storedAvatar?.avatarMimeType, "image/png");

    const avatarRead = await send("/api/account/avatar", {}, currentSession.token);
    assert.equal(avatarRead.status, 200);
    assert.equal(avatarRead.headers.get("Content-Type"), "image/png");
    assert.equal(avatarRead.headers.get("Cache-Control"), "private, no-store");
    assert.equal(avatarRead.headers.get("X-Content-Type-Options"), "nosniff");
    assert.deepEqual(Buffer.from(await avatarRead.arrayBuffer()), pngBytes);

    const avatarDelete = await send("/api/account/avatar", { method: "DELETE" }, currentSession.token);
    assert.equal(avatarDelete.status, 200);
    assert.equal(avatarDelete.headers.get("set-cookie"), null);
    assert.deepEqual(await avatarDelete.json(), { success: true });
    const [deletedAvatar] = await db.select({
      avatarData: user.avatarData,
      avatarMimeType: user.avatarMimeType,
      avatarUpdatedAt: user.avatarUpdatedAt,
    }).from(user).where(eq(user.id, ownerId));
    assert.equal(deletedAvatar?.avatarData, null);
    assert.equal(deletedAvatar?.avatarMimeType, null);
    assert.equal(deletedAvatar?.avatarUpdatedAt, null);

    const missingAfterDelete = await send("/api/account/avatar", {}, currentSession.token);
    assert.equal(missingAfterDelete.status, 404);

    // A separate user/IP isolates the per-user avatar write bucket. Invalid
    // forms still consume a bucket because rate limiting precedes parsing.
    for (let i = 0; i < 10; i += 1) {
      const form = new FormData();
      const response = await send("/api/account/avatar", { method: "POST", body: form }, rateLimitSession.token, rateLimitIp);
      assert.equal(response.status, 400, "avatar form should be parsed after rate limiting");
    }
    const rateLimitedForm = new FormData();
    const rateLimited = await send("/api/account/avatar", { method: "POST", body: rateLimitedForm }, rateLimitSession.token, rateLimitIp);
    assert.equal(rateLimited.status, 429);
    assert.ok(Number(rateLimited.headers.get("Retry-After")) > 0);
    assert.equal(rateLimited.headers.get("Cache-Control"), "no-store");
    for (let i = 0; i < 10; i += 1) {
      const form = new FormData();
      assert.equal((await send("/api/account/avatar", { method: "POST", body: form }, avatarDeleteRateLimitSession.token,
        "198.19.0." + (i + 1))).status, 400);
    }
    const blockedAvatarDelete = await send("/api/account/avatar", { method: "DELETE" }, avatarDeleteRateLimitSession.token, "198.19.1.1");
    assert.equal(blockedAvatarDelete.status, 429);
    assert.ok(Number(blockedAvatarDelete.headers.get("Retry-After")) > 0);
    assert.equal(blockedAvatarDelete.headers.get("Cache-Control"), "no-store");
    const [avatarAfterBlockedDelete] = await db.select({ avatarData: user.avatarData }).from(user).where(eq(user.id, avatarDeleteRateLimitUserId));
    assert.deepEqual(Buffer.from(avatarAfterBlockedDelete?.avatarData ?? []), pngBytes);

    const failedDeviceList = await send("/api/account/devices", {}, devicesListAuditFailureSession.token);
    assert.equal(failedDeviceList.status, 500, serverOutput);
    const failedDeviceListBody = await failedDeviceList.text();
    assert.equal(failedDeviceListBody.includes(devicesListAuditFailureUserId), false);
    assert.equal(failedDeviceListBody.includes("HTTP acceptance device"), false);
    const failedDeviceListEvents = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, devicesListAuditFailureUserId), eq(authAuditEvent.eventType, "DEVICES_LISTED"),
    ));
    assert.equal(failedDeviceListEvents.length, 0);

    // Device list returns an owner-scoped DTO and atomically appends its audit event.
    const deviceList = await send("/api/account/devices", {}, currentSession.token);
    assert.equal(deviceList.status, 200, serverOutput);
    assert.equal(deviceList.headers.get("Cache-Control"), "no-store");
    assert.equal(deviceList.headers.get("Pragma"), "no-cache");
    const deviceListBody = await deviceList.json() as { devices: Array<{ id: string; isCurrentSession: boolean }> };
    assert.equal(deviceListBody.devices.length, 2);
    assert.equal(deviceListBody.devices.find((item) => item.id === deviceA)?.isCurrentSession, true);
    assert.equal(deviceListBody.devices.find((item) => item.id === deviceB)?.isCurrentSession, false);
    for (let i = 0; i < 120; i += 1) {
      const ip = "198.20." + Math.floor(i / 256) + "." + (i % 256 + 1);
      assert.equal((await send("/api/account/devices", {}, deviceListRateLimitSession.token, ip)).status, 200);
    }
    const deviceListRateLimited = await send("/api/account/devices", {}, deviceListRateLimitSession.token, "198.20.1.121");
    assert.equal(deviceListRateLimited.status, 429);
    assert.ok(Number(deviceListRateLimited.headers.get("Retry-After")) > 0);
    assert.equal(deviceListRateLimited.headers.get("Cache-Control"), "no-store");

    for (let i = 0; i < 10; i += 1) {
      assert.equal((await send("/api/account/devices/not-a-uuid", { method: "DELETE" }, deviceRevokeRateLimitSession.token,
        "198.21.0." + (i + 1))).status, 400);
    }
    const deviceRevokeRateLimited = await send("/api/account/devices/not-a-uuid", { method: "DELETE" },
      deviceRevokeRateLimitSession.token, "198.21.1.1");
    assert.equal(deviceRevokeRateLimited.status, 429);
    assert.ok(Number(deviceRevokeRateLimited.headers.get("Retry-After")) > 0);
    assert.equal(deviceRevokeRateLimited.headers.get("Cache-Control"), "no-store");

    const concurrentRevokeResponses = await Promise.all([
      send("/api/account/devices/" + raceDevice, { method: "DELETE" }, raceActorSession.token),
      send("/api/account/devices/" + raceDevice, { method: "DELETE" }, raceActorSession.token),
    ]);
    assert.deepEqual(concurrentRevokeResponses.map((response) => response.status).sort(), [200, 404]);
    const [raceDeviceAfter] = await db.select({ status: authDevice.status, revokedAt: authDevice.revokedAt }).from(authDevice).where(eq(authDevice.id, raceDevice));
    const [raceSessionAfter] = await db.select({ revokedAt: authSession.revokedAt }).from(authSession).where(eq(authSession.id, raceTargetSession.id));
    assert.equal(raceDeviceAfter?.status, "REVOKED");
    assert.ok(raceDeviceAfter?.revokedAt);
    assert.ok(raceSessionAfter?.revokedAt);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, raceUserId), eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
    ))).length, 1);

    // Device deletion validates IDs and does not reveal another user's device.
    assert.equal((await send("/api/account/devices/not-a-uuid", { method: "DELETE" }, currentSession.token)).status, 400);
    assert.equal((await send("/api/account/devices/" + randomUUID(), { method: "DELETE" }, currentSession.token)).status, 404);
    assert.equal((await send("/api/account/devices/" + foreignDevice, { method: "DELETE" }, currentSession.token)).status, 404);

    const failedDeviceRevoke = await send("/api/account/devices/" + deviceRevokeTargetDevice, { method: "DELETE" }, deviceRevokeActorSession.token);
    assert.equal(failedDeviceRevoke.status, 503, serverOutput);
    assert.deepEqual(await failedDeviceRevoke.json(), { message: "设备撤销暂时不可用，请稍后重试。" });
    assert.equal(failedDeviceRevoke.headers.get("set-cookie"), null);
    assert.equal(failedDeviceRevoke.headers.get("Cache-Control"), "no-store");
    const [deviceAfterFailedRevoke] = await db.select({ status: authDevice.status, revokedAt: authDevice.revokedAt })
      .from(authDevice).where(eq(authDevice.id, deviceRevokeTargetDevice));
    assert.equal(deviceAfterFailedRevoke?.status, "ACTIVE");
    assert.equal(deviceAfterFailedRevoke?.revokedAt, null);
    const [targetSessionAfterFailedRevoke] = await db.select({ revokedAt: authSession.revokedAt })
      .from(authSession).where(eq(authSession.id, deviceRevokeTargetSession.id));
    assert.equal(targetSessionAfterFailedRevoke?.revokedAt, null);
    const [actorSessionAfterFailedRevoke] = await db.select({ revokedAt: authSession.revokedAt })
      .from(authSession).where(eq(authSession.id, deviceRevokeActorSession.id));
    assert.equal(actorSessionAfterFailedRevoke?.revokedAt, null);
    const failedDeviceRevokeEvents = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, deviceRevokeAuditFailureUserId), eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
    ));
    assert.equal(failedDeviceRevokeEvents.length, 0);

    const revokeSecondary = await send("/api/account/devices/" + deviceB, { method: "DELETE" }, currentSession.token);
    assert.equal(revokeSecondary.status, 200, serverOutput);
    const secondaryBody = await revokeSecondary.json() as { revoked: boolean; sessionsRevoked: number; currentSessionRevoked: boolean };
    assert.equal(secondaryBody.revoked, true);
    assert.equal(secondaryBody.sessionsRevoked, 1);
    assert.equal(secondaryBody.currentSessionRevoked, false);
    const [secondaryDeviceRow] = await db.select({
      status: authDevice.status,
      revokedAt: authDevice.revokedAt,
    }).from(authDevice).where(eq(authDevice.id, deviceB));
    assert.equal(secondaryDeviceRow?.status, "REVOKED");
    assert.ok(secondaryDeviceRow?.revokedAt);
    const [secondarySessionRow] = await db.select({ revokedAt: authSession.revokedAt })
      .from(authSession).where(eq(authSession.id, secondarySession.id));
    assert.ok(secondarySessionRow?.revokedAt);
    const [currentSessionStillActive] = await db.select({ revokedAt: authSession.revokedAt })
      .from(authSession).where(eq(authSession.id, currentSession.id));
    assert.equal(currentSessionStillActive?.revokedAt, null);

    const revokeCurrent = await send("/api/account/devices/" + deviceA, { method: "DELETE" }, currentSession.token);
    assert.equal(revokeCurrent.status, 200, serverOutput);
    const currentBody = await revokeCurrent.json() as { revoked: boolean; currentSessionRevoked: boolean };
    assert.equal(currentBody.revoked, true);
    assert.equal(currentBody.currentSessionRevoked, true);
    assert.ok((revokeCurrent.headers.get("set-cookie") ?? "").includes("calendar_auth="));
    assert.equal(revokeCurrent.headers.get("Cache-Control"), "no-store");
    assert.equal(revokeCurrent.headers.get("Pragma"), "no-cache");
    const [currentSessionRow] = await db.select({ revokedAt: authSession.revokedAt })
      .from(authSession).where(eq(authSession.id, currentSession.id));
    assert.ok(currentSessionRow?.revokedAt);

    const events = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, ownerId));
    const profileEvent = events.find((event) => event.eventType === "PROFILE_UPDATED");
    assert.ok(profileEvent);
    assert.equal((profileEvent.metadata as Record<string, unknown>)["operationKey"], "calendar.account.profile.patch");
    const avatarUploadEvent = events.find((event) => event.eventType === "AVATAR_UPLOADED");
    assert.ok(avatarUploadEvent);
    assert.equal((avatarUploadEvent.metadata as Record<string, unknown>)["operationKey"], "calendar.account.avatar.post");
    const avatarAccessEvents = events.filter((event) => event.eventType === "AVATAR_ACCESSED");
    assert.equal(avatarAccessEvents.length, 3);
    assert.equal(avatarAccessEvents.some((event) => (event.metadata as Record<string, unknown>)["found"] === true), true);
    assert.equal(avatarAccessEvents.some((event) => (event.metadata as Record<string, unknown>)["found"] === false), true);
    assert.equal(avatarAccessEvents.every((event) => event.result === "SUCCESS" && event.sessionId === currentSession.id && event.deviceId === deviceA), true);
    const avatarDeleteEvent = events.find((event) => event.eventType === "AVATAR_DELETED");
    assert.ok(avatarDeleteEvent);
    assert.equal(avatarDeleteEvent.result, "SUCCESS");
    assert.equal(avatarDeleteEvent.sessionId, currentSession.id);
    assert.equal(avatarDeleteEvent.deviceId, deviceA);
    const listedEvent = events.find((event) => event.eventType === "DEVICES_LISTED");
    assert.ok(listedEvent);
    assert.equal((listedEvent.metadata as Record<string, unknown>)["deviceCount"], 2);
    const revokedEvents = events.filter((event) => event.eventType === "DEVICE_REVOKED");
    assert.equal(revokedEvents.length, 2);
    assert.equal(revokedEvents.every((event) => (event.metadata as Record<string, unknown>)["operationKey"] === "calendar.account.devices.deviceid.delete"), true);
  } finally {
    if (child) await stopServer(child);
    await deleteUserFixtures(testDb, userIds);
    await rm(path.join(process.cwd(), distDir), { recursive: true, force: true });
  }
});
