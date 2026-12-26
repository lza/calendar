import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db as applicationDb, type Database, type DatabaseTransaction } from "@/lib/db/client";
import { authRateLimit } from "@/lib/db/schema/auth-security";
import { getTrustedClientIp } from "@/lib/security/client-ip";

type RateLimitBucket = {
  scope: string;
  identifier: string;
  limit: number;
  windowMs: number;
};

type RateLimitRow = { count: number; windowStartedAt: Date };
let cleanupCounter = 0;

function hashKey(scope: string, identifier: string) {
  return createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");
}

export function getClientIp(request: Request) {
  // Opt in only when a trusted reverse proxy overwrites X-Real-IP from the
  // actual peer address. Without that deployment guarantee, share one
  // conservative bucket rather than trusting spoofable client headers.
  return getTrustedClientIp(request, process.env.AUTH_TRUSTED_CLIENT_IP_HEADER);
}

export async function consumeAuthRateLimitBucket(database: Database | DatabaseTransaction, bucket: RateLimitBucket) {
  const key = hashKey(bucket.scope, bucket.identifier);
  // Keep the increment/reset in one PostgreSQL UPSERT. The conflict UPDATE
  // evaluates against the latest row version, so concurrent requests cannot
  // lose increments or both claim the first slot in a window.
  const rows = await database
    .insert(authRateLimit)
    .values({
      key,
      count: 1,
      windowStartedAt: sql<Date>`NOW()`,
      updatedAt: sql<Date>`NOW()`,
    })
    .onConflictDoUpdate({
      target: authRateLimit.key,
      set: {
        count: sql<number>`CASE
          WHEN ${authRateLimit.windowStartedAt} <= NOW() - (${bucket.windowMs} * INTERVAL '1 millisecond') THEN 1
          ELSE ${authRateLimit.count} + 1
        END`,
        windowStartedAt: sql<Date>`CASE
          WHEN ${authRateLimit.windowStartedAt} <= NOW() - (${bucket.windowMs} * INTERVAL '1 millisecond') THEN NOW()
          ELSE ${authRateLimit.windowStartedAt}
        END`,
        updatedAt: sql<Date>`NOW()`,
      },
    })
    .returning({
      count: authRateLimit.count,
      windowStartedAt: authRateLimit.windowStartedAt,
    });

  const row: RateLimitRow | undefined = rows[0];
  if (!row) throw new Error("AUTH_RATE_LIMIT_BUCKET_UPSERT_RETURNED_NO_ROW");
  const retryAfterMs = Math.max(1000, bucket.windowMs - (Date.now() - row.windowStartedAt.getTime()));

  // Run cleanup after every hundred consumed buckets, including requests
  // rejected by a limit. Otherwise blocked traffic can prevent cleanup forever.
  cleanupCounter += 1;
  if (database === applicationDb && cleanupCounter % 100 === 0) {
    void database
      .delete(authRateLimit)
      .where(lt(authRateLimit.updatedAt, new Date(Date.now() - 48 * 60 * 60 * 1000)))
      .execute()
      .catch(() => undefined);
  }

  return { allowed: row.count <= bucket.limit, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
}

export async function enforceAuthRateLimit(
  request: Request,
  buckets: RateLimitBucket[],
  database: Database | DatabaseTransaction = applicationDb,
) {
  const ip = getClientIp(request);
  for (const bucket of buckets) {
    const result = await consumeAuthRateLimitBucket(database, {
      ...bucket,
      identifier: bucket.identifier === "$ip" ? ip : bucket.identifier,
    });
    if (!result.allowed) {
      return NextResponse.json(
        { message: "请求过于频繁，请稍后再试。" },
        {
          status: 429,
          headers: {
            "Retry-After": String(result.retryAfterSeconds),
            "Cache-Control": "no-store",
          },
        },
      );
    }
  }

  return null;
}
