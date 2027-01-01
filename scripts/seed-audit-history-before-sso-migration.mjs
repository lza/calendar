import { buildAuthAuditMetadata } from "../lib/security/auth-audit-metadata.ts";
import pg from "pg";

const { Client } = pg;
const url = process.env.DATABASE_URL?.trim();
const expectedTestUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim();
const target = url ? new URL(url) : null;
if (
  process.env.DATABASE_ENVIRONMENT !== "test" ||
  !url ||
  !expectedTestUrl ||
  url !== expectedTestUrl ||
  !target ||
  !["localhost", "127.0.0.1", "::1"].includes(target.hostname) ||
  !target.pathname.slice(1).endsWith("_test") ||
  decodeURIComponent(target.username) !== "calendar_runtime"
) {
  throw new Error("Historical audit fixture requires DATABASE_ENVIRONMENT=test and an exact loopback AUTH_PERSISTENCE_TEST_DATABASE_URL target as calendar_runtime.");
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-audit-history-pre-migration-fixture" });
try {
  await client.connect();
  const metadata = buildAuthAuditMetadata("LOGIN_SUCCESS", {});
  await client.query(`
    INSERT INTO public."AuthAuditEvent"
      ("id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata", "createdAt")
    VALUES ($1::uuid, NULL, NULL, NULL, $2, $3, $4::jsonb, $5::timestamptz)
  `, [
    "00000000-0000-4000-8000-000000000038",
    "LOGIN_SUCCESS",
    "SUCCESS",
    metadata === null ? null : JSON.stringify(metadata),
    "2027-01-01T00:00:00.123Z",
  ]);
  console.log("Seeded one legacy AuthAuditEvent row before migration 0002.");
} finally {
  await client.end();
}
