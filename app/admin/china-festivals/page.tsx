import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import ChinaFestivalManager from "@/components/china-festival-manager";
import { parseChinaFestivalDateRule } from "@/lib/schemas/china-festival";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fadmin%2Fchina-festivals");
  if (user.role !== "ADMIN") redirect("/calendar/2027");

  const [rows, total] = await Promise.all([
    prisma.chinaFestival.findMany({
      where: { country: "CN" },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: 0,
      take: PAGE_SIZE,
    }),
    prisma.chinaFestival.count({ where: { country: "CN" } }),
  ]);

  return (
    <ChinaFestivalManager
      initial={rows.map((row) => ({
        ...row,
        dateRule: parseChinaFestivalDateRule(row.dateRule, row.dateRuleSchemaVersion),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }))}
      initialTotal={total}
      initialPageSize={PAGE_SIZE}
    />
  );
}
