import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import AdminHolidayManager from "@/components/admin-holiday-manager";
import { getCurrentUser } from "@/lib/session";
import { db } from "@/lib/db/client";
import { annualHolidaySchedule, statutoryRuleSet } from "@/lib/db/schema";
import { toAdminAnnualScheduleHistory, toAdminStatutoryRuleHistory } from "@/lib/holiday-history";

export const dynamic = "force-dynamic";
export default async function AdminHolidaysPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fadmin%2Fholidays");
  if (user.role !== "ADMIN") redirect("/calendar/2027");
  const [rules, schedules] = await Promise.all([
    db.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.country, "CN")).orderBy(desc(statutoryRuleSet.createdAt)),
    db.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.country, "CN"))
      .orderBy(desc(annualHolidaySchedule.year), desc(annualHolidaySchedule.createdAt)),
  ]);
  const ruleHistory = rules.map(toAdminStatutoryRuleHistory);
  const scheduleHistory = schedules.map(toAdminAnnualScheduleHistory);
  return <AdminHolidayManager ruleHistory={ruleHistory} scheduleHistory={scheduleHistory} />;
}
