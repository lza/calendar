import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";
import { pool } from "@/lib/db/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const prismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg(pool),
  });

// Transitional compatibility only: untouched repositories still use Prisma,
// but both clients share the one pool owned by lib/db/client.ts.
globalForPrisma.prisma = prismaClient;

export { pool };
export const prisma = globalForPrisma.prisma;
