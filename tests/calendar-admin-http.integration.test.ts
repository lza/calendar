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
  const port = await reservePort();
  const base = "http://127.0.0.1:" + port;
  const dist = ".next-calendar-admin-http-" + randomUUID();
  const ip = "198.51.100." + (1 + Math.floor(Math.random() * 253));
  let child: ChildProcess | undefined;
  let output = "";
  const append = (chunk: Buffer | string) => { output = (output + chunk.toString()).slice(-24_000); };

  const account = async (role: "USER" | "ADMIN" = "USER") => {
    const created = await createUserWithCredential({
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
    headers.set("Sec-Fetch-Site", "same-origin");
    headers.set("X-Real-IP", ip);
    if (token) headers.set("Cookie", "calendar_auth=" + token);
    return fetch(base + route, { ...init, headers });
  };
  const json = (method: string, body: unknown): RequestInit => ({
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const annualYaml = (version: string) => `kind: cn.annual-holiday-schedule
schemaVersion: 1
country: CN
year: 1900
version: "${version}"
title: "HTTP 验收年度安排"
notice:
  authority: "国务院办公厅"
  documentNo: "HTTP-TEST-ANNUAL"
  issuedAt: "1899-11-05"
  sourceUrl: "https://example.gov.cn/annual"
holidayPeriods:
  - name: "元旦"
    startDate: "1900-01-01"
    endDate: "1900-01-03"
makeupWorkdays:
  - "1900-01-31"
`;
  const statutoryYaml = (version: string) => `kind: cn.statutory-holiday-rules
schemaVersion: 1
country: CN
version: "${version}"
title: "HTTP 验收法定节日规则"
legalBasis:
  authority: "国务院"
  documentNo: "HTTP-TEST-STATUTORY"
  issuedAt: "1899-11-10"
  effectiveFrom: "1900-01-01"
  effectiveTo: "1900-12-31"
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

  try {
    const adminId = await account("ADMIN");
    const userId = await account("USER");
    const adminToken = await session(adminId);
    const userToken = await session(userId);

    child = spawn(process.execPath, [
      path.join(process.cwd(), "node_modules/next/dist/bin/next"),
      "dev", "--hostname", "127.0.0.1", "--port", String(port),
    ], {
      cwd: process.cwd(),
      env: {
        ...process.env, DATABASE_URL: databaseUrl, DATABASE_ENVIRONMENT: "test",
        AUTH_TRUSTED_CLIENT_IP_HEADER: "x-real-ip", NEXT_DIST_DIR: dist, NEXT_TELEMETRY_DISABLED: "1",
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
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), json("PATCH", {}), userToken)).status, 403);
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), { method: "DELETE" }, userToken)).status, 403);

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
    assert.equal((await send("/api/admin/china-festivals/" + festival.id, json("PATCH", {}), adminToken)).status, 422);
    const patchedFestival = await send("/api/admin/china-festivals/" + festival.id, json("PATCH", { name: "HTTP 节日已更新" }), adminToken);
    assert.equal(patchedFestival.status, 200, output);
    assert.equal((await patchedFestival.json() as { name: string }).name, "HTTP 节日已更新");
    const activePatch = await send("/api/admin/china-festivals/" + festival.id, json("PATCH", { isActive: false }), adminToken);
    assert.equal(activePatch.status, 200, output);
    const [festivalRow] = await db.select({ name: chinaFestival.name, isActive: chinaFestival.isActive })
      .from(chinaFestival).where(eq(chinaFestival.id, festival.id));
    assert.deepEqual(festivalRow, { name: "HTTP 节日已更新", isActive: false });

    const deletedFestival = await send("/api/admin/china-festivals/" + festival.id, { method: "DELETE" }, adminToken);
    assert.equal(deletedFestival.status, 200, output);
    assert.deepEqual(await deletedFestival.json(), { success: true });
    const [missingFestival] = await db.select({ id: chinaFestival.id }).from(chinaFestival).where(eq(chinaFestival.id, festival.id));
    assert.equal(missingFestival, undefined);

    // Both YAML import methods are invoked over HTTP and read back from PostgreSQL.
    const annualVersion = "http-" + randomUUID().slice(0, 12);
    assert.equal((await send("/api/admin/annual-schedules/import", json("POST", { yamlText: "kind: [" }), adminToken)).status, 422);
    const annualImport = await send("/api/admin/annual-schedules/import", json("POST", { yamlText: annualYaml(annualVersion) }), adminToken);
    assert.equal(annualImport.status, 201, output);
    const annualBody = await annualImport.json() as { id: string; version: string; year: number; holidayCount: number; makeupCount: number };
    assert.equal(annualBody.version, annualVersion);
    assert.equal(annualBody.year, 1900);
    assert.equal(annualBody.holidayCount, 1);
    assert.equal(annualBody.makeupCount, 1);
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
    assert.equal((await send("/api/admin/annual-schedules/" + randomUUID(), { method: "DELETE" }, adminToken)).status, 404);

    const statutoryVersion = "http-" + randomUUID().slice(0, 12);
    assert.equal((await send("/api/admin/holiday-rules/import", json("POST", { yamlText: "kind: [" }), adminToken)).status, 422);
    const statutoryImport = await send("/api/admin/holiday-rules/import", json("POST", { yamlText: statutoryYaml(statutoryVersion) }), adminToken);
    assert.equal(statutoryImport.status, 201, output);
    const statutoryBody = await statutoryImport.json() as { id: string; version: string; effectiveFrom: string; count: number };
    assert.equal(statutoryBody.version, statutoryVersion);
    assert.equal(statutoryBody.effectiveFrom, "1900-01-01");
    assert.equal(statutoryBody.count, 1);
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
    assert.equal((await send("/api/admin/holiday-rules/" + randomUUID(), { method: "DELETE" }, adminToken)).status, 404);

    // Every successful handler has a persisted operationKey and business event.
    const events = await db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, adminId));
    const expected = [
      ["ADMIN_CHINA_FESTIVALS_LISTED", "calendar.admin.chinafestivals.get"],
      ["CHINA_FESTIVAL_CREATED", "calendar.admin.chinafestivals.post"],
      ["CHINA_FESTIVAL_UPDATED", "calendar.admin.chinafestivals.id.patch"],
      ["CHINA_FESTIVAL_DEACTIVATED", "calendar.admin.chinafestivals.id.patch"],
      ["CHINA_FESTIVAL_DELETED", "calendar.admin.chinafestivals.id.delete"],
      ["ANNUAL_SCHEDULE_IMPORTED", "calendar.admin.annualschedules.import.post"],
      ["ANNUAL_SCHEDULE_DEACTIVATED", "calendar.admin.annualschedules.id.patch"],
      ["ANNUAL_SCHEDULE_DELETED", "calendar.admin.annualschedules.id.delete"],
      ["STATUTORY_RULE_SET_IMPORTED", "calendar.admin.holidayrules.import.post"],
      ["STATUTORY_RULE_SET_DEACTIVATED", "calendar.admin.holidayrules.id.patch"],
      ["STATUTORY_RULE_SET_DELETED", "calendar.admin.holidayrules.id.delete"],
    ] as const;
    for (const [eventType, operationKey] of expected) {
      const event = events.find((item) => item.eventType === eventType);
      assert.ok(event, "missing audit event " + eventType);
      assert.equal((event.metadata as Record<string, unknown>)["operationKey"], operationKey);
    }
  } finally {
    if (child) await stopServer(child);
    if (festivalIds.length) await db.delete(chinaFestival).where(eq(chinaFestival.id, festivalIds[0]!));
    if (userIds.length) {
      // AuthAuditEvent is append-only; retain these immutable test audit rows.
      await db.delete(annualHolidaySchedule).where(eq(annualHolidaySchedule.importedById, userIds[0]!));
      await db.delete(statutoryRuleSet).where(eq(statutoryRuleSet.importedById, userIds[0]!));
    }
    await deleteUserFixtures(userIds);
    await rm(path.join(process.cwd(), dist), { recursive: true, force: true });
  }
});
