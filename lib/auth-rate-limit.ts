import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db as applicationDb, type Database, type DatabaseTransaction } from "@/lib/db/client";
import { authRateLimit } from "@carve-time/sso/db-schema";
import { getSsoRequestRateLimitRuntime } from "@carve-time/sso/request-rate-limit-runtime";
import { getTrustedClientIp } from "@/lib/security/client-ip";

export type RateLimitBucket = {
  scope: string;
  identifier: string;
  limit: number;
  windowMs: number;
};

type RateLimitRow = { count: number; windowStartedAt: Date };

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

  return { allowed: row.count <= bucket.limit, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
}

export type AuthRateLimitResult = { allowed: boolean; retryAfterSeconds: number };

export interface AuthRateLimitEnforcerDependencies {
  consumeBucket(bucket: RateLimitBucket): Promise<AuthRateLimitResult>;
  cleanupExpiredBuckets?: () => Promise<unknown>;
  cleanupEvery?: number;
}

/** Creates an isolated enforcer; tests may inject the SSO consumer and the transitional Calendar cleanup separately. */
export function createAuthRateLimitEnforcer(dependencies: AuthRateLimitEnforcerDependencies) {
  const cleanupEvery = dependencies.cleanupEvery ?? 100;
  if (!Number.isSafeInteger(cleanupEvery) || cleanupEvery < 1) {
    throw new Error("AUTH_RATE_LIMIT_CLEANUP_INTERVAL_INVALID");
  }
  let cleanupCounter = 0;

  return async function enforce(request: Request, buckets: RateLimitBucket[]) {
    const ip = getClientIp(request);
    for (const bucket of buckets) {
      const result = await dependencies.consumeBucket({
        ...bucket,
        identifier: bucket.identifier === "$ip" ? ip : bucket.identifier,
      });
      cleanupCounter += 1;
      if (dependencies.cleanupExpiredBuckets && cleanupCounter % cleanupEvery === 0) {
        void dependencies.cleanupExpiredBuckets().catch(() => undefined);
      }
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
  };
}

const applicationRateLimitEnforcer = createAuthRateLimitEnforcer({
  // All request-path bucket consumption is SSO-owned. Do not catch failures or
  // fall back to Calendar: a missing SSO runtime/ACL must fail closed.
  consumeBucket: (bucket) => consumeAuthRateLimitBucket(getSsoRequestRateLimitRuntime().database as unknown as Database, bucket),
  // Transitional owner: preserve Calendar cleanup until its separately
  // approved Worker/Scheduler ownership switch and legacy cleanup retirement.
  cleanupExpiredBuckets: () => applicationDb
    .delete(authRateLimit)
    .where(lt(authRateLimit.updatedAt, new Date(Date.now() - 48 * 60 * 60 * 1000)))
    .execute(),
});

export function enforceAuthRateLimit(request: Request, buckets: RateLimitBucket[]) {
  return applicationRateLimitEnforcer(request, buckets);
}
