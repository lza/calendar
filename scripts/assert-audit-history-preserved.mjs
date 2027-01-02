import assert from "node:assert/strict";
import pg from "pg";

const { Client } = pg;
const url = process.env["SSO_DATABASE_URL"]?.trim();
const expectedTestUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim();
const target = url ? new URL(url) : null;
const expected = expectedTestUrl ? new URL(expectedTestUrl) : null;
if (
  process.env.DATABASE_ENVIRONMENT !== "test" ||
  !target ||
  !expected ||
  target.hostname !== expected.hostname ||
  target.port !== expected.port ||
  target.pathname !== expected.pathname ||
  !["localhost", "127.0.0.1", "::1"].includes(target.hostname) ||
  !target.pathname.slice(1).endsWith("_test") ||
  decodeURIComponent(target.username) !== "sso_runtime"
) {
  throw new Error("Historical audit preservation requires DATABASE_ENVIRONMENT=test and SSO_DATABASE_URL bound to the same loopback *_test database as AUTH_PERSISTENCE_TEST_DATABASE_URL.");
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-audit-history-post-migration-verification" });
try {
  await client.connect();
  const result = await client.query(`
    SELECT "id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata",
      "createdAt", "metadata" IS NULL AS "metadataIsSqlNull", "actorType", "actorIssuer", "actorSubject", "operationKey", "runId",
      "invocationId", "attempt", "schemaVersion"
    FROM public."AuthAuditEvent"
    WHERE "id" = $1::uuid
  `, ["00000000-0000-4000-8000-000000000038"]);
  assert.equal(result.rowCount, 1);
  const row = result.rows[0];
  assert.equal(row.id, "00000000-0000-4000-8000-000000000038");
  assert.equal(row.userId, null); assert.equal(row.sessionId, null); assert.equal(row.deviceId, null);
  assert.equal(row.eventType, "LOGIN_SUCCESS");
  assert.equal(row.result, "SUCCESS");
  assert.equal(row.metadata, null);
  assert.equal(row.metadataIsSqlNull, true);
  assert.equal(new Date(row.createdAt).toISOString(), "2027-01-01T00:00:00.123Z");
  for (const field of ["actorType", "actorIssuer", "actorSubject", "operationKey", "runId", "invocationId", "attempt", "schemaVersion"]) {
    assert.equal(row[field], null, "legacy row must not receive fabricated " + field);
  }
  console.log("Historical AuthAuditEvent row preserved byte-for-byte at the value level; all new nullable columns remain NULL.");
} finally {
  await client.end();
}
