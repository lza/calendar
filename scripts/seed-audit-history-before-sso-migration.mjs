import { buildAuthAuditMetadata } from "../lib/security/auth-audit-metadata.ts";
import pg from "pg";

const { Client } = pg;
const url = process.env.DATABASE_URL?.trim();
if (!url || decodeURIComponent(new URL(url).username) !== "calendar_runtime") {
  throw new Error("Historical audit fixture must be seeded as calendar_runtime before the SSO ownership migration.");
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-audit-history-pre-migration-fixture" });
try {
  await client.connect();
  await client.query(`
    INSERT INTO public."AuthAuditEvent"
      ("id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata", "createdAt")
    VALUES ($1::uuid, NULL, NULL, NULL, $2, $3, $4::jsonb, $5::timestamptz)
  `, [
    "00000000-0000-4000-8000-000000000038",
    "LOGIN_SUCCESS",
    "SUCCESS",
    JSON.stringify(buildAuthAuditMetadata("LOGIN_SUCCESS", {})),
    "2027-01-01T00:00:00.123Z",
  ]);
  console.log("Seeded one legacy AuthAuditEvent row before migration 0002.");
} finally {
  await client.end();
}
