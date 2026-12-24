import "dotenv/config";
import { prisma } from "../lib/prisma";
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
  const user = await prisma.$transaction(async (tx) => {
    const account = await tx.user.upsert({
      where: { email: input.data.email },
      create: {
        email: input.data.email,
        passwordHash,
        role: "ADMIN",
      },
      update: { passwordHash, role: "ADMIN" },
      select: { id: true, email: true, role: true },
    });
    await tx.calendarSettings.upsert({
      where: { userId: account.id },
      create: { userId: account.id },
      update: {},
    });
    // Once an account is promoted to ADMIN, its existing custom festivals
    // become public records managed in the administrator area.
    await tx.customFestival.updateMany({
      where: { userId: account.id },
      data: { scope: "PUBLIC" },
    });
    return account;
  });
  console.log(`系统管理员已初始化：${user.email} (${user.role})`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
