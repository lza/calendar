"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, FileImage,
  FileText, Flower2, HelpCircle, Printer, RotateCcw, Settings2, Sparkles, CalendarPlus,
} from "lucide-react";
import {
  buildCalendarSvg, buildCalendarYear, getPaperAspect, getWeekLabels, getYearDescription,
  type CalendarConfig, type Orientation, type PaperSize, type WeekStart,
} from "@/lib/calendar";
import { getChinaHolidaySchedule } from "@/lib/china-holidays";
import { calendarSettingsResponseSchema, calendarSettingsSchema, type CalendarBootstrap } from "@/lib/schemas/calendar";
import type { AuthUser } from "@/lib/schemas/auth";
import type { ChinaHolidaySchedule, StatutoryRuleSetData } from "@/lib/holiday-types";

type Props = { initialYear: number; initialConfig: CalendarBootstrap["settings"]; initialFestivals: CalendarBootstrap["festivals"]; initialUser: AuthUser; initialHolidayRuleSets: StatutoryRuleSetData[]; initialHolidaySchedule: ChinaHolidaySchedule | null };
const presets = [
  { name: "海盐蓝", value: "#6486a5" },
  { name: "鼠尾草", value: "#82947b" },
  { name: "陶土红", value: "#b76f5c" },
  { name: "墨绿色", value: "#3f7064" },
  { name: "暮光紫", value: "#8876a8" },
  { name: "炭黑", value: "#424b55" },
];

const defaultConfig = (year: number): CalendarConfig => ({
  year,
  paperSize: "A4",
  orientation: "landscape",
  weekStart: "monday",
  lunarFormat: "short",
  showLunar: true,
  showSolarTerms: true,
  showFestivals: true,
  showChinaHolidays: true,
  showCustomFestivals: true,
  themeColor: "#6486a5",
});

function SelectField({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={checked} className={`switch ${checked ? "switch-on" : ""}`} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </label>
  );
}

