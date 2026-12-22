import "dotenv/config";
import { defineConfig } from "prisma/config";

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://invalid:invalid@127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Prisma generate does not need a live database. If DATABASE_URL is absent,
    // use an intentionally unreachable sentinel rather than a real local DB.
    // Every migration/reset/deploy script runs assert-database-target first.
    url: databaseUrl,
  },
});
