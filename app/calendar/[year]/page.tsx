import { and, asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import CalendarStudio from "@/components/calendar-studio";
import { getCalendarBootstrap } from "@/lib/calendar-bootstrap";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { getHolidayDataForYear } from "@/lib/holiday-data";
import { calendarYearSchema } from "@/lib/schemas/calendar";
import { parseChinaFestivalDateRule } from "@/lib/schemas/china-festival";
import { db } from "@/lib/db/client";
import { chinaFestival } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ year: string }>;
};

export default async function CalendarPage({ params }: Props) {
  const { year: yearParam } = await params;
  const parsed = calendarYearSchema.safeParse(yearParam);
  const year = parsed.success ? parsed.data : 2027;
  const context = await getCurrentAuthSessionContext(db);
  if (!context) redirect(`/login?next=${encodeURIComponent(`/calendar/${year}`)}`);
  const user = context.user;
  const [bootstrap, holidayData, chinaFestivals] = await Promise.all([
    getCalendarBootstrap(year, user, db, { sessionId: context.sessionId, deviceId: context.deviceId }),
    getHolidayDataForYear(year, db),
    db.select().from(chinaFestival)
      .where(and(eq(chinaFestival.country, "CN"), eq(chinaFestival.isActive, true)))
      .orderBy(asc(chinaFestival.sortOrder), asc(chinaFestival.name)),
  ]);
  return (
    <CalendarStudio
      initialYear={year}
      initialConfig={bootstrap.settings}
      initialFestivals={bootstrap.festivals}
      initialHolidayRuleSets={holidayData.ruleSets}
      initialHolidaySchedule={holidayData.schedule}
      initialChinaFestivals={chinaFestivals.map((row) => ({
        key: row.key,
        name: row.name,
        dateRule: parseChinaFestivalDateRule(row.dateRule, row.dateRuleSchemaVersion),
      }))}
    />
  );
}
