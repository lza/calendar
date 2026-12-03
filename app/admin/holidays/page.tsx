import { redirect } from "next/navigation";
import AdminHolidayManager from "@/components/admin-holiday-manager";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export default async function AdminHolidaysPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fadmin%2Fholidays");
  if (user.role !== "ADMIN") redirect("/calendar/2027");
  const [rules, schedules] = await Promise.all([
    prisma.statutoryRuleSet.findMany({ orderBy: [{ createdAt: "desc" }], take: 20 }),
    prisma.annualHolidaySchedule.findMany({ orderBy: [{ year: "desc" }, { createdAt: "desc" }], take: 40 }),
  ]);
  const ruleHistory = rules.map((row) => ({
    id: row.id, title: row.title, version: row.version, importedAt: row.createdAt.toISOString(),
    isActive: row.isActive, detail: `${row.country} · ${row.effectiveFrom.toISOString().slice(0, 10)} 生效 · ${row.rules instanceof Array ? row.rules.length : 0} 条规则`,
  }));
  const scheduleHistory = schedules.map((row) => ({
    id: row.id, title: row.title, version: row.version, importedAt: row.createdAt.toISOString(),
    isActive: row.isActive, detail: `${row.year}年 · ${(row.holidayPeriods as unknown[]).length} 个假期区间`,
  }));
  return <AdminHolidayManager email={user.email} ruleHistory={ruleHistory} scheduleHistory={scheduleHistory} />;
}
