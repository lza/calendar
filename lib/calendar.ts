import { Solar } from "lunar-javascript";
import { getChinaHolidayInfo, type ChinaHolidayStatus } from "@/lib/china-holidays";
import type { CustomFestivalDto } from "@/lib/schemas/calendar";
import type { ChinaHolidaySchedule, StatutoryRuleSetData } from "@/lib/holiday-types";

export type PaperSize = "A4" | "A3" | "Letter";
export type Orientation = "landscape" | "portrait";
export type WeekStart = "monday" | "sunday";
export type LunarFormat = "short" | "full";

export type CalendarConfig = {
  year: number;
  paperSize: PaperSize;
  orientation: Orientation;
  weekStart: WeekStart;
  lunarFormat: LunarFormat;
  showLunar: boolean;
  showSolarTerms: boolean;
  showFestivals: boolean;
  showChinaHolidays: boolean;
  showCustomFestivals: boolean;
  themeColor: string;
};

export type ChinaFestivalRule = { key: string; name: string; dateRule: { type: "solar-fixed"; month: number; day: number; offsetDays: number; durationDays: number } | { type: "lunar-fixed"; month: number; day: number; offsetDays: number; durationDays: number; includeLeapMonth?: boolean } | { type: "lunar-last-day"; month: number; offsetDays: number; durationDays: number } | { type: "solar-term"; term: string; offsetDays: number; durationDays: number } };

export type CalendarDay = {
  date: Date;
  day: number;
  month: number;
  year: number;
  isCurrentMonth: boolean;
  isWeekend: boolean;
  holidayPeriodIndex: number | null;
  lunarLabel: string;
  festival: string;
  solarTerm: string;
  chinaHolidayStatus: ChinaHolidayStatus;
  chinaHolidayName: string;
  chinaHolidayDetail: string;
  partialHolidayName: string;
  partialHolidayDetail: string;
  customFestivalNames: string[];
};

export type CalendarMonth = {
  month: number;
  days: CalendarDay[];
  weeks: CalendarDay[][];
  /** Count of Monday-Friday dates in this month; holiday and makeup-work rules are intentionally ignored. */
  weekdayCount: number;
};

const chineseMonths = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const chineseDays = ["初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十", "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十", "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"];

function solarDate(year: number, month: number, day: number) {
  return Solar.fromYmd(year, month, day);
}

function getLunarLabel(lunar: ReturnType<ReturnType<typeof Solar.fromYmd>["getLunar"]>, format: LunarFormat) {
  const lunarMonth = Math.abs(lunar.getMonth());
  const monthName = chineseMonths[lunarMonth - 1] ?? `${lunarMonth}月`;
  const dayName = chineseDays[lunar.getDay() - 1] ?? `${lunar.getDay()}`;
  const isLeap = lunar.getMonth() < 0;
  const monthPrefix = `${isLeap ? "闰" : ""}${monthName}`;
  if (format === "full") return `${monthPrefix}${dayName}`;
  return lunar.getDay() === 1 ? monthPrefix : dayName;
}

function getDayFestival(date: Date, rules: readonly ChinaFestivalRule[]) {
  const names = rules.filter(({ dateRule }) => {
    for (let dayOffset = 0; dayOffset < dateRule.durationDays; dayOffset += 1) {
      const candidateDate = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() - dateRule.offsetDays - dayOffset,
      );
      const candidate = Solar.fromYmd(
        candidateDate.getFullYear(),
        candidateDate.getMonth() + 1,
        candidateDate.getDate(),
      );
      const candidateLunar = candidate.getLunar();
      if (dateRule.type === "solar-fixed" && candidateDate.getMonth() + 1 === dateRule.month && candidateDate.getDate() === dateRule.day) return true;
      if (dateRule.type === "lunar-fixed" && Math.abs(candidateLunar.getMonth()) === dateRule.month && candidateLunar.getDay() === dateRule.day && (dateRule.includeLeapMonth || candidateLunar.getMonth() > 0)) return true;
      if (dateRule.type === "lunar-last-day") {
        const nextDate = new Date(candidateDate.getFullYear(), candidateDate.getMonth(), candidateDate.getDate() + 1);
        const nextLunar = Solar.fromYmd(nextDate.getFullYear(), nextDate.getMonth() + 1, nextDate.getDate()).getLunar();
        if (Math.abs(candidateLunar.getMonth()) === dateRule.month && nextLunar.getDay() === 1) return true;
      }
      if (dateRule.type === "solar-term" && candidateLunar.getJieQi?.() === dateRule.term) return true;
    }
    return false;
  }).map(({ name }) => name);
  return [...new Set(names)].join(" · ");
}

