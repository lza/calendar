import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { PrismaClient } from "@/app/generated/prisma/client";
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

export async function consumeAuthRateLimitBucket(db: PrismaClient, bucket: RateLimitBucket) {
  const key = hashKey(bucket.scope, bucket.identifier);
  const rows = await db.$queryRaw<RateLimitRow[]>`
    INSERT INTO "AuthRateLimit" ("key", "count", "windowStartedAt", "updatedAt")
    VALUES (${key}, 1, NOW(), NOW())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "AuthRateLimit"."windowStartedAt" <= NOW() - (${bucket.windowMs} * INTERVAL '1 millisecond') THEN 1
        ELSE "AuthRateLimit"."count" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "AuthRateLimit"."windowStartedAt" <= NOW() - (${bucket.windowMs} * INTERVAL '1 millisecond') THEN NOW()
        ELSE "AuthRateLimit"."windowStartedAt"
      END,
      "updatedAt" = NOW()
    RETURNING "count", "windowStartedAt"
  `;
  const row = rows[0];
  if (!row) throw new Error("AUTH_RATE_LIMIT_BUCKET_UPSERT_RETURNED_NO_ROW");
  const retryAfterMs = Math.max(1000, bucket.windowMs - (Date.now() - row.windowStartedAt.getTime()));

  // Run cleanup after every hundred consumed buckets, including requests
  // rejected by a limit. Otherwise blocked traffic can prevent cleanup forever.
  cleanupCounter += 1;
  if (cleanupCounter % 100 === 0) {
    void db.authRateLimit.deleteMany({
      where: { updatedAt: { lt: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
    }).catch(() => undefined);
  }

  return { allowed: row.count <= bucket.limit, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
}

export async function enforceAuthRateLimit(request: Request, buckets: RateLimitBucket[], db: PrismaClient = prisma) {
  const ip = getClientIp(request);
  for (const bucket of buckets) {
    const result = await consumeAuthRateLimitBucket(db, {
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

