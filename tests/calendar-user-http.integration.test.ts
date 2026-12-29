import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db } from "../lib/db/client";
import { authAuditEvent, authSession, calendarSettings, customFestival } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import "./helpers/install-audit-failure-trigger";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const enabled = process.env["CALENDAR_USER_HTTP_TEST_ENABLED"] === "true";
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function reservePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to reserve HTTP test port");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForServer(child: ChildProcess, url: string, output: () => string) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error("Next.js server exited.\n" + output());
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (response.status > 0) return;
    } catch { /* Wait for Next.js compilation and bind. */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for Next.js server.\n" + output());
}

async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const kill = setTimeout(() => child.kill("SIGKILL"), 8_000);
    child.once("close", () => { clearTimeout(kill); resolve(); });
    child.kill("SIGTERM");
  });
}

test("Calendar user Route Handlers expose HTTP, ownership, persistence and audit outcomes", {
  skip: !enabled || !databaseUrl,
  timeout: 300_000,
}, async () => {
  if (!databaseUrl) return;
  const userIds: string[] = [];
  const port = await reservePort();
  const base = "http://127.0.0.1:" + port;
  const dist = ".next-calendar-user-http-" + randomUUID();
  const ip = "198.51.100." + (1 + Math.floor(Math.random() * 253));
  let child: ChildProcess | undefined;
  let output = "";
  const append = (chunk: Buffer | string) => { output = (output + chunk.toString()).slice(-24_000); };

  const account = async (role: "USER" | "ADMIN" = "USER") => {
    const created = await createUserWithCredential({
      id: randomUUID(),
      email: "calendar-http-" + randomUUID() + "@example.invalid",
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      nickname: "Calendar HTTP",
      role,
      updatedAt: new Date(),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0, updatedAt: new Date() });
    userIds.push(created.id);
    return created.id;
  };
  const session = async (userId: string) => {
    const token = randomBytes(32).toString("hex");
    const id = randomUUID();
    const result = await db.execute(sql.raw("SELECT clock_timestamp() + INTERVAL '10 minutes' AS expiresat"));
    const raw = (result.rows[0] as { expiresat?: Date | string } | undefined)?.expiresat;
    if (!raw) throw new Error("Unable to calculate session expiry");
    await db.insert(authSession).values({
      id, tokenHash: hashToken(token), userId,
      expiresAt: raw instanceof Date ? raw : new Date(raw),
      credentialVersion: 0, deviceId: null, deviceOwnerId: null,
    });
    return token;
  };
  const send = (route: string, init: RequestInit = {}, token?: string) => {
    const headers = new Headers(init.headers);
    headers.set("Sec-Fetch-Site", "same-origin");
    headers.set("X-Real-IP", ip);
    if (token) headers.set("Cookie", "calendar_auth=" + token);
    return fetch(base + route, { ...init, headers });
  };
  const json = (method: string, body: unknown): RequestInit => ({
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  try {
    const adminId = await account("ADMIN");
    const ownerId = await account();
    const foreignId = await account();
    const failureUserId = await account();
    const adminToken = await session(adminId);
    const ownerToken = await session(ownerId);
    const failureToken = await session(failureUserId);
    const failureFestivalId = randomUUID();
    const failureFestivalName = "Audit rollback festival " + randomUUID();
    await db.insert(customFestival).values({
      id: failureFestivalId, userId: failureUserId, name: failureFestivalName,
      startDate: new Date("2027-08-01T00:00:00.000Z"),
      endDate: new Date("2027-08-02T00:00:00.000Z"),
      scope: "PERSONAL", createdAt: new Date(), updatedAt: new Date(),
    });
    const auditFailureSpec = Buffer.from(JSON.stringify([
      { table: "AuthAuditEvent", userId: failureUserId, eventType: "CUSTOM_FESTIVALS_LISTED", message: "injected HTTP custom festival list audit failure" },
      { table: "AuthAuditEvent", userId: failureUserId, eventType: "CUSTOM_FESTIVAL_CREATED", message: "injected HTTP custom festival create audit failure" },
      { table: "AuthAuditEvent", userId: failureUserId, eventType: "CUSTOM_FESTIVAL_UPDATED", message: "injected HTTP custom festival update audit failure" },
      { table: "AuthAuditEvent", userId: failureUserId, eventType: "CUSTOM_FESTIVAL_DELETED", message: "injected HTTP custom festival delete audit failure" },
      { table: "AuthAuditEvent", userId: failureUserId, eventType: "CALENDAR_SETTINGS_SAVED", message: "injected HTTP calendar settings save audit failure" },
    ]), "utf8").toString("base64");

    child = spawn(process.execPath, [
      path.join(process.cwd(), "node_modules/next/dist/bin/next"),
      "dev", "--hostname", "127.0.0.1", "--port", String(port),
    ], {
      cwd: process.cwd(),
      env: {
        ...process.env, DATABASE_URL: databaseUrl, DATABASE_ENVIRONMENT: "test",
        AUTH_TRUSTED_CLIENT_IP_HEADER: "x-real-ip", NEXT_DIST_DIR: dist, NEXT_TELEMETRY_DISABLED: "1",
        PGOPTIONS: [process.env["PGOPTIONS"]?.trim(), "-c carve_time.audit_failure_b64=" + auditFailureSpec].filter(Boolean).join(" "),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    await waitForServer(child, base + "/api/settings", () => output);

    // Anonymous requests are rejected by all five actual methods.
    assert.equal((await send("/api/festivals?year=2027")).status, 401);
    assert.equal((await send("/api/festivals", json("POST", { name: "x", startDate: "2027-01-01", endDate: "2027-01-01" }))).status, 401);
    assert.equal((await send("/api/festivals/" + randomUUID(), json("PATCH", { name: "x" }))).status, 401);
    assert.equal((await send("/api/festivals/" + randomUUID(), { method: "DELETE" })).status, 401);
    const settingsInput = {
      year: 2027, paperSize: "A3", orientation: "portrait", weekStart: "sunday",
      lunarFormat: "full", showLunar: false, showSolarTerms: true, showFestivals: true,
      showChinaHolidays: true, showCustomFestivals: false, themeColor: "#123abc",
    };
    assert.equal((await send("/api/settings", json("PATCH", settingsInput))).status, 401);

    // Dedicated principal: five exact audit failures must fail closed and roll back.
    const failedList = await send("/api/festivals?year=2027", {}, failureToken);
    assert.equal(failedList.status, 500, output);
    assert.deepEqual(await failedList.json(), { message: "自定义节日读取失败" });
    const failedCreateName = "Must rollback " + randomUUID();
    const failedCreate = await send("/api/festivals", json("POST", {
      name: failedCreateName, startDate: "2027-09-01", endDate: "2027-09-02",
    }), failureToken);
    assert.equal(failedCreate.status, 500, output);
    assert.deepEqual(await failedCreate.json(), { message: "自定义节日创建失败" });
    const [createdAfterFailure] = await db.select({ id: customFestival.id }).from(customFestival)
      .where(eq(customFestival.name, failedCreateName));
    assert.equal(createdAfterFailure, undefined);
    const failedPatch = await send("/api/festivals/" + failureFestivalId, json("PATCH", { name: "Must not update" }), failureToken);
    assert.equal(failedPatch.status, 500, output);
    assert.deepEqual(await failedPatch.json(), { message: "自定义节日更新失败" });
    const [festivalAfterFailedPatch] = await db.select({
      name: customFestival.name, startDate: customFestival.startDate, endDate: customFestival.endDate,
    }).from(customFestival).where(eq(customFestival.id, failureFestivalId));
    assert.equal(festivalAfterFailedPatch?.name, failureFestivalName);
    assert.equal(festivalAfterFailedPatch?.startDate.toISOString(), "2027-08-01T00:00:00.000Z");
    assert.equal(festivalAfterFailedPatch?.endDate.toISOString(), "2027-08-02T00:00:00.000Z");
    const failedDelete = await send("/api/festivals/" + failureFestivalId, { method: "DELETE" }, failureToken);
    assert.equal(failedDelete.status, 500, output);
    assert.deepEqual(await failedDelete.json(), { message: "自定义节日删除失败" });
    const [festivalAfterFailedDelete] = await db.select({ id: customFestival.id, name: customFestival.name })
      .from(customFestival).where(eq(customFestival.id, failureFestivalId));
    assert.deepEqual(festivalAfterFailedDelete, { id: failureFestivalId, name: failureFestivalName });
    const failedSettings = await send("/api/settings", json("PATCH", {
      year: 2028, paperSize: "A3", orientation: "portrait", weekStart: "sunday",
      lunarFormat: "full", showLunar: false, showSolarTerms: false, showFestivals: false,
      showChinaHolidays: false, showCustomFestivals: false, themeColor: "#654321",
    }), failureToken);
    assert.equal(failedSettings.status, 500, output);
    assert.deepEqual(await failedSettings.json(), { message: "设置保存失败，请检查数据库连接后重试" });
    const [settingsAfterFailure] = await db.select({ userId: calendarSettings.userId })
      .from(calendarSettings).where(eq(calendarSettings.userId, failureUserId));
    assert.equal(settingsAfterFailure, undefined);
    const failureEvents = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, failureUserId));
    assert.equal(failureEvents.some((item) => [
      "CUSTOM_FESTIVALS_LISTED", "CUSTOM_FESTIVAL_CREATED", "CUSTOM_FESTIVAL_UPDATED",
      "CUSTOM_FESTIVAL_DELETED", "CALENDAR_SETTINGS_SAVED",
    ].includes(item.eventType)), false);

    // GET query validation and persisted-role visibility.
    assert.equal((await send("/api/festivals?year=1800", {}, ownerToken)).status, 422);
    const publicResponse = await send("/api/festivals", json("POST", {
      name: "Public festival", startDate: "2027-05-01", endDate: "2027-05-02",
    }), adminToken);
    assert.equal(publicResponse.status, 201, output);
    const publicItem = await publicResponse.json() as { id: string; scope: string; canManage: boolean };
    assert.equal(publicItem.scope, "PUBLIC");
    assert.equal(publicItem.canManage, true);

    const personalResponse = await send("/api/festivals", json("POST", {
      name: "Personal festival", startDate: "2027-06-01", endDate: "2027-06-01",
    }), ownerToken);
    assert.equal(personalResponse.status, 201, output);
    const personalItem = await personalResponse.json() as { id: string; scope: string; canManage: boolean };
    assert.equal(personalItem.scope, "PERSONAL");
    assert.equal(personalItem.canManage, true);

    const foreign = await db.insert(customFestival).values({
      id: randomUUID(), userId: foreignId, name: "Foreign personal festival",
      startDate: new Date("2027-07-01T00:00:00.000Z"),
      endDate: new Date("2027-07-01T00:00:00.000Z"),
      scope: "PERSONAL", createdAt: new Date(), updatedAt: new Date(),
    }).returning({ id: customFestival.id });
    const foreignIdValue = foreign[0]?.id;
    assert.ok(foreignIdValue);

    const userList = await send("/api/festivals?year=2027", {}, ownerToken);
    assert.equal(userList.status, 200, output);
    const userItems = await userList.json() as Array<{ id: string; canManage: boolean }>;
    assert.equal(userItems.some((item) => item.id === publicItem.id), true);
    assert.equal(userItems.some((item) => item.id === personalItem.id), true);
    assert.equal(userItems.some((item) => item.id === foreignIdValue), false);
    assert.equal(userItems.find((item) => item.id === publicItem.id)?.canManage, false);
    const adminList = await send("/api/festivals?year=2027&page=1&pageSize=10", {}, adminToken);
    assert.equal(adminList.status, 200);
    const adminItems = await adminList.json() as { items: Array<{ id: string }>; page: number; pageSize: number };
    assert.equal(adminItems.items.some((item) => item.id === publicItem.id), true);
    assert.equal(adminItems.page, 1);
    assert.equal(adminItems.pageSize, 10);

    // POST malformed, bounded and schema-invalid branches.
    assert.equal((await send("/api/festivals", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
    }, ownerToken)).status, 400);
    assert.equal((await send("/api/festivals", json("POST", {
      name: "x".repeat(20_000), startDate: "2027-01-01", endDate: "2027-01-01",
    }), ownerToken)).status, 413);
    assert.equal((await send("/api/festivals", json("POST", {
      name: "Invalid range", startDate: "2027-02-02", endDate: "2027-02-01",
    }), ownerToken)).status, 422);

    // PATCH ID/body/date/owner boundaries and successful persistence.
    assert.equal((await send("/api/festivals/not-a-uuid", json("PATCH", { name: "x" }), ownerToken)).status, 400);
    assert.equal((await send("/api/festivals/" + personalItem.id, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{",
    }, ownerToken)).status, 400);
    assert.equal((await send("/api/festivals/" + personalItem.id, json("PATCH", { role: "ADMIN" }), ownerToken)).status, 422);
    assert.equal((await send("/api/festivals/" + personalItem.id, json("PATCH", { startDate: "2027-06-10" }), ownerToken)).status, 422);
    assert.equal((await send("/api/festivals/" + foreignIdValue, json("PATCH", { name: "Takeover" }), ownerToken)).status, 404);
    const patched = await send("/api/festivals/" + personalItem.id, json("PATCH", { name: "Updated festival" }), ownerToken);
    assert.equal(patched.status, 200, output);
    assert.equal((await patched.json() as { name: string }).name, "Updated festival");
    const [patchedRow] = await db.select({ name: customFestival.name }).from(customFestival)
      .where(eq(customFestival.id, personalItem.id));
    assert.equal(patchedRow?.name, "Updated festival");

    // DELETE rejects malformed/foreign IDs and verifies persisted deletion.
    assert.equal((await send("/api/festivals/not-a-uuid", { method: "DELETE" }, ownerToken)).status, 400);
    assert.equal((await send("/api/festivals/" + foreignIdValue, { method: "DELETE" }, ownerToken)).status, 404);
    const deleted = await send("/api/festivals/" + personalItem.id, { method: "DELETE" }, ownerToken);
    assert.equal(deleted.status, 200, output);
    assert.deepEqual(await deleted.json(), { success: true, id: personalItem.id });
    const [deletedRow] = await db.select({ id: customFestival.id }).from(customFestival)
      .where(eq(customFestival.id, personalItem.id));
    assert.equal(deletedRow, undefined);

    // Settings validation, DTO and persisted row.
    assert.equal((await send("/api/settings", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{",
    }, ownerToken)).status, 400);
    assert.equal((await send("/api/settings", json("PATCH", {
      year: 2027, padding: "x".repeat(20_000),
    }), ownerToken)).status, 413);
    assert.equal((await send("/api/settings", json("PATCH", { ...settingsInput, themeColor: "red" }), ownerToken)).status, 422);
    const saved = await send("/api/settings", json("PATCH", settingsInput), ownerToken);
    assert.equal(saved.status, 200, output);
    const savedBody = await saved.json() as typeof settingsInput & { updatedAt: string };
    assert.deepEqual(Object.fromEntries(Object.entries(savedBody).filter(([key]) => key !== "updatedAt")), settingsInput);
    assert.equal(Number.isFinite(Date.parse(savedBody.updatedAt)), true);
    const [stored] = await db.select({
      year: calendarSettings.year, paperSize: calendarSettings.paperSize,
      orientation: calendarSettings.orientation, weekStart: calendarSettings.weekStart,
      lunarFormat: calendarSettings.lunarFormat, showLunar: calendarSettings.showLunar,
      showCustomFestivals: calendarSettings.showCustomFestivals, themeColor: calendarSettings.themeColor,
    }).from(calendarSettings).where(eq(calendarSettings.userId, ownerId));
    assert.deepEqual(stored, {
      year: 2027, paperSize: "A3", orientation: "portrait", weekStart: "sunday",
      lunarFormat: "full", showLunar: false, showCustomFestivals: false, themeColor: "#123abc",
    });

    const events = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, ownerId));
    for (const [type, key] of [
      ["CUSTOM_FESTIVAL_CREATED", "calendar.festivals.post"],
      ["CUSTOM_FESTIVALS_LISTED", "calendar.festivals.get"],
      ["CUSTOM_FESTIVAL_UPDATED", "calendar.festivals.id.patch"],
      ["CUSTOM_FESTIVAL_DELETED", "calendar.festivals.id.delete"],
      ["CALENDAR_SETTINGS_SAVED", "calendar.settings.patch"],
    ] as const) {
      const event = events.find((item) => item.eventType === type);
      assert.ok(event, "missing audit event " + type);
      assert.equal((event.metadata as Record<string, unknown>)["operationKey"], key);
    }
    const adminEvents = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, adminId));
    assert.equal(adminEvents.some((item) => item.eventType === "CUSTOM_FESTIVAL_CREATED"), true);
    assert.equal(adminEvents.some((item) => item.eventType === "CUSTOM_FESTIVALS_LISTED"), true);
  } finally {
    if (child) await stopServer(child);
    await deleteUserFixtures(userIds);
    await rm(path.join(process.cwd(), dist), { recursive: true, force: true });
  }
});
