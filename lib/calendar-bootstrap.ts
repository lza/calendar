import { calendarBootstrapSchema } from "@/lib/schemas/calendar";
import { toFestivalDto } from "@/lib/festival-dto";
import { getCalendarSettingsWithAudit, listVisibleCustomFestivals } from "@/lib/calendar-drizzle";
import type { CalendarAuditActor } from "@/lib/security/calendar-audit";
import type { AuthUser } from "@/lib/schemas/auth";

export async function getCalendarBootstrap(routeYear: number, user: Pick<AuthUser, "id" | "role">, auditActor: CalendarAuditActor) {
  const [settings, visibleFestivals] = await Promise.all([
    getCalendarSettingsWithAudit(user.id, routeYear, undefined, auditActor),
    listVisibleCustomFestivals(user.id, undefined, "calendar.festivals.get", auditActor),
  ]);
  const currentRole = visibleFestivals.role ?? user.role;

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
    festivals: visibleFestivals.items.map((row) => toFestivalDto(
      row,
      currentRole === "ADMIN" || (row.userId === user.id && row.scope === "PERSONAL"),
    )),
  });
}
