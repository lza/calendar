import { redirect } from "next/navigation";
import AdminHolidayManager from "@/components/admin-holiday-manager";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { toAdminAnnualScheduleHistory, toAdminStatutoryRuleHistory } from "@/lib/holiday-history";

export const dynamic = "force-dynamic";
export default async function AdminHolidaysPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fadmin%2Fholidays");
  if (user.role !== "ADMIN") redirect("/calendar/2027");
  const [rules, schedules] = await Promise.all([
    prisma.statutoryRuleSet.findMany({ where: { country: "CN" }, orderBy: [{ createdAt: "desc" }] }),
    prisma.annualHolidaySchedule.findMany({ where: { country: "CN" }, orderBy: [{ year: "desc" }, { createdAt: "desc" }] }),
  ]);
  const ruleHistory = rules.map(toAdminStatutoryRuleHistory);
  const scheduleHistory = schedules.map(toAdminAnnualScheduleHistory);
  return <AdminHolidayManager ruleHistory={ruleHistory} scheduleHistory={scheduleHistory} />;
}
