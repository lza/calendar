import "dotenv/config";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { passwordResetEmailControl } from "../lib/db/schema/password-reset";
import { validateDatabaseTarget } from "../lib/database-target";

const target = validateDatabaseTarget(process.env, "seed-reference");
const pool = new pg.Pool({
  connectionString: target.url,
  max: 1,
  connectionTimeoutMillis: 5_000,
  application_name: "carve-time-drizzle-system-seed",
});

try {
  const db = drizzle(pool);
  await db
    .insert(passwordResetEmailControl)
    .values({ id: 1 })
    .onConflictDoNothing({ target: passwordResetEmailControl.id });

  const rows = await db
    .select({ id: passwordResetEmailControl.id })
    .from(passwordResetEmailControl);
  if (rows.length !== 1 || rows[0]?.id !== 1) {
    throw new Error("Password reset email control singleton initialization failed.");
  }
  console.log("Drizzle system seed verified: PasswordResetEmailControl singleton exists.");
} finally {
  await pool.end();
}
