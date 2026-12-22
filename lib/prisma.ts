import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

// Keep imports usable by database-independent unit tests. When DATABASE_URL is
// missing, any attempted query targets an intentionally unreachable sentinel;
// it can never silently connect to a developer or production database.
const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://invalid:invalid@127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT";
const adapter = new PrismaPg({ connectionString });

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
