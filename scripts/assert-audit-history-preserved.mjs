import assert from "node:assert/strict";
import pg from "pg";

const { Client } = pg;
const url = process.env.SSO_DATABASE_URL?.trim();
if (!url || decodeURIComponent(new URL(url).username) !== "sso_runtime") {
  throw new Error("Historical audit preservation must be verified through SSO_DATABASE_URL as sso_runtime.");
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-audit-history-post-migration-verification" });
try {
  await client.connect();
  const result = await client.query(`
    SELECT "id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata",
      "createdAt", "actorType", "actorIssuer", "actorSubject", "operationKey", "runId",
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
  assert.deepEqual(row.metadata, {});
  assert.equal(new Date(row.createdAt).toISOString(), "2027-01-01T00:00:00.123Z");
  for (const field of ["actorType", "actorIssuer", "actorSubject", "operationKey", "runId", "invocationId", "attempt", "schemaVersion"]) {
    assert.equal(row[field], null, "legacy row must not receive fabricated " + field);
  }
  console.log("Historical AuthAuditEvent row preserved byte-for-byte at the value level; all new nullable columns remain NULL.");
} finally {
  await client.end();
}
