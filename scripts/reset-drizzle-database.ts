import "dotenv/config";
import pg from "pg";
import { validateDatabaseTarget } from "../lib/database-target";

const target = validateDatabaseTarget(process.env, "reset");
const pool = new pg.Pool({
  connectionString: target.url,
  max: 1,
  connectionTimeoutMillis: 5_000,
  application_name: "carve-time-drizzle-database-reset",
});

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const identity = await client.query<{ database_name: string }>(
      "SELECT current_database() AS database_name",
    );
    if (identity.rows[0]?.database_name !== target.databaseName) {
      throw new Error("Connected PostgreSQL identity does not match the explicitly confirmed reset target.");
    }
    if (target.environment === "production") {
      throw new Error("Database reset is forbidden for production.");
    }
    await client.query('DROP SCHEMA IF EXISTS "public" CASCADE');
    await client.query('CREATE SCHEMA "public"');
    await client.query('GRANT ALL ON SCHEMA "public" TO CURRENT_USER');
    await client.query("COMMIT");
    console.log(`Drizzle reset schema recreated: environment=${target.environment}, database=${target.databaseName}`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
