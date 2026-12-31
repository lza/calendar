import assert from "node:assert/strict";
import { test } from "node:test";
import { sql } from "drizzle-orm";
import {
  CALENDAR_DATABASE_POOL_MAX,
  getCalendarDatabaseRuntime,
} from "../apps/calendar/db/runtime";
import {
  SSO_DATABASE_POOL_MAX,
  getSsoDatabaseRuntime,
} from "../apps/sso/db/runtime";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

test("isolated App-owned pools enforce ownership, budget, transaction rollback and close lifecycle", async () => {
  const originalEnvironment = process.env.DATABASE_ENVIRONMENT;
  const originalPoolMax = process.env.DATABASE_POOL_MAX;
  process.env.DATABASE_ENVIRONMENT = "development";
  assert.throws(() => getSsoDatabaseRuntime(), /restricted to isolated test environments/);
  assert.throws(() => getCalendarDatabaseRuntime(), /restricted to isolated test environments/);
  if (originalEnvironment === undefined) delete process.env.DATABASE_ENVIRONMENT;
  else process.env.DATABASE_ENVIRONMENT = originalEnvironment;
  process.env.DATABASE_POOL_MAX = "1";

  let ssoForCleanup: ReturnType<typeof getSsoDatabaseRuntime> | undefined;
  let calendarForCleanup: ReturnType<typeof getCalendarDatabaseRuntime> | undefined;

  try {
    const sso = getSsoDatabaseRuntime();
    ssoForCleanup = sso;
    const calendar = getCalendarDatabaseRuntime();
    calendarForCleanup = calendar;
    if (originalPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
    else process.env.DATABASE_POOL_MAX = originalPoolMax;
    const originalDatabaseUrl = process.env.DATABASE_URL;
    assert.ok(originalDatabaseUrl);
    process.env.DATABASE_URL = originalDatabaseUrl + "#runtime-identity-check";
    try {
      assert.throws(() => getSsoDatabaseRuntime(), /DATABASE_URL cannot change/);
      assert.throws(() => getCalendarDatabaseRuntime(), /DATABASE_URL cannot change/);
    } finally {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }

    assert.strictEqual(getSsoDatabaseRuntime(), sso);
    assert.strictEqual(getCalendarDatabaseRuntime(), calendar);
    assert.notStrictEqual(sso, calendar);
    assert.notStrictEqual(sso.database, calendar.database);

    assert.equal(sso.poolMax, SSO_DATABASE_POOL_MAX);
    assert.equal(calendar.poolMax, CALENDAR_DATABASE_POOL_MAX);
    assert.equal(sso.poolMax, 3);
    assert.equal(calendar.poolMax, 2);
    assert.equal(sso.poolMax + calendar.poolMax, 5);

    const [ssoIdentity, calendarIdentity] = await Promise.all([
      sso.database.execute(sql`SELECT current_database() AS database_name`),
      calendar.database.execute(sql`SELECT current_database() AS database_name`),
    ]);
    assert.equal(ssoIdentity.rows[0]?.database_name, calendarIdentity.rows[0]?.database_name);
    assert.equal(sso.poolDiagnostics.max, 3);
    assert.equal(calendar.poolDiagnostics.max, 2);
    assert.equal(sso.poolDiagnostics.totalCount, 1);
    assert.equal(calendar.poolDiagnostics.totalCount, 1);

    const ssoResult = await withRollbackTransaction(sso.database, async (transaction) => {
      await transaction.execute(sql`CREATE TEMP TABLE carve_time_sso_rollback_probe (id integer PRIMARY KEY)`);
      await transaction.execute(sql`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (1)`);
      await transaction.transaction(async (savepoint) => {
        await savepoint.execute(sql`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (2)`);
      });
      const rows = await transaction.execute(
        sql`SELECT count(*)::integer AS count FROM carve_time_sso_rollback_probe`,
      );
      assert.equal(Number(rows.rows[0]?.count), 2);
      return "sso-rolled-back";
    });
    assert.equal(ssoResult, "sso-rolled-back");
    const ssoRollbackProbe = await sso.database.execute(
      sql`SELECT to_regclass('pg_temp.carve_time_sso_rollback_probe')::text AS relation`,
    );
    assert.equal(ssoRollbackProbe.rows[0]?.relation ?? null, null);

    const calendarResult = await withRollbackTransaction(calendar.database, async (transaction) => {
      await transaction.execute(sql`CREATE TEMP TABLE carve_time_calendar_rollback_probe (id integer PRIMARY KEY)`);
      await transaction.execute(sql`INSERT INTO carve_time_calendar_rollback_probe (id) VALUES (1)`);
      await transaction.transaction(async (savepoint) => {
        await savepoint.execute(sql`INSERT INTO carve_time_calendar_rollback_probe (id) VALUES (2)`);
      });
      const rows = await transaction.execute(
        sql`SELECT count(*)::integer AS count FROM carve_time_calendar_rollback_probe`,
      );
      assert.equal(Number(rows.rows[0]?.count), 2);
      return "calendar-rolled-back";
    });
    assert.equal(calendarResult, "calendar-rolled-back");
    const calendarRollbackProbe = await calendar.database.execute(
      sql`SELECT to_regclass('pg_temp.carve_time_calendar_rollback_probe')::text AS relation`,
    );
    assert.equal(calendarRollbackProbe.rows[0]?.relation ?? null, null);

    const closedSsoDatabase = sso.database;
    const closedCalendarDatabase = calendar.database;
    const ssoClose = sso.close();
    const calendarClose = calendar.close();
    assert.strictEqual(sso.close(), ssoClose);
    assert.strictEqual(calendar.close(), calendarClose);
    await Promise.all([ssoClose, calendarClose]);
    await assert.rejects(() => closedSsoDatabase.execute(sql`SELECT 1`));
    await assert.rejects(() => closedCalendarDatabase.execute(sql`SELECT 1`));

    assert.throws(() => sso.assertOpen(), /closing or closed/);
    assert.throws(() => calendar.assertOpen(), /closing or closed/);
    assert.throws(() => getSsoDatabaseRuntime(), /closing or closed/);
    assert.throws(() => getCalendarDatabaseRuntime(), /closing or closed/);
    assert.throws(() => sso.database, /closing or closed/);
    assert.throws(() => calendar.database, /closing or closed/);
  } finally {
    const closes: Promise<void>[] = [];
    if (ssoForCleanup) closes.push(ssoForCleanup.close());
    if (calendarForCleanup) closes.push(calendarForCleanup.close());
    await Promise.allSettled(closes);
  }
});