export function buildCalendarYear(config: CalendarConfig, customFestivals: readonly CustomFestivalDto[] = [], holidayRuleSets: StatutoryRuleSetData[] = [], holidaySchedule?: ChinaHolidaySchedule | null, chinaFestivals: readonly ChinaFestivalRule[] = []): CalendarMonth[] {
  const { year, weekStart, lunarFormat } = config;
  const startOffset = weekStart === "monday" ? 1 : 0;
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const firstWeekday = new Date(year, index, 1).getDay();
    const leading = (firstWeekday - startOffset + 7) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();
    // Keep every month on a six-week grid so all 12 monthly tables share identical row heights.
    const totalCells = 42;
    const cells: CalendarDay[] = Array.from({ length: totalCells }, (_, cellIndex) => {
      const date = new Date(year, index, 1 - leading + cellIndex);
      const dayYear = date.getFullYear();
      const dayMonth = date.getMonth() + 1;
      const dayNumber = date.getDate();
      const weekDay = date.getDay();
      let lunarLabel = "";
      let festival = "";
      let solarTerm = "";
      let chinaHolidayStatus: ChinaHolidayStatus = weekDay === 0 || weekDay === 6 ? "weekend" : "workday";
      let chinaHolidayName = "";
      let chinaHolidayDetail = chinaHolidayStatus === "weekend" ? "周末休息" : "工作日";
      let partialHolidayName = "";
      let partialHolidayDetail = "";
      const dateKey = `${dayYear}-${String(dayMonth).padStart(2, "0")}-${String(dayNumber).padStart(2, "0")}`;
      const matchingHolidayPeriodIndex = holidaySchedule?.holidayPeriods.findIndex(
        (period) => period.startDate <= dateKey && dateKey <= period.endDate,
      ) ?? -1;
      const holidayPeriodIndex = matchingHolidayPeriodIndex >= 0 ? matchingHolidayPeriodIndex : null;
      const customFestivalNames = customFestivals
        .filter((festival) => festival.startDate <= dateKey && festival.endDate >= dateKey)
        .map((festival) => festival.name);
      // The first/last spillover cells can fall just outside the supported
      // lunar conversion range (for example, January 1900 or January 2101).
      try {
        const solar = solarDate(dayYear, dayMonth, dayNumber);
        const lunar = solar.getLunar();
        // Show the lunar date for every day.
        lunarLabel = getLunarLabel(lunar, lunarFormat);
        festival = getDayFestival(date, chinaFestivals);
        solarTerm = lunar.getJieQi?.() ?? "";
        const chinaHoliday = getChinaHolidayInfo(date, solar, lunar, {
          ruleSets: holidayRuleSets,
          ...(holidaySchedule !== undefined ? { schedule: holidaySchedule } : {}),
        });
        chinaHolidayStatus = chinaHoliday.status;
        chinaHolidayName = chinaHoliday.name;
        chinaHolidayDetail = chinaHoliday.detail;
        partialHolidayName = chinaHoliday.partialHolidayName;
        partialHolidayDetail = chinaHoliday.partialHolidayDetail;
      } catch {
        // Keep the Gregorian date visible when lunar data is unavailable.
      }
      return {
        date,
        day: dayNumber,
        month: dayMonth,
        year: dayYear,
        isCurrentMonth: dayMonth === month,
        isWeekend: weekDay === 0 || weekDay === 6,
        holidayPeriodIndex,
        lunarLabel,
        festival,
        solarTerm,
        chinaHolidayStatus,
        chinaHolidayName,
        chinaHolidayDetail,
        partialHolidayName,
        partialHolidayDetail,
        customFestivalNames,
      };
    });
    const allWeeks: CalendarDay[][] = [];
    for (let i = 0; i < cells.length; i += 7) allWeeks.push(cells.slice(i, i + 7));
    // Drop trailing weeks that contain no dates from this month; keep spillover
    // dates in the final visible week so the weekday columns remain aligned.
    while (allWeeks.length > 1) {
      const lastWeek = allWeeks.at(-1);
      if (lastWeek?.some((day) => day.isCurrentMonth)) break;
      allWeeks.pop();
    }
    const weeks = allWeeks;
    const days = weeks.flat();
    const weekdayCount = cells.filter((day) => day.isCurrentMonth && !day.isWeekend).length;
    return { month, days, weeks, weekdayCount };
  });
}

