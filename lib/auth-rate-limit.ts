import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
  // Configure the edge proxy to overwrite these headers; never trust client-supplied
  // forwarding headers when the application is directly exposed to the internet.
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}

async function consumeBucket(bucket: RateLimitBucket) {
  const key = hashKey(bucket.scope, bucket.identifier);
  const rows = await prisma.$queryRaw<RateLimitRow[]>`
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
  const retryAfterMs = Math.max(1000, bucket.windowMs - (Date.now() - row.windowStartedAt.getTime()));
  return { allowed: row.count <= bucket.limit, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
}

export async function enforceAuthRateLimit(request: Request, buckets: RateLimitBucket[]) {
  const ip = getClientIp(request);
  for (const bucket of buckets) {
    const result = await consumeBucket({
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

  // Best-effort bounded cleanup so random identifiers cannot grow the table forever.
  cleanupCounter += 1;
  if (cleanupCounter % 100 === 0) {
    void prisma.authRateLimit.deleteMany({
      where: { updatedAt: { lt: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
    }).catch(() => undefined);
  }
  return null;
}

export async function clearAuthRateLimit(scope: string, identifier: string) {
  await prisma.authRateLimit.deleteMany({ where: { key: hashKey(scope, identifier) } });
}
