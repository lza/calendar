import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./lib/db/schema/index.ts",
    "./apps/sso/db/schema/**/*.ts",
    "./apps/calendar/db/schema/**/*.ts",
  ],
  out: "./drizzle/migrations",
  dbCredentials: {
    // Schema-changing Drizzle commands must use the isolated migration owner.
    // Keep an unreachable sentinel so an unconfigured CLI cannot touch a real DB.
    url: process.env["MIGRATION_DATABASE_URL"] ?? "postgresql://invalid:invalid@127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT",
  },
});
