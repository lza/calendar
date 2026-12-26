import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema/index.ts",
  out: "./drizzle/migrations",
  dbCredentials: {
    // All database commands validate DATABASE_URL before connecting. Keep an
    // unreachable sentinel here so an unconfigured CLI cannot touch a real DB.
    url: process.env.DATABASE_URL ?? "postgresql://invalid:invalid@127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT",
  },
});
