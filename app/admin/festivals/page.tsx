import { redirect } from "next/navigation";
import FestivalManager from "@/components/festival-manager";
import { toFestivalDto } from "@/lib/festival-dto";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { db } from "@/lib/db/client";
import { calendarYearSchema, type CustomFestivalDto } from "@/lib/schemas/calendar";
import { getCalendarSettingsWithAudit, listPublicCustomFestivalsAdminWithAudit } from "@/lib/calendar-drizzle";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ year?: string; page?: string; pageSize?: string }> };

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export default async function AdminFestivalsPage({ searchParams }: Props) {
  const query = await searchParams;
  const parsed = calendarYearSchema.safeParse(query.year ?? "2027");
  const year = parsed.success ? parsed.data : 2027;
  const context = await getCurrentAuthSessionContext(db);
  if (!context) redirect(`/login?next=${encodeURIComponent("/admin/festivals")}`);
  const user = context.user;
  if (user.role !== "ADMIN") redirect(`/calendar/${year}`);

  const requestedPage = positiveInteger(query.page, 1);
  const requestedPageSize = positiveInteger(query.pageSize, 10);
  const pageSize = [10, 20, 50].includes(requestedPageSize) ? requestedPageSize : 10;
  const [listing, settings] = await Promise.all([
    listPublicCustomFestivalsAdminWithAudit(user.id, year, requestedPage, pageSize, "", db, { sessionId: context.sessionId, deviceId: context.deviceId }),
    getCalendarSettingsWithAudit(user.id, year, db, { sessionId: context.sessionId, deviceId: context.deviceId }),
  ]);
  const festivals: CustomFestivalDto[] = listing.items.map((row) => toFestivalDto(row, true));

  return (
    <FestivalManager
      year={year}
      initialFestivals={festivals}
      initialTotal={listing.total}
      initialPage={listing.page}
      initialPageSize={pageSize}
      initialTotalPages={listing.totalPages}
      themeColor={settings.themeColor}
      mode="admin"
    />
  );
}
