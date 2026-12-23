import { prisma } from "@/lib/prisma";
import { calendarBootstrapSchema } from "@/lib/schemas/calendar";
import { toFestivalDto } from "@/lib/festival-dto";
import { listVisibleCustomFestivals, upsertCalendarSettings } from "@/lib/calendar-integrity";
import type { AuthUser } from "@/lib/schemas/auth";

export async function getCalendarBootstrap(routeYear: number, user: Pick<AuthUser, "id" | "role">) {
  const [settings, festivals] = await Promise.all([
    upsertCalendarSettings(prisma, user.id, { year: routeYear }),
    listVisibleCustomFestivals(prisma, user.id, user.role),
  ]);

  return calendarBootstrapSchema.parse({
    settings: {
      year: routeYear,
      paperSize: settings.paperSize,
      orientation: settings.orientation,
      weekStart: settings.weekStart,
      lunarFormat: settings.lunarFormat,
      showLunar: settings.showLunar,
      showSolarTerms: settings.showSolarTerms,
      showFestivals: settings.showFestivals,
      showChinaHolidays: settings.showChinaHolidays,
      showCustomFestivals: settings.showCustomFestivals,
      themeColor: settings.themeColor,
      updatedAt: settings.updatedAt.toISOString(),
    },
    festivals: festivals.map((row) => toFestivalDto(
      row,
      user.role === "ADMIN" || (row.userId === user.id && row.scope === "PERSONAL"),
    )),
  });
}