export function getYearDescription(year: number) {
  const lunar = solarDate(year, 6, 1).getLunar();
  const ganzhi = lunar.getYearInGanZhi?.() ?? "农历年";
  const zodiac = lunar.getYearShengXiao?.() ?? "";
  const totalDays = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  return { ganzhi, zodiac, totalDays };
}

export function getWeekLabels(weekStart: WeekStart) {
  const labels = ["日", "一", "二", "三", "四", "五", "六"];
  return weekStart === "monday" ? [...labels.slice(1), labels[0]] : labels;
}

export function getPaperAspect(size: PaperSize, orientation: Orientation) {
  const dimensions = {
    A4: [210, 297],
    A3: [297, 420],
    Letter: [215.9, 279.4],
  } as const;
  const [shortSide, longSide] = dimensions[size];
  return orientation === "landscape"
    ? { widthMm: longSide, heightMm: shortSide }
    : { widthMm: shortSide, heightMm: longSide };
}

function escapeXml(value: string) {
  return value.replace(/[<>&'\"]/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;",
  })[char] ?? char);
}

export function buildCalendarSvg(config: CalendarConfig, months: CalendarMonth[]) {
  const { widthMm, heightMm } = getPaperAspect(config.paperSize, config.orientation);
  const width = 1600;
  const height = Math.round(width * heightMm / widthMm);
  const cols = config.orientation === "landscape" ? 4 : 3;
  const rows = config.orientation === "landscape" ? 3 : 4;
  const margin = width * 0.025;
  const headerHeight = height * 0.065;
  const gap = width * 0.018;
  const rowGap = height * 0.012;
  const cardWidth = (width - margin * 2 - gap * (cols - 1)) / cols;
  const cardHeight = (height - margin * 2 - headerHeight - rowGap * (rows - 1)) / rows;
  const accent = config.themeColor;
  const holidayLabelFontSize = config.orientation === "portrait" ? 8 : 5.5;
  const weekdays = getWeekLabels(config.weekStart);
  const monthMarkup = months.map((monthData, monthIndex) => {
    const col = monthIndex % cols;
    const row = Math.floor(monthIndex / cols);
    const x = margin + col * (cardWidth + gap);
    const y = margin + headerHeight + row * (cardHeight + rowGap);
    const top = y + 29;
    const dayAreaHeight = cardHeight - 42;
    const weekHeight = dayAreaHeight / monthData.weeks.length;
    const dayWidth = cardWidth / 7;
    const weekdayMarkup = weekdays.map((label, i) => { const weekend = label === "六" || label === "日"; const cellX = x + i * dayWidth; return `<g>${weekend ? `<rect x="${cellX}" y="${top - 22}" width="${dayWidth}" height="17" rx="1" fill="#ededed"/>` : ""}<text x="${cellX + dayWidth / 2}" y="${top - 9}" text-anchor="middle" class="weekday ${weekend ? "weekend" : ""}">${label}</text></g>`; }).join("");
    const cellsMarkup = monthData.weeks.map((week, weekIndex) => week.map((day, dayIndex) => {
      const dx = x + dayIndex * dayWidth;
      const dy = top + weekIndex * weekHeight;
      const numberColor = !day.isCurrentMonth ? "#c6c9ce" : "#20242b";
      const holidayPeriodColors = ["#fff3ed", "#fff7e8", "#eef6f1", "#eef3fb", "#f5effa", "#fdf0f5"];
      const holidayPeriodBackground = day.isCurrentMonth && day.holidayPeriodIndex !== null
        ? `<rect x="${dx}" y="${dy}" width="${dayWidth}" height="${weekHeight}" rx="1" fill="${holidayPeriodColors[day.holidayPeriodIndex % holidayPeriodColors.length]}"/>`
        : "";
      const holidayMark = config.showChinaHolidays && day.isCurrentMonth
        ? day.chinaHolidayStatus === "statutory" ? "法"
          : day.chinaHolidayStatus === "adjusted-rest" ? "休"
          : day.chinaHolidayStatus === "makeup-work" ? "班"
          : day.partialHolidayName ? "特" : ""
        : "";
      const chinaHolidayDisplayName = day.chinaHolidayStatus === "makeup-work" ? "补班" : day.chinaHolidayName;
      const eventRows = [
        ...(config.showSolarTerms && day.isCurrentMonth && day.solarTerm
          ? [{ className: "term", text: day.solarTerm }]
          : []),
        ...(config.showFestivals && day.isCurrentMonth && day.festival
          ? day.festival.split(/\\s*·\\s*/).filter(Boolean).map((text) => ({ className: "festival", text }))
          : []),
        ...(config.showChinaHolidays && day.isCurrentMonth
          ? [chinaHolidayDisplayName, day.partialHolidayName].filter(Boolean).map((text) => ({ className: "china-holiday", text }))
          : []),
        ...(config.showCustomFestivals && day.isCurrentMonth
          ? day.customFestivalNames.filter(Boolean).map((text) => ({ className: "custom-festival", text }))
          : []),
      ];
      const seenEventNames = new Set<string>();
      const uniqueEventRows = eventRows.filter((row) => {
        const name = row.text.trim();
        if (!name || seenEventNames.has(name)) return false;
        seenEventNames.add(name);
        return true;
      });
      const infoRows = [
        ...(config.showLunar && day.isCurrentMonth && day.lunarLabel && uniqueEventRows.length === 0
          ? [{ className: "lunar", text: day.lunarLabel }]
          : []),
        ...uniqueEventRows,
      ];
      const lineHeight = infoRows.length > 1
        ? Math.max(4.2, Math.min(7.5, (weekHeight - 18) / (infoRows.length - 1)))
        : 7.5;
      const infoMarkup = infoRows.map((row, rowIndex) =>
        `<text x="${dx + dayWidth / 2}" y="${dy + 17 + rowIndex * lineHeight}" text-anchor="middle" class="${row.className}">${escapeXml(row.text.slice(0, 7))}</text>`
      ).join("");
      const markMarkup = holidayMark
        ? `<text x="${dx + dayWidth - 2}" y="${dy + 5}" text-anchor="end" class="holiday-mark holiday-mark-${day.chinaHolidayStatus}">${holidayMark}</text>`
        : "";
      return `<g>${holidayPeriodBackground}<text x="${dx + dayWidth / 2}" y="${dy + 10}" text-anchor="middle" class="date" fill="${numberColor}">${day.day}</text>${markMarkup}${infoMarkup}</g>`;
    }).join("")).join("");
    const separators = Array.from({ length: monthData.weeks.length - 1 }, (_, i) => `<line x1="${x}" x2="${x + cardWidth}" y1="${top + (i + 1) * weekHeight}" y2="${top + (i + 1) * weekHeight}" stroke="#eceef1" stroke-width="1"/>`).join("");
    return `<g><text x="${x}" y="${y + 19}" class="month-title"><tspan>${String(monthData.month).padStart(2, "0")}月</tspan><tspan class="month-workday-count">（${monthData.weekdayCount}）</tspan></text><line x1="${x}" x2="${x + cardWidth}" y1="${y + 27}" y2="${y + 27}" stroke="${accent}" stroke-width="2"/>${weekdayMarkup}${separators}${cellsMarkup}</g>`;
  }).join("");
  const legend = "";
  const yearDescription = getYearDescription(config.year);
  const lunarYearLabel = `农历${yearDescription.ganzhi}${yearDescription.zodiac}年`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><style>.title{font:700 32px "Noto Sans SC",sans-serif;fill:#20242b}.lunar-year-title{font:500 21px "Noto Sans SC",sans-serif;fill:#7f8992}.footer{font:400 11px "Noto Sans SC",sans-serif;fill:#9098a0}.month-title{font:700 22px "Noto Sans SC",sans-serif;fill:#262b33}.month-workday-count{font:400 10px "Noto Sans SC",sans-serif;fill:#8f98a1}.weekday{font:600 12px "Noto Sans SC",sans-serif;fill:#8e949d}.weekday.weekend{fill:#555}.date{font:600 11px "Noto Sans SC",sans-serif}.lunar{font:400 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif}.festival{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:#b45e55}.china-holiday{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:#b45e55}.partial-holiday{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:#8a7b62}.custom-festival{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:${accent}}.makeup{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:#557e6a}.holiday-mark{font:800 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif}.holiday-mark.statutory{fill:#b45e55}.holiday-mark.adjusted-rest{fill:#bf8a55}.holiday-mark.makeup-work{fill:#557e6a}.term{font:600 ${holidayLabelFontSize}px "Noto Sans SC",sans-serif;fill:#9a783e}</style><text x="${width / 2}" y="${margin + 39}" text-anchor="middle" class="title"><tspan>${config.year} 年历</tspan><tspan class="lunar-year-title">　${escapeXml(lunarYearLabel)}</tspan></text><line x1="${margin}" x2="${width - margin}" y1="${margin + 51}" y2="${margin + 51}" stroke="#e8eaed"/>${monthMarkup}${legend}</svg>`;
}
