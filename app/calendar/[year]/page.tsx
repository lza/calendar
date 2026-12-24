import { redirect } from "next/navigation";
import CalendarStudio from "@/components/calendar-studio";
import { getCalendarBootstrap } from "@/lib/calendar-bootstrap";
import { getCurrentUser } from "@/lib/session";
import { getHolidayDataForYear } from "@/lib/holiday-data";
import { calendarYearSchema } from "@/lib/schemas/calendar";
import { parseChinaFestivalDateRule } from "@/lib/schemas/china-festival";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ year: string }>;
};

export default async function CalendarPage({ params }: Props) {
  const { year: yearParam } = await params;
  const parsed = calendarYearSchema.safeParse(yearParam);
  const year = parsed.success ? parsed.data : 2027;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/calendar/${year}`)}`);
  const [bootstrap, holidayData, chinaFestivals] = await Promise.all([
    getCalendarBootstrap(year, user),
    getHolidayDataForYear(year),
    prisma.chinaFestival.findMany({
      where: { country: "CN", isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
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
