import { redirect } from "next/navigation";
import FestivalManager from "@/components/festival-manager";
import { prisma } from "@/lib/prisma";
import { toFestivalDto } from "@/lib/festival-dto";
import { getCurrentUser } from "@/lib/session";
import { calendarYearSchema, type CustomFestivalDto } from "@/lib/schemas/calendar";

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
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/admin/festivals")}`);
  if (user.role !== "ADMIN") redirect(`/calendar/${year}`);

  const requestedPage = positiveInteger(query.page, 1);
  const requestedPageSize = positiveInteger(query.pageSize, 10);
  const pageSize = [10, 20, 50].includes(requestedPageSize) ? requestedPageSize : 10;
  const where = { scope: "PUBLIC" as const };

  const [total, settings] = await Promise.all([
    prisma.customFestival.count({ where }),
    prisma.calendarSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id, year },
      update: { year },
      select: { themeColor: true },
    }),
  ]);
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const rows = await prisma.customFestival.findMany({
    where,
    orderBy: [{ startDate: "asc" }, { name: "asc" }, { id: "asc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  const festivals: CustomFestivalDto[] = rows.map((row) => toFestivalDto(row, true));

  return (
    <FestivalManager
      year={year}
      initialFestivals={festivals}
      initialTotal={total}
      initialPage={page}
      initialPageSize={pageSize}
      initialTotalPages={totalPages}
      themeColor={settings.themeColor}
      mode="admin"
    />
  );
}
