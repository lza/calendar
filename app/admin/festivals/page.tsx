import { redirect } from "next/navigation";
import FestivalManager from "@/components/festival-manager";
import { getCalendarBootstrap } from "@/lib/calendar-bootstrap";
import { getCurrentUser } from "@/lib/session";
import { calendarYearSchema } from "@/lib/schemas/calendar";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ year?: string }> };

export default async function AdminFestivalsPage({ searchParams }: Props) {
  const query = await searchParams;
  const parsed = calendarYearSchema.safeParse(query.year ?? "2027");
  const year = parsed.success ? parsed.data : 2027;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/admin/festivals")}`);
  if (user.role !== "ADMIN") redirect(`/calendar/${year}`);

  const bootstrap = await getCalendarBootstrap(year, user);
  return (
    <FestivalManager
      year={year}
      initialFestivals={bootstrap.festivals}
      themeColor={bootstrap.settings.themeColor}
      mode="admin"
    />
  );
}
