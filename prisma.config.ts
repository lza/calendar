import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // A local placeholder lets `prisma generate` run before the developer
    // configures PostgreSQL. Migrate commands require a real DATABASE_URL.
    url: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/calendar",
  },
});
