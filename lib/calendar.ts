import { Lunar, Solar } from "lunar-javascript";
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

export type CalendarDay = {
  date: Date;
  day: number;
  month: number;
  year: number;
  isCurrentMonth: boolean;
  isWeekend: boolean;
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

function getDayFestival(solar: ReturnType<typeof Solar.fromYmd>, lunar: ReturnType<ReturnType<typeof Solar.fromYmd>["getLunar"]>) {
  const solarFestivals = solar.getFestivals?.() ?? [];
  const lunarFestivals = lunar.getFestivals?.() ?? [];
  const otherFestivals = lunar.getOtherFestivals?.() ?? [];
  return [...solarFestivals, ...lunarFestivals, ...otherFestivals].filter(Boolean).join(" · ");
}

export function buildCalendarYear(config: CalendarConfig, customFestivals: readonly CustomFestivalDto[] = [], holidayRuleSets: StatutoryRuleSetData[] = [], holidaySchedule?: ChinaHolidaySchedule | null): CalendarMonth[] {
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
      const customFestivalNames = customFestivals
        .filter((festival) => festival.startDate <= dateKey && festival.endDate >= dateKey)
        .map((festival) => festival.name);
      // The first/last spillover cells can fall just outside the supported
      // lunar conversion range (for example, January 1900 or January 2101).
      try {
        const solar = solarDate(dayYear, dayMonth, dayNumber);
        const lunar = solar.getLunar();
        // Keep lunar annotations focused on the two key dates in each lunar month.
        lunarLabel = lunar.getDay() === 1 || lunar.getDay() === 15
          ? getLunarLabel(lunar, lunarFormat)
          : "";
        festival = getDayFestival(solar, lunar);
        solarTerm = lunar.getJieQi?.() ?? "";
        const chinaHoliday = getChinaHolidayInfo(date, solar, lunar, { ruleSets: holidayRuleSets, schedule: holidaySchedule });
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
    while (allWeeks.length > 1 && !allWeeks[allWeeks.length - 1].some((day) => day.isCurrentMonth)) {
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
  const margin = width * 0.035;
  const headerHeight = height * 0.09;
  const gap = width * 0.018;
  const rowGap = height * 0.012;
  const cardWidth = (width - margin * 2 - gap * (cols - 1)) / cols;
  const cardHeight = (height - margin * 2 - headerHeight - rowGap * (rows - 1)) / rows;
  const accent = config.themeColor;
  const holidayLabelFontSize = config.orientation === "portrait" ? 10 : 8;
  const weekdays = getWeekLabels(config.weekStart);
  const monthMarkup = months.map((monthData, monthIndex) => {
    const col = monthIndex % cols;
    const row = Math.floor(monthIndex / cols);
    const x = margin + col * (cardWidth + gap);
    const y = margin + headerHeight + row * (cardHeight + rowGap);
    const top = y + 34;
    const dayAreaHeight = cardHeight - 47;
    const weekHeight = dayAreaHeight / monthData.weeks.length;
    const dayWidth = cardWidth / 7;
    const weekdayMarkup = weekdays.map((label, i) => `<text x="${x + (i + 0.5) * dayWidth}" y="${top - 9}" text-anchor="middle" class="weekday">${label}</text>`).join("");
    const cellsMarkup = monthData.weeks.map((week, weekIndex) => week.map((day, dayIndex) => {
      const dx = x + dayIndex * dayWidth;
      const dy = top + weekIndex * weekHeight;
      const isDim = !day.isCurrentMonth;
      const numberColor = !day.isCurrentMonth ? "#c6c9ce" : day.isWeekend ? "#a35c54" : "#20242b";
      const hasVisibleEvent = Boolean(
        (config.showChinaHolidays && (day.chinaHolidayName || day.partialHolidayName || day.chinaHolidayStatus === "makeup-work")) ||
        (config.showFestivals && day.festival) ||
        (config.showSolarTerms && day.solarTerm) ||
        (config.showCustomFestivals && day.customFestivalNames.length)
      ) && day.isCurrentMonth;
      const luna = config.showLunar && !hasVisibleEvent ? `<text x="${dx + dayWidth / 2}" y="${dy + 21}" text-anchor="middle" class="lunar" fill="${isDim ? "#cdd0d5" : "#8a9099"}">${escapeXml(day.lunarLabel)}</text>` : "";
      const showPartialHoliday = config.showChinaHolidays && day.partialHolidayName && !day.chinaHolidayName && day.isCurrentMonth;
      const hasHolidayMark = ["statutory", "adjusted-rest", "makeup-work"].includes(day.chinaHolidayStatus) || Boolean(showPartialHoliday);
      const holidayMarkLabel = day.chinaHolidayStatus === "statutory" ? "法" : day.chinaHolidayStatus === "adjusted-rest" ? "休" : day.chinaHolidayStatus === "makeup-work" ? "班" : "特";
      const holidayMark = config.showChinaHolidays && day.isCurrentMonth && hasHolidayMark ? `<text x="${dx + dayWidth - 2}" y="${dy + 10}" text-anchor="end" class="holiday-mark ${day.chinaHolidayStatus}">${holidayMarkLabel}</text>` : "";
      const holidayText = config.showChinaHolidays && day.chinaHolidayName && day.isCurrentMonth && day.chinaHolidayStatus !== "makeup-work" ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 10}" text-anchor="middle" class="china-holiday">${escapeXml(day.chinaHolidayName.slice(0, 5))}</text>` : "";
      const partialText = showPartialHoliday ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 12}" text-anchor="middle" class="partial-holiday">${escapeXml(day.partialHolidayName.slice(0, 5))}</text>` : "";
      const makeupText = config.showChinaHolidays && day.chinaHolidayStatus === "makeup-work" && day.isCurrentMonth ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 12}" text-anchor="middle" class="makeup">补班</text>` : "";
      const festival = config.showFestivals && day.festival && day.isCurrentMonth && !holidayText && !makeupText && !partialText ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 12}" text-anchor="middle" class="festival">${escapeXml(day.festival.split(" · ")[0].slice(0, 5))}</text>` : "";
      const customFestival = config.showCustomFestivals && day.customFestivalNames.length && day.isCurrentMonth ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 3}" text-anchor="middle" class="custom-festival">${escapeXml(day.customFestivalNames[0].slice(0, 5))}</text>` : "";
      const term = config.showSolarTerms && day.solarTerm && day.isCurrentMonth ? `<text x="${dx + dayWidth / 2}" y="${dy + weekHeight - 4}" text-anchor="middle" class="term">${escapeXml(day.solarTerm)}</text>` : "";
      return `<g><text x="${dx + dayWidth / 2}" y="${dy + 11}" text-anchor="middle" class="date" fill="${numberColor}">${day.day}</text>${holidayMark}${luna}${holidayText}${makeupText}${partialText}${festival}${customFestival}${term}</g>`;
    }).join("")).join("");
    const separators = Array.from({ length: monthData.weeks.length - 1 }, (_, i) => `<line x1="${x}" x2="${x + cardWidth}" y1="${top + (i + 1) * weekHeight}" y2="${top + (i + 1) * weekHeight}" stroke="#eceef1" stroke-width="1"/>`).join("");
    return `<g><text x="${x}" y="${y + 22}" class="month-title"><tspan>${String(monthData.month).padStart(2, "0")}月</tspan><tspan class="month-workday-count">（${monthData.weekdayCount}）</tspan></text><line x1="${x}" x2="${x + cardWidth}" y1="${y + 31}" y2="${y + 31}" stroke="${accent}" stroke-width="2"/>${weekdayMarkup}${separators}${cellsMarkup}</g>`;
  }).join("");
  const legend = config.showChinaHolidays ? `<text x="${margin}" y="${height - 12}" class="footer">图例：法=法定节假日　休=调休放假　班=调休补班　特=部分公民假日</text>` : "";
  const yearDescription = getYearDescription(config.year);
  const lunarYearLabel = `农历${yearDescription.ganzhi}${yearDescription.zodiac}年`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><style>.title{font:700 42px sans-serif;fill:#20242b}.lunar-year-title{font:500 21px sans-serif;fill:#7f8992}.footer{font:400 11px sans-serif;fill:#9098a0}.month-title{font:700 22px sans-serif;fill:#262b33}.month-workday-count{font:400 10px sans-serif;fill:#8f98a1}.weekday{font:600 12px sans-serif;fill:#8e949d}.date{font:600 11px sans-serif}.lunar{font:400 8px sans-serif}.festival{font:600 ${holidayLabelFontSize}px sans-serif;fill:#b45e55}.china-holiday{font:600 ${holidayLabelFontSize}px sans-serif;fill:#b45e55}.partial-holiday{font:600 ${holidayLabelFontSize}px sans-serif;fill:#8a7b62}.custom-festival{font:600 ${holidayLabelFontSize}px sans-serif;fill:${accent}}.makeup{font:600 ${holidayLabelFontSize}px sans-serif;fill:#557e6a}.holiday-mark{font:800 ${holidayLabelFontSize}px sans-serif}.holiday-mark.statutory{fill:#b45e55}.holiday-mark.adjusted-rest{fill:#bf8a55}.holiday-mark.makeup-work{fill:#557e6a}.term{font:600 ${holidayLabelFontSize}px sans-serif;fill:#9a783e}</style><text x="${width / 2}" y="${margin + 48}" text-anchor="middle" class="title"><tspan>${config.year} 年历</tspan><tspan class="lunar-year-title">　${escapeXml(lunarYearLabel)}</tspan></text><line x1="${margin}" x2="${width - margin}" y1="${margin + 64}" y2="${margin + 64}" stroke="#e8eaed"/>${monthMarkup}${legend}</svg>`;
}
