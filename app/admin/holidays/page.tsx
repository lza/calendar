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
    prisma.statutoryRuleSet.findMany({ where: { country: "CN" }, orderBy: [{ createdAt: "desc" }] }),
    prisma.annualHolidaySchedule.findMany({ where: { country: "CN" }, orderBy: [{ year: "desc" }, { createdAt: "desc" }] }),
  ]);
  const ruleHistory = rules.map((row) => ({
    id: row.id, title: row.title, version: row.version, importedAt: row.createdAt.toISOString(),
    isActive: row.isActive, detail: `${row.country} · ${row.effectiveFrom.toISOString().slice(0, 10)} 生效 · ${row.rules instanceof Array ? row.rules.length : 0} 条规则`,
    details: {
      kind: "rules" as const, country: row.country, schemaVersion: row.schemaVersion,
      legalBasis: row.legalBasis as unknown as { authority: string; documentNo: string; issuedAt: string; effectiveFrom: string; effectiveTo?: string; sourceUrl: string },
      rules: row.rules as unknown as Array<{ id: string; name: string; scope: "all-citizens" | "partial-citizens"; beneficiary?: string; durationMinutes: 240 | 480; dateRule: { type: "solar-fixed" | "lunar-fixed" | "solar-term"; month?: number; day?: number; term?: string; offsetDays: number; durationDays: number; includeLeapMonth?: boolean } }>,
      sourceYaml: row.sourceYaml,
    },
  }));
  const scheduleHistory = schedules.map((row) => ({
    id: row.id, title: row.title, version: row.version, importedAt: row.createdAt.toISOString(),
    isActive: row.isActive, detail: `${row.year}年 · ${(row.holidayPeriods as unknown[]).length} 个假期区间`,
    details: {
      kind: "schedule" as const, country: row.country, schemaVersion: row.schemaVersion, year: row.year,
      notice: row.notice as unknown as { authority: string; documentNo: string; issuedAt: string; sourceUrl: string },
      holidayPeriods: row.holidayPeriods as unknown as Array<{ name: string; startDate: string; endDate: string }>,
      makeupWorkdays: row.makeupWorkdays as unknown as string[], sourceYaml: row.sourceYaml,
    },
  }));
  return <AdminHolidayManager ruleHistory={ruleHistory} scheduleHistory={scheduleHistory} />;
}
