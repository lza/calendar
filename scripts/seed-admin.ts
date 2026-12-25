import "dotenv/config";
import { randomUUID } from "node:crypto";
import { db, pool } from "../lib/db/client";
import { calendarSettings, customFestival, user } from "../lib/db/schema";
import { hashPassword } from "../lib/password";
import { registerSchema } from "../lib/schemas/auth";
import { validateDatabaseTarget } from "../lib/database-target";

async function main() {
  validateDatabaseTarget(process.env, "seed");
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const input = registerSchema.safeParse({ email, password });
  if (!input.success) {
    throw new Error(`请设置有效的 ADMIN_EMAIL 和 ADMIN_PASSWORD：${input.error.issues.map((issue) => issue.message).join("；")}`);
  }
  const passwordHash = await hashPassword(input.data.password);
  const now = new Date();
  const account = await db.transaction(async (tx) => {
    const inserted = await tx.insert(user).values({
      id: randomUUID(), email: input.data.email, passwordHash, role: "ADMIN", updatedAt: now,
    }).onConflictDoUpdate({
      target: user.email,
      set: { passwordHash, role: "ADMIN", updatedAt: now },
    }).returning({ id: user.id, email: user.email, role: user.role });
    const saved = inserted[0];
    if (!saved) throw new Error("Administrator upsert did not return an account.");
    await tx.insert(calendarSettings).values({
      id: randomUUID(), userId: saved.id, updatedAt: now,
    }).onConflictDoNothing({ target: calendarSettings.userId });
    await tx.update(customFestival).set({ scope: "PUBLIC", updatedAt: now })
      .where(eq(customFestival.userId, saved.id));
    return saved;
  });
  console.log(`系统管理员已初始化：${account.email} (${account.role})`);
}

import { eq } from "drizzle-orm";
main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await pool.end(); });
