import "dotenv/config";
import { Client } from "pg";
import { validateDatabaseTarget, type DatabaseTargetOperation } from "../lib/database-target";

const operation = process.argv[2] as DatabaseTargetOperation | undefined;
if (!operation || !["development", "seed", "seed-reference", "reset", "deploy"].includes(operation)) {
  throw new Error("Usage: tsx scripts/assert-database-target.ts <development|seed|seed-reference|reset|deploy>");
}

const target = validateDatabaseTarget(process.env, operation);
const client = new Client({
  connectionString: target.url,
  connectionTimeoutMillis: 5_000,
  application_name: `carve-time-db-guard:${operation}`,
});

try {
  await client.connect();
  const result = await client.query<{
    database_name: string;
    server_address: string | null;
    server_port: number | null;
  }>(`
    SELECT
      current_database() AS database_name,
      inet_server_addr()::text AS server_address,
      inet_server_port() AS server_port
  `);
  const identity = result.rows[0];
  if (!identity || identity.database_name !== target.databaseName) {
    throw new Error("Connected PostgreSQL identity does not match the explicitly selected database URL. Operation refused.");
  }
  const expectedAddress = process.env.DATABASE_EXPECTED_SERVER_ADDRESS?.trim();
  if (expectedAddress && identity.server_address !== expectedAddress) {
    throw new Error("Connected PostgreSQL server address does not match DATABASE_EXPECTED_SERVER_ADDRESS.");
  }
  console.log(
    `Database target verified: environment=${target.environment}, operation=${operation}, database=${identity.database_name}, server=${identity.server_address ?? "local-socket"}:${identity.server_port ?? "n/a"}`,
  );
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown database target verification error";
  console.error(`Database target verification failed: ${message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
