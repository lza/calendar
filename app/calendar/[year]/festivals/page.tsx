import { db } from "@/lib/db/client";
import { redirect } from "next/navigation";
import FestivalManager from "@/components/festival-manager";
import { getCalendarBootstrap } from "@/lib/calendar-bootstrap";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { calendarYearSchema } from "@/lib/schemas/calendar";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ year: string }>;
};

export default async function FestivalManagementPage({ params }: Props) {
  const { year: yearParam } = await params;
  const parsed = calendarYearSchema.safeParse(yearParam);
  const year = parsed.success ? parsed.data : 2027;
  const context = await getCurrentAuthSessionContext(db);
  if (!context) redirect(`/login?next=${encodeURIComponent(`/calendar/${year}/festivals`)}`);
  const user = context.user;
  if (user.role !== "USER") redirect("/admin/festivals");
  const bootstrap = await getCalendarBootstrap(year, user, db, { sessionId: context.sessionId, deviceId: context.deviceId });
  return <FestivalManager year={year} initialFestivals={bootstrap.festivals} themeColor={bootstrap.settings.themeColor} mode="personal" />;
}
