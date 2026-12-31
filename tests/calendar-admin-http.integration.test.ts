import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../lib/db/client";
import { annualHolidaySchedule, authAuditEvent, authSession, chinaFestival, statutoryRuleSet } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import "./helpers/install-audit-failure-trigger";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const enabled = process.env["CALENDAR_ADMIN_HTTP_TEST_ENABLED"] === "true";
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

test("Calendar admin Route Handlers expose HTTP, authorization, persistence and audit outcomes", {
  skip: !enabled || !databaseUrl,
  timeout: 360_000,
}, async () => {
  if (!databaseUrl) return;
  const userIds: string[] = [];
  const festivalIds: string[] = [];
  const festivalKeys: string[] = [];
  const port = await reservePort();
  const base = "http://127.0.0.1:" + port;
  const dist = ".next-calendar-admin-http-" + randomUUID();
  const ip = "198.51.100." + (1 + Math.floor(Math.random() * 253));
  let child: ChildProcess | undefined;
  let output = "";
  const append = (chunk: Buffer | string) => { output = (output + chunk.toString()).slice(-24_000); };

  const account = async (role: "USER" | "ADMIN" = "USER") => {
    const created = await createUserWithCredential(testDb, {
      id: randomUUID(),
      email: "calendar-admin-http-" + randomUUID() + "@example.invalid",
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      nickname: "Calendar Admin HTTP",
      role,
      updatedAt: new Date(),
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0, updatedAt: new Date() });
    userIds.push(created.id);
    return created.id;
  };
  const session = async (userId: string) => {
    const token = randomBytes(32).toString("hex");
    await db.insert(authSession).values({
      id: randomUUID(), tokenHash: hashToken(token), userId,
      expiresAt: new Date(Date.now() + 10 * 60_000),
      credentialVersion: 0, deviceId: null, deviceOwnerId: null,
    });
    return token;
  };
  const send = (route: string, init: RequestInit = {}, token?: string) => {
    const headers = new Headers(init.headers);
    if (!headers.has("Sec-Fetch-Site")) headers.set("Sec-Fetch-Site", "same-origin");
    headers.set("X-Real-IP", ip);
    if (token) headers.set("Cookie", "calendar_auth=" + token);
    return fetch(base + route, { ...init, headers });
  };
  const sendCrossSite = (route: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Sec-Fetch-Site", "cross-site");
    headers.set("X-Real-IP", ip);
    return fetch(base + route, { ...init, headers });
  };
  const rawJson = (method: string, body: string): RequestInit => ({
    method, headers: { "Content-Type": "application/json" }, body,
  });
  const json = (method: string, body: unknown): RequestInit => ({
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const annualYaml = (version: string, year = 1900) => `kind: cn.annual-holiday-schedule
schemaVersion: 1
country: CN
year: ${year}
version: "${version}"
title: "HTTP 验收年度安排"
notice:
  authority: "国务院办公厅"
  documentNo: "HTTP-TEST-ANNUAL"
  issuedAt: "1899-11-05"
  sourceUrl: "https://example.gov.cn/annual"
holidayPeriods:
  - name: "元旦"
    startDate: "${year}-01-01"
    endDate: "${year}-01-03"
makeupWorkdays:
  - "${year}-01-31"
`;
  const statutoryYaml = (version: string, effectiveFrom = "1900-01-01", effectiveTo = "1900-12-31") => `kind: cn.statutory-holiday-rules
schemaVersion: 1
country: CN
version: "${version}"
title: "HTTP 验收法定节日规则"
legalBasis:
  authority: "国务院"
  documentNo: "HTTP-TEST-STATUTORY"
  issuedAt: "1899-11-10"
  effectiveFrom: "${effectiveFrom}"
  effectiveTo: "${effectiveTo}"
  sourceUrl: "https://example.gov.cn/statutory"
rules:
  - id: new-year
    name: "元旦"
    scope: all-citizens
    durationMinutes: 480
    dateRule:
      type: solar-fixed
      month: 1
      day: 1
      offsetDays: 0
      durationDays: 1
`;

  const seedFestival = async (key: string, name: string, isActive: boolean) => {
    const id = randomUUID();
    await db.insert(chinaFestival).values({
      id, country: "CN", key, name,
      dateRule: { type: "solar-fixed", month: 1, day: 1 },
      dateRuleSchemaVersion: 1, description: "failure fixture", isActive,
      sortOrder: 9900, updatedAt: new Date(),
    });
    festivalIds.push(id);
    festivalKeys.push(key);
    return id;
  };
  const seedAnnual = async (userId: string, year: number, version: string, isActive: boolean) => {
    const id = randomUUID();
    await db.insert(annualHolidaySchedule).values({
      id, country: "CN", schemaVersion: 1, year, version, title: "Calendar admin failure fixture",
      notice: { authority: "test", documentNo: version, issuedAt: "1899-01-01", sourceUrl: "https://example.invalid" },
      holidayPeriods: [], makeupWorkdays: [], sourceYaml: "test fixture", isActive, importedById: userId,
    });
    return id;
  };
  const seedStatutory = async (userId: string, version: string, effectiveFrom: string, effectiveTo: string | null, isActive: boolean) => {
    const id = randomUUID();
    await db.insert(statutoryRuleSet).values({
      id, country: "CN", schemaVersion: 1, version, title: "Calendar admin failure fixture",
      legalBasis: { authority: "test", documentNo: version, issuedAt: "1899-01-01", effectiveFrom, effectiveTo, sourceUrl: "https://example.invalid" },
      effectiveFrom: new Date(effectiveFrom + "T00:00:00.000Z"),
      effectiveTo: effectiveTo ? new Date(effectiveTo + "T00:00:00.000Z") : null,
      rules: [], sourceYaml: "test fixture", isActive, importedById: userId,
    });
    return id;
  };

  try {
    const adminId = await account("ADMIN");
    const userId = await account("USER");
    const adminToken = await session(adminId);
    const userToken = await session(userId);

    // Dedicated admin principal for audit-failure requests. Its exact user ID
    // scopes every injected event without affecting successful control calls.
    const failureAdminId = await account("ADMIN");
    const failureAdminToken = await session(failureAdminId);
    const festivalUpdateId = await seedFestival("failure-update-" + randomUUID().slice(0, 8), "Festival before update", true);
    const festivalActivateId = await seedFestival("failure-activate-" + randomUUID().slice(0, 8), "Festival inactive", false);
    const festivalDeactivateId = await seedFestival("failure-deactivate-" + randomUUID().slice(0, 8), "Festival active", true);
    const festivalDeleteId = await seedFestival("failure-delete-" + randomUUID().slice(0, 8), "Festival before delete", true);

    const annualImportExistingVersion = "f-existing-" + randomUUID().slice(0, 8);
    const annualImportVersion = "f-import-" + randomUUID().slice(0, 8);
    const annualImportExistingId = await seedAnnual(failureAdminId, 1901, annualImportExistingVersion, true);
    const annualActivateExistingId = await seedAnnual(failureAdminId, 1902, "f-old-" + randomUUID().slice(0, 8), true);
    const annualActivateTargetId = await seedAnnual(failureAdminId, 1902, "f-target-" + randomUUID().slice(0, 8), false);
    const annualDeactivateTargetId = await seedAnnual(failureAdminId, 1903, "f-deactivate-" + randomUUID().slice(0, 8), true);
    const annualDeleteTargetId = await seedAnnual(failureAdminId, 1904, "f-delete-" + randomUUID().slice(0, 8), true);

    const statutoryImportExistingVersion = "f-existing-" + randomUUID().slice(0, 8);
    const statutoryImportVersion = "f-import-" + randomUUID().slice(0, 8);
    const statutoryImportExistingId = await seedStatutory(failureAdminId, statutoryImportExistingVersion, "1900-01-01", "1900-12-31", true);
    const statutoryActivateExistingId = await seedStatutory(failureAdminId, "f-old-" + randomUUID().slice(0, 8), "1901-01-01", "1901-12-31", true);
    const statutoryActivateTargetId = await seedStatutory(failureAdminId, "f-target-" + randomUUID().slice(0, 8), "1901-06-01", "1901-09-01", false);
    const statutoryDeactivateTargetId = await seedStatutory(failureAdminId, "f-deactivate-" + randomUUID().slice(0, 8), "1902-01-01", "1902-12-31", true);
    const statutoryDeleteTargetId = await seedStatutory(failureAdminId, "f-delete-" + randomUUID().slice(0, 8), "1903-01-01", "1903-12-31", true);

    const auditFailureSpec = Buffer.from(JSON.stringify([
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "ADMIN_CHINA_FESTIVALS_LISTED", message: "injected HTTP admin China festivals list audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CHINA_FESTIVAL_CREATED", message: "injected HTTP China festival create audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CHINA_FESTIVAL_UPDATED", message: "injected HTTP China festival update audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CHINA_FESTIVAL_ACTIVATED", message: "injected HTTP China festival activation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CHINA_FESTIVAL_DEACTIVATED", message: "injected HTTP China festival deactivation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CHINA_FESTIVAL_DELETED", message: "injected HTTP China festival delete audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "ANNUAL_SCHEDULE_IMPORTED", message: "injected HTTP annual schedule import audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "ANNUAL_SCHEDULE_ACTIVATED", message: "injected HTTP annual schedule activation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "ANNUAL_SCHEDULE_DEACTIVATED", message: "injected HTTP annual schedule deactivation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "ANNUAL_SCHEDULE_DELETED", message: "injected HTTP annual schedule delete audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "STATUTORY_RULE_SET_IMPORTED", message: "injected HTTP statutory rule import audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "STATUTORY_RULE_SET_ACTIVATED", message: "injected HTTP statutory rule activation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "STATUTORY_RULE_SET_DEACTIVATED", message: "injected HTTP statutory rule deactivation audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "STATUTORY_RULE_SET_DELETED", message: "injected HTTP statutory rule delete audit failure" },
      { table: "AuthAuditEvent", userId: failureAdminId, eventType: "CALENDAR_OPERATION_REJECTED", message: "injected HTTP calendar rejected-operation audit failure" },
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
    await waitForServer(child, base + "/api/admin/china-festivals", () => output);

    // All ten actual methods reject anonymous callers before mutation.
    assert.equal((await send("/api/admin/china-festivals")).status, 403);
    assert.equal((await send("/api/admin/china-festivals", json("POST", {}))).status, 401);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), json("PATCH", {}))).status, 401);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), { method: "DELETE" })).status, 401);
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", {}))).status, 401);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), json("PATCH", {}))).status, 401);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), { method: "DELETE" })).status, 401);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", {}))).status, 401);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), json("PATCH", {}))).status, 401);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), { method: "DELETE" })).status, 401);

    // Persisted USER role is rejected by every protected admin method.
    assert.equal((await send("/api/admin/china-festivals", {}, userToken)).status, 403);
    assert.equal((await send("/api/admin/china-festivals", json("POST", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), json("PATCH", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), { method: "DELETE" }, userToken)).status, 403);
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), json("PATCH", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), { method: "DELETE" }, userToken)).status, 403);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", {}), userToken)).status, 403);
    const expiredToken = randomBytes(32).toString("hex");
    const revokedToken = randomBytes(32).toString("hex");
    await db.insert(authSession).values([
      { id: randomUUID(), tokenHash: hashToken(expiredToken), userId: adminId, expiresAt: new Date(Date.now() - 60_000), credentialVersion: 0, deviceId: null, deviceOwnerId: null },
      { id: randomUUID(), tokenHash: hashToken(revokedToken), userId: adminId, expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date(), credentialVersion: 0, deviceId: null, deviceOwnerId: null },
    ]);
    for (const token of [expiredToken, revokedToken]) {
      assert.equal((await send("/api/admin/china-festivals", {}, token)).status, 403);
      assert.equal((await send("/api/admin/china-festivals", json("POST", {}), token)).status, 401);
      assert.equal((await send("/api/admin/annual-schedules/import", json("POST", {}), token)).status, 401);
    }
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), json("PATCH", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), { method: "DELETE" }, userToken)).status, 403);

    // Global proxy security contract: all nine mutating admin methods reject cross-site requests before auth/body/DB work.
    const crossFestivalId = await seedFestival("cross-site-" + randomUUID().slice(0, 8), "Cross-site fixture", true);
    const crossAnnualId = await seedAnnual(adminId, 1980, "cross-annual-" + randomUUID().slice(0, 8), true);
    const crossStatutoryId = await seedStatutory(adminId, "cross-statutory-" + randomUUID().slice(0, 8), "1981-01-01", "1981-12-31", true);
    const blockedFestivalKey = "blocked-" + randomUUID().slice(0, 8);
    const blockedAnnualVersion = "blocked-" + randomUUID().slice(0, 8);
    const blockedStatutoryVersion = "blocked-" + randomUUID().slice(0, 8);
    const crossSiteResponses = await Promise.all([
      sendCrossSite("/api/admin/china-festivals", json("POST", { key: blockedFestivalKey, name: "Blocked", dateRule: { type: "solar-fixed", month: 1, day: 1 }, sortOrder: 1 })),
      sendCrossSite("/api/admin/china-festivals/" + crossFestivalId, json("PATCH", { name: "Blocked" })),
      sendCrossSite("/api/admin/china-festivals/" + crossFestivalId, { method: "DELETE" }),
      sendCrossSite("/api/admin/annual-schedules/import", json("POST", { yamlText: annualYaml(blockedAnnualVersion, 1982) })),
      sendCrossSite("/api/admin/annual-schedules/" + crossAnnualId, json("PATCH", { isActive: false })),
      sendCrossSite("/api/admin/annual-schedules/" + crossAnnualId, { method: "DELETE" }),
      sendCrossSite("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml(blockedStatutoryVersion, "1983-01-01", "1983-12-31") })),
      sendCrossSite("/api/admin/holiday-rules/" + crossStatutoryId, json("PATCH", { isActive: false })),
      sendCrossSite("/api/admin/holiday-rules/" + crossStatutoryId, { method: "DELETE" }),
    ]);
    for (const response of crossSiteResponses) {
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal((await db.select({ id: chinaFestival.id }).from(chinaFestival).where(eq(chinaFestival.key, blockedFestivalKey))).length, 0);
    assert.equal((await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.version, blockedAnnualVersion))).length, 0);
    assert.equal((await db.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(eq(statutoryRuleSet.version, blockedStatutoryVersion))).length, 0);
    const [crossAnnual] = await db.select({ isActive: annualHolidaySchedule.isActive }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, crossAnnualId));
    const [crossStatutory] = await db.select({ isActive: statutoryRuleSet.isActive }).from(statutoryRuleSet).where(eq(statutoryRuleSet.id, crossStatutoryId));
    assert.equal(crossAnnual?.isActive, true);
    assert.equal(crossStatutory?.isActive, true);

    // Malformed JSON and byte ceilings are exercised through the real HTTP handlers.
    const tooLargeDefault = JSON.stringify({ payload: "x".repeat(16 * 1024) });
    const tooLargeImport = JSON.stringify({ yamlText: "x".repeat(1024 * 1024) });
    const parserCases: Array<[string, RequestInit, number]> = [
      ["/api/admin/china-festivals", rawJson("POST", "{"), 400],
      ["/api/admin/china-festivals", rawJson("POST", tooLargeDefault), 413],
      ["/api/admin/china-festivals/" + crossFestivalId, rawJson("PATCH", "{"), 400],
      ["/api/admin/china-festivals/" + crossFestivalId, rawJson("PATCH", tooLargeDefault), 413],
      ["/api/admin/annual-schedules/import", rawJson("POST", "{"), 400],
      ["/api/admin/annual-schedules/import", rawJson("POST", tooLargeImport), 413],
      ["/api/admin/annual-schedules/" + crossAnnualId, rawJson("PATCH", "{"), 400],
      ["/api/admin/annual-schedules/" + crossAnnualId, rawJson("PATCH", tooLargeDefault), 413],
      ["/api/admin/holiday-rules/import", rawJson("POST", "{"), 400],
      ["/api/admin/holiday-rules/import", rawJson("POST", tooLargeImport), 413],
      ["/api/admin/annual-schedules/import", rawJson("POST", JSON.stringify({ yamlText: "x".repeat(250_001) })), 422],
      ["/api/admin/holiday-rules/import", rawJson("POST", JSON.stringify({ yamlText: "x".repeat(250_001) })), 422],
      ["/api/admin/holiday-rules/" + crossStatutoryId, rawJson("PATCH", "{"), 400],
      ["/api/admin/holiday-rules/" + crossStatutoryId, rawJson("PATCH", tooLargeDefault), 413],
    ];
    for (const [route, init, expected] of parserCases) {
      const response = await send(route, init, adminToken);
      assert.equal(response.status, expected, route);
      assert.match(response.headers.get("content-type") ?? "", /^application\/json/i);
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal((await send("/api/admin/china-festivals", rawJson("POST", "{"))).status, 401);
    assert.equal((await send("/api/admin/china-festivals", rawJson("POST", "{"), userToken)).status, 403);
    assert.equal((await send("/api/admin/annual-schedules/import", rawJson("POST", "{"), userToken)).status, 403);
    assert.equal((await send("/api/admin/holiday-rules/import", rawJson("POST", "{"), userToken)).status, 403);

    // Targeted audit-append failures run under a separate ADMIN principal.
    // Each actual HTTP request must preserve the pre-call business state.
    const assertNoFailureAdminAudit = async () => {
      assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent)
        .where(eq(authAuditEvent.userId, failureAdminId))).length, 0);
    };

    const failedFestivalList = await send("/api/admin/china-festivals?page=1&pageSize=10", {}, failureAdminToken);
    assert.equal(failedFestivalList.status, 500, output);
    assert.equal(failedFestivalList.headers.get("set-cookie"), null);
    const failedFestivalListBody = await failedFestivalList.text();
    assert.equal(failedFestivalListBody.includes("Festival before update"), false);
    await assertNoFailureAdminAudit();

    const failedFestivalKey = "failure-create-" + randomUUID().slice(0, 8);
    festivalKeys.push(failedFestivalKey);
    const failedFestivalCreate = await send("/api/admin/china-festivals", json("POST", {
      key: failedFestivalKey, name: "Festival create must roll back",
      dateRule: { type: "solar-fixed", month: 2, day: 2 }, sortOrder: 9901,
    }), failureAdminToken);
    assert.equal(failedFestivalCreate.status, 409);
    assert.deepEqual(await failedFestivalCreate.json(), { message: "节日标识已存在或保存失败" });
    assert.equal((await db.select({ id: chinaFestival.id }).from(chinaFestival)
      .where(eq(chinaFestival.key, failedFestivalKey))).length, 0);
    await assertNoFailureAdminAudit();

    const failedFestivalUpdate = await send("/api/admin/china-festivals/" + festivalUpdateId,
      json("PATCH", { name: "Festival update must roll back" }), failureAdminToken);
    assert.equal(failedFestivalUpdate.status, 404);
    assert.deepEqual(await failedFestivalUpdate.json(), { message: "节日不存在或标识冲突" });
    const [preservedFestivalUpdate] = await db.select({ name: chinaFestival.name })
      .from(chinaFestival).where(eq(chinaFestival.id, festivalUpdateId));
    assert.equal(preservedFestivalUpdate?.name, "Festival before update");
    await assertNoFailureAdminAudit();

    const failedFestivalActivate = await send("/api/admin/china-festivals/" + festivalActivateId,
      json("PATCH", { isActive: true }), failureAdminToken);
    assert.equal(failedFestivalActivate.status, 500);
    assert.deepEqual(await failedFestivalActivate.json(), { message: "更新失败" });
    const [preservedFestivalActivation] = await db.select({ isActive: chinaFestival.isActive })
      .from(chinaFestival).where(eq(chinaFestival.id, festivalActivateId));
    assert.equal(preservedFestivalActivation?.isActive, false);
    await assertNoFailureAdminAudit();

    const failedFestivalDeactivate = await send("/api/admin/china-festivals/" + festivalDeactivateId,
      json("PATCH", { isActive: false }), failureAdminToken);
    assert.equal(failedFestivalDeactivate.status, 500);
    assert.deepEqual(await failedFestivalDeactivate.json(), { message: "更新失败" });
    const [preservedFestivalDeactivation] = await db.select({ isActive: chinaFestival.isActive })
      .from(chinaFestival).where(eq(chinaFestival.id, festivalDeactivateId));
    assert.equal(preservedFestivalDeactivation?.isActive, true);
    await assertNoFailureAdminAudit();

    const failedFestivalDelete = await send("/api/admin/china-festivals/" + festivalDeleteId,
      { method: "DELETE" }, failureAdminToken);
    assert.equal(failedFestivalDelete.status, 500);
    assert.deepEqual(await failedFestivalDelete.json(), { message: "删除失败" });
    assert.equal((await db.select({ id: chinaFestival.id }).from(chinaFestival)
      .where(eq(chinaFestival.id, festivalDeleteId))).length, 1);
    await assertNoFailureAdminAudit();

    const failedAnnualImport = await send("/api/admin/annual-schedules/import",
      json("POST", { yamlText: annualYaml(annualImportVersion, 1901) }), failureAdminToken);
    assert.equal(failedAnnualImport.status, 409);
    assert.deepEqual(await failedAnnualImport.json(), { message: "导入失败，版本可能已存在，请检查版本号" });
    const [preservedAnnualImport] = await db.select({ isActive: annualHolidaySchedule.isActive })
      .from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualImportExistingId));
    assert.equal(preservedAnnualImport?.isActive, true);
    assert.equal((await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule)
      .where(eq(annualHolidaySchedule.version, annualImportVersion))).length, 0);
    await assertNoFailureAdminAudit();

    const failedAnnualActivate = await send("/api/admin/annual-schedules/" + annualActivateTargetId,
      json("PATCH", { isActive: true }), failureAdminToken);
    assert.equal(failedAnnualActivate.status, 500);
    assert.deepEqual(await failedAnnualActivate.json(), { message: "更新年度调休安排版本状态失败" });
    const [preservedAnnualOldActive] = await db.select({ isActive: annualHolidaySchedule.isActive })
      .from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualActivateExistingId));
    const [preservedAnnualTarget] = await db.select({ isActive: annualHolidaySchedule.isActive })
      .from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualActivateTargetId));
    assert.equal(preservedAnnualOldActive?.isActive, true);
    assert.equal(preservedAnnualTarget?.isActive, false);
    await assertNoFailureAdminAudit();

    const failedAnnualDeactivate = await send("/api/admin/annual-schedules/" + annualDeactivateTargetId,
      json("PATCH", { isActive: false }), failureAdminToken);
    assert.equal(failedAnnualDeactivate.status, 500);
    assert.deepEqual(await failedAnnualDeactivate.json(), { message: "更新年度调休安排版本状态失败" });
    const [preservedAnnualDeactivation] = await db.select({ isActive: annualHolidaySchedule.isActive })
      .from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualDeactivateTargetId));
    assert.equal(preservedAnnualDeactivation?.isActive, true);
    await assertNoFailureAdminAudit();

    const failedAnnualDelete = await send("/api/admin/annual-schedules/" + annualDeleteTargetId,
      { method: "DELETE" }, failureAdminToken);
    assert.equal(failedAnnualDelete.status, 500);
    assert.deepEqual(await failedAnnualDelete.json(), { message: "删除年度调休安排失败" });
    assert.equal((await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule)
      .where(eq(annualHolidaySchedule.id, annualDeleteTargetId))).length, 1);
    await assertNoFailureAdminAudit();

    const failedStatutoryImport = await send("/api/admin/holiday-rules/import",
      json("POST", { yamlText: statutoryYaml(statutoryImportVersion) }), failureAdminToken);
    assert.equal(failedStatutoryImport.status, 409);
    assert.deepEqual(await failedStatutoryImport.json(), { message: "导入失败，版本可能已存在，请检查版本号" });
    const [preservedStatutoryImport] = await db.select({ isActive: statutoryRuleSet.isActive })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryImportExistingId));
    assert.equal(preservedStatutoryImport?.isActive, true);
    assert.equal((await db.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet)
      .where(eq(statutoryRuleSet.version, statutoryImportVersion))).length, 0);
    await assertNoFailureAdminAudit();

    const failedStatutoryActivate = await send("/api/admin/holiday-rules/" + statutoryActivateTargetId,
      json("PATCH", { isActive: true }), failureAdminToken);
    assert.equal(failedStatutoryActivate.status, 500);
    assert.deepEqual(await failedStatutoryActivate.json(), { message: "更新法定节日规则版本状态失败" });
    const [preservedStatutoryOldActive] = await db.select({ isActive: statutoryRuleSet.isActive })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryActivateExistingId));
    const [preservedStatutoryTarget] = await db.select({ isActive: statutoryRuleSet.isActive })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryActivateTargetId));
    assert.equal(preservedStatutoryOldActive?.isActive, true);
    assert.equal(preservedStatutoryTarget?.isActive, false);
    await assertNoFailureAdminAudit();

    const failedStatutoryDeactivate = await send("/api/admin/holiday-rules/" + statutoryDeactivateTargetId,
      json("PATCH", { isActive: false }), failureAdminToken);
    assert.equal(failedStatutoryDeactivate.status, 500);
    assert.deepEqual(await failedStatutoryDeactivate.json(), { message: "更新法定节日规则版本状态失败" });
    const [preservedStatutoryDeactivation] = await db.select({ isActive: statutoryRuleSet.isActive })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryDeactivateTargetId));
    assert.equal(preservedStatutoryDeactivation?.isActive, true);
    await assertNoFailureAdminAudit();

    const failedStatutoryDelete = await send("/api/admin/holiday-rules/" + statutoryDeleteTargetId,
      { method: "DELETE" }, failureAdminToken);
    assert.equal(failedStatutoryDelete.status, 500);
    assert.deepEqual(await failedStatutoryDelete.json(), { message: "删除法定节日规则失败" });
    assert.equal((await db.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet)
      .where(eq(statutoryRuleSet.id, statutoryDeleteTargetId))).length, 1);
    await assertNoFailureAdminAudit();

    // Rejected-target audit writes are separate from the failed business
    // transaction; an audit failure must still surface as a server error.
    const failedRejectedAnnualPatch = await send("/api/admin/annual-schedules/" + randomUUID(),
      json("PATCH", { isActive: false }), failureAdminToken);
    assert.equal(failedRejectedAnnualPatch.status, 500);
    assert.deepEqual(await failedRejectedAnnualPatch.json(), { message: "更新年度调休安排版本状态失败" });
    const failedRejectedStatutoryDelete = await send("/api/admin/holiday-rules/" + randomUUID(),
      { method: "DELETE" }, failureAdminToken);
    assert.equal(failedRejectedStatutoryDelete.status, 500);
    assert.deepEqual(await failedRejectedStatutoryDelete.json(), { message: "删除法定节日规则失败" });
    await assertNoFailureAdminAudit();

    // ChinaFestival GET query contract, duplicate rejection, DTO and audit.
    assert.equal((await send("/api/admin/china-festivals?page=1&page=2", {}, adminToken)).status, 400);
    assert.equal((await send("/api/admin/china-festivals?page=0", {}, adminToken)).status, 422);
    const listed = await send("/api/admin/china-festivals?page=1&pageSize=10", {}, adminToken);
    assert.equal(listed.status, 200, output);
    const listedBody = await listed.json() as { items: unknown[]; page: number; pageSize: number };
    assert.equal(Array.isArray(listedBody.items), true);
    assert.equal(listedBody.page, 1);
    assert.equal(listedBody.pageSize, 10);

    const festivalInput = {
      key: "http-admin-" + randomUUID().slice(0, 8),
      name: "HTTP 验收节日",
      dateRule: { type: "solar-fixed", month: 1, day: 1 },
      description: "admin HTTP route test",
      sortOrder: 9999,
    };
    assert.equal((await send("/api/admin/china-festivals", json("POST", { ...festivalInput, extra: true }), adminToken)).status, 422);
    festivalKeys.push(festivalInput.key);
    const createdFestival = await send("/api/admin/china-festivals", json("POST", festivalInput), adminToken);
    assert.equal(createdFestival.status, 201, output);
    const festival = await createdFestival.json() as { id: string; country: string; key: string; name: string; dateRule: { type: string }; createdAt: string };
    festivalIds.push(festival.id);
    assert.equal(festival.country, "CN");
    assert.equal(festival.key, festivalInput.key);
    assert.equal(festival.name, festivalInput.name);
    assert.equal(festival.dateRule.type, "solar-fixed");
    assert.equal(Number.isFinite(Date.parse(festival.createdAt)), true);
    assert.equal((await send("/api/admin/china-festivals", json("POST", festivalInput), adminToken)).status, 409);

    assert.equal((await send("/api/admin/china-festivals/not-a-uuid", json("PATCH", { name: "invalid" }), adminToken)).status, 422);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), json("PATCH", { name: "missing" }), adminToken)).status, 404);
    assert.equal((await send("/api/admin/china-festivals/not-a-uuid", { method: "DELETE" }, adminToken)).status, 422);
    assert.equal((await send("/api/admin/china-festivals/" + randomUUID(), { method: "DELETE" }, adminToken)).status, 404);
    assert.equal((await send("/api/admin/china-festivals/" + festival.id, json("PATCH", {}), adminToken)).status, 422);
    const patchedFestival = await send("/api/admin/china-festivals/" + festival.id, json("PATCH", { name: "HTTP 节日已更新" }), adminToken);
    assert.equal(patchedFestival.status, 200, output);
    assert.equal((await patchedFestival.json() as { name: string }).name, "HTTP 节日已更新");
    const activePatch = await send("/api/admin/china-festivals/" + festival.id, json("PATCH", { isActive: false }), adminToken);
    assert.equal(activePatch.status, 200, output);
    const [festivalRow] = await db.select({ name: chinaFestival.name, isActive: chinaFestival.isActive })
      .from(chinaFestival).where(eq(chinaFestival.id, festival.id));
    assert.deepEqual(festivalRow, { name: "HTTP 节日已更新", isActive: false });
    const activatedFestival = await send("/api/admin/china-festivals/" + festival.id,
      json("PATCH", { isActive: true }), adminToken);
    assert.equal(activatedFestival.status, 200, output);
    const [activatedFestivalRow] = await db.select({ isActive: chinaFestival.isActive })
      .from(chinaFestival).where(eq(chinaFestival.id, festival.id));
    assert.equal(activatedFestivalRow?.isActive, true);

    const deletedFestival = await send("/api/admin/china-festivals/" + festival.id, { method: "DELETE" }, adminToken);
    assert.equal(deletedFestival.status, 200, output);
    assert.deepEqual(await deletedFestival.json(), { success: true });
    const [missingFestival] = await db.select({ id: chinaFestival.id }).from(chinaFestival).where(eq(chinaFestival.id, festival.id));
    assert.equal(missingFestival, undefined);

    // Both YAML import methods are invoked over HTTP and read back from PostgreSQL.
    const annualVersion = "http-" + randomUUID().slice(0, 12);
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", { yamlText: "kind: [" }), adminToken)).status, 422);
    const invalidAnnual = annualYaml("invalid-" + randomUUID().slice(0, 8), 1908).replace('startDate: "1908-01-01"', 'startDate: "1908-01-04"');
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", { yamlText: invalidAnnual }), adminToken)).status, 422);
    const annualImport = await send("/api/admin/annual-schedules/import", json("POST", { yamlText: annualYaml(annualVersion) }), adminToken);
    assert.equal(annualImport.status, 201, output);
    const annualBody = await annualImport.json() as { id: string; version: string; year: number; holidayCount: number; makeupCount: number };
    assert.equal(annualBody.version, annualVersion);
    assert.equal(annualBody.year, 1900);
    assert.equal(annualBody.holidayCount, 1);
    assert.equal(annualBody.makeupCount, 1);
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", { yamlText: annualYaml(annualVersion) }), adminToken)).status, 409);
    const annualImportPreviousId = await seedAnnual(adminId, 1905, "import-old-" + randomUUID().slice(0, 8), true);
    const annualTimelineVersion = "import-new-" + randomUUID().slice(0, 8);
    const annualImportTransition = await send("/api/admin/annual-schedules/import", json("POST", { yamlText: annualYaml(annualTimelineVersion, 1905) }), adminToken);
    assert.equal(annualImportTransition.status, 201);
    const annualImportTransitionBody = await annualImportTransition.json() as { id: string };
    const [annualImportPrevious] = await db.select({ isActive: annualHolidaySchedule.isActive }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualImportPreviousId));
    const [annualImportCurrent] = await db.select({ isActive: annualHolidaySchedule.isActive }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualImportTransitionBody.id));
    assert.equal(annualImportPrevious?.isActive, false);
    assert.equal(annualImportCurrent?.isActive, true);
    const priorAnnualId = await seedAnnual(adminId, 1900, "prior-" + randomUUID().slice(0, 8), true);
    const annualActivation = await send("/api/admin/annual-schedules/" + annualBody.id,
      json("PATCH", { isActive: true }), adminToken);
    assert.equal(annualActivation.status, 200, output);
    assert.deepEqual(await annualActivation.json(), { id: annualBody.id, isActive: true });
    const [priorAnnual] = await db.select({ isActive: annualHolidaySchedule.isActive }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, priorAnnualId));
    assert.equal(priorAnnual?.isActive, false);
    assert.equal((await send("/api/admin/annual-schedules/" + annualBody.id, json("PATCH", { isActive: "false" }), adminToken)).status, 422);
    const annualPatch = await send("/api/admin/annual-schedules/" + annualBody.id, json("PATCH", { isActive: false }), adminToken);
    assert.equal(annualPatch.status, 200, output);
    assert.deepEqual(await annualPatch.json(), { id: annualBody.id, isActive: false });
    const [annualRow] = await db.select({ isActive: annualHolidaySchedule.isActive, sourceYaml: annualHolidaySchedule.sourceYaml })
      .from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualBody.id));
    assert.equal(annualRow?.isActive, false);
    assert.equal(annualRow?.sourceYaml, annualYaml(annualVersion));
    const annualDelete = await send("/api/admin/annual-schedules/" + annualBody.id, { method: "DELETE" }, adminToken);
    assert.equal(annualDelete.status, 200, output);
    assert.deepEqual(await annualDelete.json(), { success: true, id: annualBody.id });
    const [missingAnnual] = await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annualBody.id));
    assert.equal(missingAnnual, undefined);
    assert.equal((await send("/api/admin/annual-schedules/not-a-uuid", { method: "DELETE" }, adminToken)).status, 422);
    assert.equal((await send("/api/admin/annual-schedules/not-a-uuid", json("PATCH", { isActive: true }), adminToken)).status, 422);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), json("PATCH", { isActive: true }), adminToken)).status, 404);
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), { method: "DELETE" }, adminToken)).status, 404);
    const concurrentAnnualA = await seedAnnual(adminId, 1906, "concurrent-a-" + randomUUID().slice(0, 8), false);
    const concurrentAnnualB = await seedAnnual(adminId, 1906, "concurrent-b-" + randomUUID().slice(0, 8), false);
    const annualConcurrent = await Promise.all([
      send("/api/admin/annual-schedules/" + concurrentAnnualA, json("PATCH", { isActive: true }), adminToken),
      send("/api/admin/annual-schedules/" + concurrentAnnualB, json("PATCH", { isActive: true }), adminToken),
    ]);
    assert.deepEqual(annualConcurrent.map((response) => response.status), [200, 200]);
    const annualConcurrentRows = await db.select({ isActive: annualHolidaySchedule.isActive }).from(annualHolidaySchedule).where(eq(annualHolidaySchedule.year, 1906));
    assert.equal(annualConcurrentRows.filter((row) => row.isActive).length, 1);

    const statutoryVersion = "http-" + randomUUID().slice(0, 12);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", { yamlText: "kind: [" }), adminToken)).status, 422);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml("invalid-" + randomUUID().slice(0, 8), "1900-12-31", "1900-01-01") }), adminToken)).status, 422);
    const statutoryImport = await send("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml(statutoryVersion) }), adminToken);
    assert.equal(statutoryImport.status, 201, output);
    const statutoryBody = await statutoryImport.json() as { id: string; version: string; effectiveFrom: string; count: number };
    assert.equal(statutoryBody.version, statutoryVersion);
    assert.equal(statutoryBody.effectiveFrom, "1900-01-01");
    assert.equal(statutoryBody.count, 1);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml(statutoryVersion) }), adminToken)).status, 409);
    const statutoryPrior = await seedStatutory(adminId, "range-prior-" + randomUUID().slice(0, 8), "1949-01-01", null, true);
    const statutorySameStart = await seedStatutory(adminId, "range-same-" + randomUUID().slice(0, 8), "1950-01-01", "1950-06-30", true);
    const statutoryInside = await seedStatutory(adminId, "range-inside-" + randomUUID().slice(0, 8), "1950-06-01", "1950-09-30", true);
    const statutoryFuture = await seedStatutory(adminId, "range-future-" + randomUUID().slice(0, 8), "1951-01-01", "1951-12-31", true);
    const rangeVersion = "range-" + randomUUID().slice(0, 8);
    const rangeImport = await send("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml(rangeVersion, "1950-01-01", "1950-12-31") }), adminToken);
    assert.equal(rangeImport.status, 201);
    const rangeBody = await rangeImport.json() as { id: string };
    const rangeRows = await db.select({ id: statutoryRuleSet.id, isActive: statutoryRuleSet.isActive, effectiveTo: statutoryRuleSet.effectiveTo })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.country, "CN"));
    const rangeById = new Map(rangeRows.map((row) => [row.id, row]));
    assert.equal(rangeById.get(statutoryPrior)?.effectiveTo?.toISOString().slice(0, 10), "1949-12-31");
    assert.equal(rangeById.get(statutoryPrior)?.isActive, true);
    assert.equal(rangeById.get(statutorySameStart)?.isActive, false);
    assert.equal(rangeById.get(statutoryInside)?.isActive, false);
    assert.equal(rangeById.get(statutoryFuture)?.isActive, true);
    assert.equal(rangeById.get(rangeBody.id)?.isActive, true);
    const priorStatutoryId = await seedStatutory(adminId, "prior-" + randomUUID().slice(0, 8), "1900-01-01", "1900-12-31", true);
    const statutoryActivation = await send("/api/admin/holiday-rules/" + statutoryBody.id,
      json("PATCH", { isActive: true }), adminToken);
    assert.equal(statutoryActivation.status, 200, output);
    assert.deepEqual(await statutoryActivation.json(), { id: statutoryBody.id, isActive: true });
    const [priorStatutory] = await db.select({ isActive: statutoryRuleSet.isActive }).from(statutoryRuleSet).where(eq(statutoryRuleSet.id, priorStatutoryId));
    assert.equal(priorStatutory?.isActive, false);
    assert.equal((await send("/api/admin/holiday-rules/" + statutoryBody.id, json("PATCH", { isActive: "false" }), adminToken)).status, 422);
    const statutoryPatch = await send("/api/admin/holiday-rules/" + statutoryBody.id, json("PATCH", { isActive: false }), adminToken);
    assert.equal(statutoryPatch.status, 200, output);
    assert.deepEqual(await statutoryPatch.json(), { id: statutoryBody.id, isActive: false });
    const [statutoryRow] = await db.select({ isActive: statutoryRuleSet.isActive, version: statutoryRuleSet.version })
      .from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryBody.id));
    assert.deepEqual(statutoryRow, { isActive: false, version: statutoryVersion });
    const statutoryDelete = await send("/api/admin/holiday-rules/" + statutoryBody.id, { method: "DELETE" }, adminToken);
    assert.equal(statutoryDelete.status, 200, output);
    assert.deepEqual(await statutoryDelete.json(), { success: true, id: statutoryBody.id });
    const [missingStatutory] = await db.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutoryBody.id));
    assert.equal(missingStatutory, undefined);
    assert.equal((await send("/api/admin/holiday-rules/not-a-uuid", { method: "DELETE" }, adminToken)).status, 422);
    assert.equal((await send("/api/admin/holiday-rules/not-a-uuid", json("PATCH", { isActive: true }), adminToken)).status, 422);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), json("PATCH", { isActive: true }), adminToken)).status, 404);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), { method: "DELETE" }, adminToken)).status, 404);
    const concurrentStatutoryA = await seedStatutory(adminId, "concurrent-a-" + randomUUID().slice(0, 8), "1970-01-01", "1970-12-31", false);
    const concurrentStatutoryB = await seedStatutory(adminId, "concurrent-b-" + randomUUID().slice(0, 8), "1970-06-01", "1970-09-30", false);
    const statutoryConcurrent = await Promise.all([
      send("/api/admin/holiday-rules/" + concurrentStatutoryA, json("PATCH", { isActive: true }), adminToken),
      send("/api/admin/holiday-rules/" + concurrentStatutoryB, json("PATCH", { isActive: true }), adminToken),
    ]);
    assert.deepEqual(statutoryConcurrent.map((response) => response.status), [200, 200]);
    const statutoryRows = await db.select({ id: statutoryRuleSet.id, isActive: statutoryRuleSet.isActive }).from(statutoryRuleSet).where(eq(statutoryRuleSet.country, "CN"));
    const concurrentIds = new Set<string>([concurrentStatutoryA, concurrentStatutoryB]);
    assert.equal(statutoryRows.filter((row) => concurrentIds.has(row.id) && row.isActive).length, 1);

    // Every successful handler has a persisted operationKey and business event.
    const events = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, adminId));
    const expected = [
      ["ADMIN_CHINA_FESTIVALS_LISTED", "calendar.admin.chinafestivals.get"],
      ["CHINA_FESTIVAL_CREATED", "calendar.admin.chinafestivals.post"],
      ["CHINA_FESTIVAL_UPDATED", "calendar.admin.chinafestivals.id.patch"],
      ["CHINA_FESTIVAL_ACTIVATED", "calendar.admin.chinafestivals.id.patch"],
      ["CHINA_FESTIVAL_DEACTIVATED", "calendar.admin.chinafestivals.id.patch"],
      ["CHINA_FESTIVAL_DELETED", "calendar.admin.chinafestivals.id.delete"],
      ["ANNUAL_SCHEDULE_IMPORTED", "calendar.admin.annualschedules.import.post"],
      ["ANNUAL_SCHEDULE_ACTIVATED", "calendar.admin.annualschedules.id.patch"],
      ["ANNUAL_SCHEDULE_DEACTIVATED", "calendar.admin.annualschedules.id.patch"],
      ["ANNUAL_SCHEDULE_DELETED", "calendar.admin.annualschedules.id.delete"],
      ["STATUTORY_RULE_SET_IMPORTED", "calendar.admin.holidayrules.import.post"],
      ["STATUTORY_RULE_SET_ACTIVATED", "calendar.admin.holidayrules.id.patch"],
      ["STATUTORY_RULE_SET_DEACTIVATED", "calendar.admin.holidayrules.id.patch"],
      ["STATUTORY_RULE_SET_DELETED", "calendar.admin.holidayrules.id.delete"],
    ] as const;
    const [adminSession] = await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, hashToken(adminToken)));
    assert.ok(adminSession);
    for (const [eventType, operationKey] of expected) {
      const event = events.find((item) => item.eventType === eventType);
      assert.ok(event, "missing audit event " + eventType);
      assert.equal(event.result, "SUCCESS");
      assert.equal(event.sessionId, adminSession.id);
      assert.equal(event.deviceId, null);
      assert.equal((event.metadata as Record<string, unknown>)["operationKey"], operationKey);
    }
    const rejectedEvents = events.filter((item) => item.eventType === "CALENDAR_OPERATION_REJECTED");
    const rejectedMetadata = rejectedEvents.map((item) => item.metadata as Record<string, unknown>);
    for (const [operationKey, resourceType] of [
      ["calendar.admin.annualschedules.id.patch", "ANNUAL_SCHEDULE"],
      ["calendar.admin.annualschedules.id.delete", "ANNUAL_SCHEDULE"],
      ["calendar.admin.holidayrules.id.patch", "STATUTORY_RULE_SET"],
      ["calendar.admin.holidayrules.id.delete", "STATUTORY_RULE_SET"],
    ] as const) {
      assert.ok(rejectedMetadata.some((metadata) => metadata["operationKey"] === operationKey
        && metadata["resourceType"] === resourceType && metadata["reasonCode"] === "TARGET_NOT_FOUND"));
    }
    assert.equal(rejectedEvents.every((item) => item.result === "FAILURE" && item.sessionId === adminSession.id), true);


  } finally {
    if (child) await stopServer(child);
    for (const festivalId of festivalIds) {
      await db.delete(chinaFestival).where(eq(chinaFestival.id, festivalId));
    }
    for (const festivalKey of festivalKeys) {
      await db.delete(chinaFestival).where(eq(chinaFestival.key, festivalKey));
    }
    for (const userId of userIds) {
      // AuthAuditEvent is append-only; retain immutable audit rows.
      await db.delete(annualHolidaySchedule).where(eq(annualHolidaySchedule.importedById, userId));
      await db.delete(statutoryRuleSet).where(eq(statutoryRuleSet.importedById, userId));
    }
    await deleteUserFixtures(testDb, userIds);
    await rm(path.join(process.cwd(), dist), { recursive: true, force: true });
  }
});
