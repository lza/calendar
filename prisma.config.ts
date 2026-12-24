import "dotenv/config";
import { defineConfig } from "prisma/config";
import { validateDatabaseTarget } from "./lib/database-target";

const [prismaCommand, prismaSubcommand] = process.argv.slice(2);

if (prismaCommand === "migrate") {
  if (prismaSubcommand === "reset") {
    validateDatabaseTarget(process.env, "reset");
  } else if (prismaSubcommand === "deploy" || prismaSubcommand === "resolve") {
    validateDatabaseTarget(process.env, "deploy");
  } else if (prismaSubcommand === "dev") {
    validateDatabaseTarget(process.env, "development");
  }
}

if (prismaCommand === "studio") {
  validateDatabaseTarget(process.env, "development");
}

if (prismaCommand === "db" && ["push", "execute", "seed"].includes(prismaSubcommand ?? "")) {
  throw new Error("Direct prisma db push/execute/seed commands are disabled. Use reviewed migrations and guarded project scripts.");
}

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
    // Database commands are also validated here to prevent bypassing package scripts.
    url: databaseUrl,
  },
});
