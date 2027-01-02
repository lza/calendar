import { redirect } from "next/navigation";
import AdminHolidayManager from "@/components/admin-holiday-manager";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { db } from "@/lib/db/client";
import { listAdminHolidayHistoryWithAudit } from "@/lib/calendar-drizzle";
import { toAdminAnnualScheduleHistory, toAdminStatutoryRuleHistory } from "@/lib/holiday-history";

export const dynamic = "force-dynamic";
export default async function AdminHolidaysPage() {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) redirect("/login?next=%2Fadmin%2Fholidays");
  const user = context.user;
  if (user.role !== "ADMIN") redirect("/calendar/2027");
  const { rules, schedules } = await listAdminHolidayHistoryWithAudit(user.id, db, { sessionId: context.sessionId, deviceId: context.deviceId });
  const ruleHistory = rules.map(toAdminStatutoryRuleHistory);
  const scheduleHistory = schedules.map(toAdminAnnualScheduleHistory);
  return <AdminHolidayManager ruleHistory={ruleHistory} scheduleHistory={scheduleHistory} />;
}