export default function CalendarStudio({ initialYear, initialConfig, initialFestivals, initialUser, initialHolidayRuleSets, initialHolidaySchedule }: Props) {
  const router = useRouter();
  const [config, setConfig] = useState<CalendarConfig>(() => ({
    year: initialConfig.year,
    paperSize: initialConfig.paperSize,
    orientation: initialConfig.orientation,
    weekStart: initialConfig.weekStart,
    lunarFormat: initialConfig.lunarFormat,
    showLunar: initialConfig.showLunar,
    showSolarTerms: initialConfig.showSolarTerms,
    showFestivals: initialConfig.showFestivals,
    showChinaHolidays: initialConfig.showChinaHolidays,
    showCustomFestivals: initialConfig.showCustomFestivals,
    themeColor: initialConfig.themeColor,
  }));
  const [festivals] = useState(initialFestivals);
  const [saveStatus, setSaveStatus] = useState<"saving" | "saved" | "error">("saved");
  const [exportFormat, setExportFormat] = useState("svg");
  const [exporting, setExporting] = useState(false);
  const months = useMemo(() => buildCalendarYear(config, festivals, initialHolidayRuleSets, initialHolidaySchedule), [config, festivals, initialHolidayRuleSets, initialHolidaySchedule]);
  const weekLabels = useMemo(() => getWeekLabels(config.weekStart), [config.weekStart]);
  const lunarYear = useMemo(() => getYearDescription(config.year), [config.year]);
  const paper = getPaperAspect(config.paperSize, config.orientation);
  const holidaySchedule = useMemo(() => getChinaHolidaySchedule(config.year, initialHolidaySchedule), [config.year, initialHolidaySchedule]);
  const holidayDataDescription = config.year < 2025
    ? "历史年份的旧版法规与调休表未收录。"
    : holidaySchedule
      ? `${holidaySchedule.documentNo} · 发布于 ${holidaySchedule.publishedAt}`
      : "现行法定节日已识别；当年放假连休与补班表尚未录入。";

  useEffect(() => {
    setConfig((current) => ({ ...current, year: initialYear }));
  }, [initialYear]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      const payload = calendarSettingsSchema.safeParse(config);
      if (!payload.success) {
        setSaveStatus("error");
        return;
      }
      setSaveStatus("saving");
      try {
        const response = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload.data),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Settings save failed");
        const parsed = calendarSettingsResponseSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("Invalid settings response");
        setSaveStatus("saved");
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setSaveStatus("error");
      }
    }, 450);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [config]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      document.documentElement.style.setProperty("--calendar-accent", config.themeColor);
    }
  }, [config.themeColor]);

  const update = <K extends keyof CalendarConfig>(key: K, value: CalendarConfig[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  const changeYear = (year: number) => {
    const safeYear = Math.max(1900, Math.min(2100, year));
    update("year", safeYear);
    router.replace(`/calendar/${safeYear}`, { scroll: false });
  };

  const reset = () => setConfig(defaultConfig(initialYear));

  const downloadSvg = () => {
    const svg = buildCalendarSvg(config, months);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `calendar-${config.year}-${config.paperSize.toLowerCase()}-${config.orientation}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = async () => {
    setExporting(true);
    try {
      const svg = buildCalendarSvg(config, months);
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = image.width * 2;
        canvas.height = image.height * 2;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("当前浏览器不支持 Canvas");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const pngUrl = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = pngUrl;
          anchor.download = `calendar-${config.year}.png`;
          anchor.click();
          URL.revokeObjectURL(pngUrl);
        }, "image/png");
        URL.revokeObjectURL(url);
        setExporting(false);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        setExporting(false);
        alert("图片生成失败，请重试或改用 SVG 导出。");
      };
      image.src = url;
    } catch {
      setExporting(false);
      alert("导出失败，请重试。");
    }
  };

  const exportFile = () => {
    if (exportFormat === "svg") downloadSvg();
    else if (exportFormat === "png") void downloadPng();
    else window.print();
  };

  return (
    <main className="min-h-screen bg-[#f5f6f7] text-[#242a31]">
      <style>{`@page { size: ${config.paperSize} ${config.orientation}; margin: 0; }`}</style>
      <header className="site-header no-print">
        <div className="header-inner">
          <a className="brand" href={`/calendar/${config.year}`} aria-label="雕刻时光首页">
            <span className="brand-icon"><CalendarDays size={19} /></span>
            <span>雕刻时光</span>
            <span className="brand-divider" />
            <span className="brand-subtitle">PRINTABLE CALENDAR</span>
          </a>
          <div className="header-right">
            <span className="header-note"><Sparkles size={14} /> {initialUser.email}</span>
            {initialUser.role === "USER" && <Link className="account-nav-link" href={`/calendar/${config.year}/festivals`}>我的自定义节日</Link>}
            {initialUser.role === "ADMIN" && <Link className="account-nav-link" href="/admin/festivals">公共自定义节日</Link>}
            {initialUser.role === "ADMIN" && <Link className="account-nav-link" href="/admin/holidays">国家节假日管理</Link>}
            <button className="account-nav-link account-logout" type="button" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}>退出登录</button>
            <button className="help-button" type="button" title="使用说明" onClick={() => document.getElementById("help-section")?.scrollIntoView({ behavior: "smooth" })}>
              <HelpCircle size={17} /> <span>使用说明</span>
            </button>
          </div>
        </div>
      </header>

      <div className="page-shell">
        <section className="page-intro no-print">
          <div className="eyebrow"><span /> PERSONALIZE YOUR YEAR</div>
          <h1>把一整年的时间，排成喜欢的样子。</h1>
          <p>自定义纸张、周起始日与农历信息，生成适合打印、张贴和保存的全年日历。</p>
        </section>

        <div className="workspace">
          <aside className="settings-panel no-print">
            <div className="panel-heading">
              <div className="panel-icon"><Settings2 size={18} /></div>
              <div><h2>自定义日历样式</h2><p>调整选项，预览即时更新</p></div>
            </div>

            <div className="settings-section">
              <div className="section-title"><span>01</span> 页面设置</div>
              <div className="field-grid">
                <SelectField label="纸张尺寸" value={config.paperSize} onChange={(v) => update("paperSize", v as PaperSize)}>
                  <option value="A4">A4（210 × 297 mm）</option>
                  <option value="A3">A3（297 × 420 mm）</option>
                  <option value="Letter">Letter（8.5 × 11 in）</option>
                </SelectField>
                <SelectField label="纸张方向" value={config.orientation} onChange={(v) => update("orientation", v as Orientation)}>
                  <option value="landscape">横向</option><option value="portrait">纵向</option>
                </SelectField>
                <SelectField label="年份" value={String(config.year)} onChange={(v) => changeYear(Number(v))}>
                  {Array.from({ length: 201 }, (_, i) => 1900 + i).map((year) => <option key={year} value={year}>{year} 年</option>)}
                </SelectField>
                <SelectField label="每周起始日" value={config.weekStart} onChange={(v) => update("weekStart", v as WeekStart)}>
                  <option value="monday">周一</option><option value="sunday">周日</option>
                </SelectField>
              </div>
            </div>

            <div className="settings-section">
              <div className="section-title"><span>02</span> 日历信息</div>
              <SelectField label="农历格式" value={config.lunarFormat} onChange={(v) => update("lunarFormat", v as CalendarConfig["lunarFormat"])}>
                <option value="short">简洁（初一、十五）</option>
                <option value="full">完整（正月初一）</option>
              </SelectField>
              <div className="toggle-group">
                <Toggle label="显示农历" checked={config.showLunar} onChange={(v) => update("showLunar", v)} />
                <Toggle label="显示节气" checked={config.showSolarTerms} onChange={(v) => update("showSolarTerms", v)} />
                <Toggle label="显示节日" checked={config.showFestivals} onChange={(v) => update("showFestivals", v)} />
                <Toggle label="显示中国法定假期与调休" checked={config.showChinaHolidays} onChange={(v) => update("showChinaHolidays", v)} />
                <Toggle label="显示自定义节日" checked={config.showCustomFestivals} onChange={(v) => update("showCustomFestivals", v)} />
              </div>
              <div className="holiday-data-note">
                <strong>{holidaySchedule ? `${config.year} 年国务院放假安排已载入` : `${config.year} 年度调休表尚未录入`}</strong>
                <span>{holidayDataDescription}</span>
              </div>
            </div>

            <div className="settings-section theme-section">
              <div className="section-title"><span>03</span> 主题颜色</div>
              <div className="theme-swatches">
                {presets.map((preset) => (
                  <button key={preset.value} type="button" className={`swatch ${config.themeColor === preset.value ? "swatch-active" : ""}`} style={{ "--swatch": preset.value } as React.CSSProperties} onClick={() => update("themeColor", preset.value)} aria-label={preset.name} title={preset.name} />
                ))}
                <label className="custom-color" title="自定义颜色">
                  <input type="color" value={config.themeColor} onChange={(event) => update("themeColor", event.target.value)} aria-label="自定义主题颜色" />
                  <span>＋</span>
                </label>
              </div>
              <div className="color-caption"><span className="color-dot" style={{ background: config.themeColor }} /> 当前主题 <code>{config.themeColor.toUpperCase()}</code></div>
            </div>

            <div className="settings-section custom-festival-shortcut">
              {initialUser.role === "USER" ? <Link href={`/calendar/${config.year}/festivals`} className="manage-festivals-link"><CalendarPlus size={15} /> 管理自定义节日 <span>{festivals.length}</span></Link> : <Link href="/admin/festivals" className="manage-festivals-link"><CalendarPlus size={15} /> 管理公共节日 <span>{festivals.length}</span></Link>}
            </div>

            <div className="settings-bottom">
              <button type="button" className="reset-button" onClick={reset}><RotateCcw size={14} /> 恢复默认</button>
              <span>{saveStatus === "saving" ? "正在保存到云端…" : saveStatus === "saved" ? "设置已保存到数据库" : "保存失败，请检查连接"}</span>
            </div>
          </aside>

          <section className="preview-column">
            <div className="preview-toolbar no-print">
              <div className="preview-heading"><div><h2>日历预览</h2><p>{config.paperSize} · {config.orientation === "landscape" ? "横向" : "纵向"} · {config.weekStart === "monday" ? "周一" : "周日"}开始</p></div></div>
              <div className="preview-actions">
                <button type="button" className="icon-action" title="上一年" onClick={() => changeYear(config.year - 1)}><ChevronLeft size={17} /></button>
                <button type="button" className="icon-action" title="下一年" onClick={() => changeYear(config.year + 1)}><ChevronRight size={17} /></button>
              </div>
            </div>

            <div className="paper-stage">
              <article
                className={`paper-sheet ${config.orientation === "portrait" ? "paper-portrait" : "paper-landscape"}`}
                style={{ aspectRatio: `${paper.widthMm} / ${paper.heightMm}`, "--accent": config.themeColor } as React.CSSProperties}
                aria-label={`${config.year}年全年日历预览`}
              >
                <div className="paper-heading">
                  <h2>{config.year}<span>年历</span><small>农历{lunarYear.ganzhi}{lunarYear.zodiac}年</small></h2>
                </div>
                <div className="months-grid">
                  {months.map((monthData) => (
                    <section className="month-card" key={monthData.month}>
                      <h3><span className="month-number">{String(monthData.month).padStart(2, "0")}</span><small className="month-unit">月</small><span className="month-weekday-count">（{monthData.weekdayCount}）</span></h3>
                      <div className="week-grid">
                        {weekLabels.map((label, i) => <span key={`${monthData.month}-week-${i}`} className={`weekday ${i >= 5 ? "weekend" : ""}`}>{label}</span>)}
                      </div>
                      <div className="days-grid" style={{ "--week-count": monthData.weeks.length } as React.CSSProperties}>
                        {monthData.days.map((day, index) => {
                          const showFestival = config.showFestivals && Boolean(day.festival) && day.isCurrentMonth;
                          const showTerm = config.showSolarTerms && Boolean(day.solarTerm) && day.isCurrentMonth;
                          const showChinaHoliday = config.showChinaHolidays && Boolean(day.chinaHolidayName) && day.isCurrentMonth;
                          const showMakeupWork = config.showChinaHolidays && day.chinaHolidayStatus === "makeup-work" && day.isCurrentMonth;
                          const showPartialHoliday = config.showChinaHolidays && Boolean(day.partialHolidayName) && !day.chinaHolidayName && day.isCurrentMonth;
                          const showCustomFestival = config.showCustomFestivals && day.customFestivalNames.length > 0 && day.isCurrentMonth;
                          // Give holiday/event labels priority over lunar text in the compact day cell.
                          const showLunarLabel = config.showLunar && Boolean(day.lunarLabel) && day.isCurrentMonth && !(
                            showFestival || showTerm || showChinaHoliday || showMakeupWork || showPartialHoliday || showCustomFestival
                          );
                          const statusMark = day.chinaHolidayStatus === "statutory" ? "法" : day.chinaHolidayStatus === "adjusted-rest" ? "休" : day.chinaHolidayStatus === "makeup-work" ? "班" : showPartialHoliday ? "特" : "";
                          const eventTitle = [day.chinaHolidayDetail, day.partialHolidayDetail, day.festival, day.solarTerm, ...day.customFestivalNames].filter(Boolean).join(" / ");
                          return (
                            <div key={`${monthData.month}-${index}`} className={`day-cell ${!day.isCurrentMonth ? "outside" : ""} ${day.isWeekend && day.isCurrentMonth ? "weekend" : ""} ${config.showChinaHolidays && day.isCurrentMonth ? `china-${day.chinaHolidayStatus}` : ""} ${(showFestival || showTerm || showChinaHoliday || showMakeupWork || showPartialHoliday || showCustomFestival) ? "has-event" : ""}`} title={eventTitle}>
                              <span className="solar-number">{day.day}</span>
                              {showLunarLabel && <span className="lunar-number">{day.lunarLabel}</span>}
                              {config.showChinaHolidays && statusMark && day.isCurrentMonth && <span className={`holiday-mark holiday-mark-${day.chinaHolidayStatus}`}>{statusMark}</span>}
                              {showChinaHoliday && day.chinaHolidayStatus !== "makeup-work" && <span className="event-label china-holiday-label">{day.chinaHolidayName}</span>}
                              {showMakeupWork && <span className="event-label makeup-work-label">补班</span>}
                              {showPartialHoliday && <span className="event-label partial-holiday-label">{day.partialHolidayName}</span>}
                              {showCustomFestival && <span className="event-label custom-festival-label">{day.customFestivalNames[0]}</span>}
                              {showFestival && !showChinaHoliday && !showMakeupWork && !showPartialHoliday && <span className="event-label festival-label">{day.festival.split(" · ")[0]}</span>}
                              {showTerm && <span className="event-label term-label">{day.solarTerm}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
                <div className="paper-footer">
                  <span>雕刻时光 · 自定义可打印日历</span>
                  {config.showChinaHolidays && <span className="paper-footer-legend"><b>法</b>法定假日 <b>休</b>调休放假 <b>班</b>调休补班 <b>特</b>部分公民假日</span>}
                  {config.showCustomFestivals && festivals.length > 0 && <span className="paper-footer-custom-legend" style={{ color: config.themeColor }}>自定义节日</span>}
                  <span>{config.year} / 01 — 12</span>
                </div>
              </article>
            </div>

            <div className="holiday-legend no-print" aria-label="节假日标识说明">
              <span><i className="legend-dot statutory" /> 法定节假日</span>
              <span><i className="legend-dot adjusted" /> 调休放假</span>
              <span><i className="legend-dot makeup" /> 调休补班</span>
              <span><i className="legend-dot weekend" /> 周末</span>
              <span><i className="legend-dot partial" /> 部分公民假日</span>
              {config.showCustomFestivals && festivals.length > 0 && <span><i className="legend-dot custom" style={{ background: config.themeColor }} /> 自定义节日</span>}
              <small>{config.year < 2025 ? "历史假期规则未录入" : holidaySchedule ? `数据来源：${holidaySchedule.documentNo}` : "年度调休安排尚未录入"}</small>
            </div>

            <div className="export-card no-print">
              <div className="export-copy">
                <div className="export-icon"><Download size={18} /></div>
                <div><h3>保存日历（{config.year}年）</h3><p>选择格式，导出高清文件或打印为 PDF</p></div>
              </div>
              <div className="export-controls">
                <label className="export-select">
                  <select value={exportFormat} onChange={(event) => setExportFormat(event.target.value)}>
                    <option value="svg">SVG 矢量文件</option>
                    <option value="png">PNG 高清图片</option>
                    <option value="pdf">打印 / 保存为 PDF</option>
                  </select><ChevronDown size={15} />
                </label>
                <button type="button" className="primary-button" onClick={exportFile} disabled={exporting}>
                  {exportFormat === "pdf" ? <Printer size={16} /> : exportFormat === "png" ? <FileImage size={16} /> : <FileText size={16} />}
                  {exporting ? "正在生成…" : exportFormat === "pdf" ? "打印日历" : "下载文件"}
                </button>
              </div>
            </div>

            <div className="help-section no-print" id="help-section">
              <div><Flower2 size={17} /><strong>打印小贴士</strong></div>
              <p>建议在打印设置中选择与预览一致的纸张尺寸、100% 或“实际大小”，并关闭浏览器页眉页脚。法定节日依据现行《全国年节及纪念日放假办法》识别；调休放假与补班依据国务院办公厅年度通知录入。选择“打印 / 保存为 PDF”可生成矢量清晰的打印文件。</p>
            </div>
          </section>
        </div>
        <footer className="site-footer no-print"><span>© 2026 雕刻时光</span><span>时间值得被认真安排。</span></footer>
      </div>
    </main>
  );
}
