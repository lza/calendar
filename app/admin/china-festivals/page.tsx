import { db } from "@/lib/db/client";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { listChinaFestivalsAdminWithAudit } from "@/lib/calendar-drizzle";
import ChinaFestivalManager from "@/components/china-festival-manager";
import { parseChinaFestivalDateRule } from "@/lib/schemas/china-festival";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

export default async function Page() {
  const user = await getCurrentUser(db);
  if (!user) redirect("/login?next=%2Fadmin%2Fchina-festivals");
  if (user.role !== "ADMIN") redirect("/calendar/2027");

  const { items, total } = await listChinaFestivalsAdminWithAudit(user.id, 1, PAGE_SIZE, "", db);

  return (
    <ChinaFestivalManager
      initial={items.map((row) => ({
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
