import { sql } from "drizzle-orm";
import {
  getSsoDatabaseRuntime,
  type SsoDatabaseRuntime,
} from "../db/runtime";

type SsoRuntimeTestGlobal = typeof globalThis & {
  __carveTimeSsoRuntimeTestBridge?: {
    getRuntime(): SsoDatabaseRuntime;
    databaseName(): Promise<string | null>;
    verifyRollback(): Promise<boolean>;
    queryAfterClose(): Promise<unknown>;
  };
};

const runtimeTestGlobal = globalThis as SsoRuntimeTestGlobal;
let lastDatabase: SsoDatabaseRuntime["database"] | undefined;

function getRuntime(): SsoDatabaseRuntime {
  const runtime = getSsoDatabaseRuntime();
  lastDatabase = runtime.database;
  return runtime;
}

async function databaseName(): Promise<string | null> {
  const result = await getRuntime().database.execute(
    sql\`SELECT current_database() AS database_name\`,
  );
  const name = result.rows[0]?.database_name;
  return typeof name === "string" ? name : null;
}

async function verifyRollback(): Promise<boolean> {
  const database = getRuntime().database;
  const rollback = new Error("SSO_APP_RUNTIME_ROLLBACK_PROBE");
  try {
    await database.transaction(async (transaction) => {
      await transaction.execute(sql\`CREATE TEMP TABLE carve_time_sso_rollback_probe (id integer PRIMARY KEY)\`);
      await transaction.execute(sql\`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (1)\`);
      await transaction.transaction(async (savepoint) => {
        await savepoint.execute(sql\`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (2)\`);
      });
      const rows = await transaction.execute(
        sql\`SELECT count(*)::integer AS count FROM carve_time_sso_rollback_probe\`,
      );
      if (Number(rows.rows[0]?.count) !== 2) {
        throw new Error("SSO nested savepoint probe did not persist both writes inside the outer transaction.");
      }
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  const probe = await database.execute(
    sql\`SELECT to_regclass('pg_temp.carve_time_sso_rollback_probe')::text AS relation\`,
  );
  const relation = probe.rows[0]?.relation;
  return relation === null || relation === undefined;
}

async function queryAfterClose(): Promise<unknown> {
  if (!lastDatabase) throw new Error("SSO runtime test database was not initialized.");
  return lastDatabase.execute(sql\`SELECT 1\`);
}

runtimeTestGlobal.__carveTimeSsoRuntimeTestBridge = {
  getRuntime,
  databaseName,
  verifyRollback,
  queryAfterClose,
};
