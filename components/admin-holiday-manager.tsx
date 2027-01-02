"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck2, Download, ExternalLink, Eye, FileUp, FileText, Power, ShieldCheck, Trash2, UploadCloud, X } from "lucide-react";
import { parse as parseYaml } from "yaml";
import {
  annualScheduleDocumentSchema,
  annualScheduleImportResponseSchema,
  statutoryRuleImportResponseSchema,
  statutoryRulesDocumentSchema,
  yamlImportRequestSchema,
} from "@/lib/schemas/holiday-import";

type ImportKind = "rules" | "schedule";
type RuleDetail = {
  kind: "rules"; country: string; schemaVersion: number;
  legalBasis: { authority: string; documentNo: string; issuedAt: string; effectiveFrom: string; effectiveTo?: string | undefined; sourceUrl: string };
  rules: Array<{ id: string; name: string; scope: "all-citizens" | "partial-citizens"; beneficiary?: string | undefined; durationMinutes: 240 | 480; dateRule: { type: "solar-fixed" | "lunar-fixed" | "solar-term"; month?: number; day?: number; term?: string; offsetDays: number; durationDays: number; includeLeapMonth?: boolean | undefined } }>;
  sourceYaml: string;
};
type ScheduleDetail = {
  kind: "schedule"; country: string; schemaVersion: number; year: number;
  notice: { authority: string; documentNo: string; issuedAt: string; sourceUrl: string };
  holidayPeriods: Array<{ name: string; startDate: string; endDate: string }>;
  makeupWorkdays: string[]; sourceYaml: string;
};
type HistoryItem = { id: string; title: string; version: string; importedAt: string; isActive: boolean; detail: string; details: RuleDetail | ScheduleDetail };
type Props = { ruleHistory: HistoryItem[]; scheduleHistory: HistoryItem[] };

function formatDateRule(rule: RuleDetail["rules"][number]["dateRule"]) {
  const date = rule.type === "solar-fixed" ? `公历 ${rule.month}月${rule.day}日`
    : rule.type === "lunar-fixed" ? `农历 ${rule.month}月${rule.day}日${rule.includeLeapMonth ? "（含闰月）" : ""}`
    : `节气：${rule.term}`;
  const offset = rule.offsetDays === 0 ? "当天" : rule.offsetDays > 0 ? `之后 ${rule.offsetDays} 天` : `之前 ${Math.abs(rule.offsetDays)} 天`;
  return `${date} · ${offset}起 · 连续 ${rule.durationDays} 天`;
}

function HistoryDetailModal({ item, onClose }: { item: HistoryItem; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return (
    <div className="admin-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="admin-detail-modal" role="dialog" aria-modal="true" aria-labelledby="admin-detail-title">
        <header className="admin-detail-header">
          <div><span className="admin-detail-eyebrow">{item.details.kind === "rules" ? "STATUTORY HOLIDAY RULESET" : "ANNUAL HOLIDAY SCHEDULE"}</span><h2 id="admin-detail-title">{item.title}</h2><p>版本 {item.version} · {item.isActive ? "当前生效" : "历史版本"}</p></div>
          <button type="button" className="admin-detail-close" onClick={onClose} aria-label="关闭详情"><X size={18} /></button>
        </header>
        <div className="admin-detail-content">
          <div className="admin-detail-meta">
            <div><span>国家/地区</span><strong>{item.details.country}</strong></div>
            <div><span>数据结构版本</span><strong>{item.details.schemaVersion}</strong></div>
            <div><span>入库时间</span><strong>{new Date(item.importedAt).toLocaleString("zh-CN", { hour12: false })}</strong></div>
          </div>
          {item.details.kind === "rules" ? <>
            <section className="admin-detail-section"><h3>法规依据与适用期限</h3><div className="admin-detail-meta">
              <div><span>发布机关</span><strong>{item.details.legalBasis.authority}</strong></div>
              <div><span>文件编号</span><strong>{item.details.legalBasis.documentNo}</strong></div>
              <div><span>发布日期</span><strong>{item.details.legalBasis.issuedAt}</strong></div>
              <div><span>生效日期</span><strong>{item.details.legalBasis.effectiveFrom}</strong></div>
              <div><span>失效日期</span><strong>{item.details.legalBasis.effectiveTo || "未设置"}</strong></div>
            </div><a className="admin-detail-source" href={item.details.legalBasis.sourceUrl} target="_blank" rel="noreferrer">查看法规来源 <ExternalLink size={13} /></a></section>
            <section className="admin-detail-section"><h3>规则明细 <span>{item.details.rules.length} 条</span></h3><div className="admin-detail-rule-list">
              {item.details.rules.map((rule) => <article className="admin-detail-rule" key={rule.id}>
                <div className="admin-detail-rule-title"><strong>{rule.name}</strong><span>{rule.scope === "all-citizens" ? "全体公民" : "部分公民"}</span></div>
                <p>{rule.scope === "partial-citizens" ? `适用对象：${rule.beneficiary || "未注明"} · ` : ""}法定时长：{rule.durationMinutes / 60} 小时</p>
                <small>{formatDateRule(rule.dateRule)}</small>
              </article>)}
            </div></section>
          </> : <>
            <section className="admin-detail-section"><h3>通知信息</h3><div className="admin-detail-meta">
              <div><span>年度</span><strong>{item.details.year} 年</strong></div>
              <div><span>发布机关</span><strong>{item.details.notice.authority}</strong></div>
              <div><span>文件编号</span><strong>{item.details.notice.documentNo}</strong></div>
              <div><span>发布日期</span><strong>{item.details.notice.issuedAt}</strong></div>
            </div><a className="admin-detail-source" href={item.details.notice.sourceUrl} target="_blank" rel="noreferrer">查看通知来源 <ExternalLink size={13} /></a></section>
            <section className="admin-detail-section"><h3>放假区间 <span>{item.details.holidayPeriods.length} 个</span></h3><div className="admin-detail-period-list">
              {item.details.holidayPeriods.map((period, index) => <div className="admin-detail-period" key={`${period.name}-${period.startDate}-${index}`}><strong>{period.name}</strong><span>{period.startDate} 至 {period.endDate}</span></div>)}
            </div></section>
            <section className="admin-detail-section"><h3>调休补班日期 <span>{item.details.makeupWorkdays.length} 天</span></h3>
              {item.details.makeupWorkdays.length ? <div className="admin-detail-date-list">{item.details.makeupWorkdays.map((date) => <span key={date}>{date}</span>)}</div> : <p className="admin-detail-muted">该版本未设置补班日期</p>}
            </section>
          </>}
          <details className="admin-detail-yaml"><summary>查看原始 YAML 数据</summary><pre>{item.details.sourceYaml}</pre></details>
        </div>
        <footer className="admin-detail-footer"><span>只读详情 · 不会修改已入库版本</span><button type="button" onClick={onClose}>关闭</button></footer>
      </section>
    </div>
  );
}

function ImportCard({ kind, title, description, endpoint, sampleHref, sampleName }: {
  kind: ImportKind; title: string; description: string; endpoint: string; sampleHref: string; sampleName: string;
}) {
  const router = useRouter();
  const [yamlText, setYamlText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const readFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 250_000) { setError(true); setMessage("文件不能超过250KB"); return; }
    setYamlText(await file.text());
    setFileName(file.name);
    setMessage("");
    setError(false);
  };

  const importFile = async () => {
    setMessage(""); setError(false);
    const requestData = yamlImportRequestSchema.safeParse({ yamlText });
    if (!requestData.success) { setError(true); setMessage(requestData.error.issues[0]?.message ?? "YAML 文本不合法"); return; }
    let parsedYaml: unknown;
    try { parsedYaml = parseYaml(requestData.data.yamlText, { uniqueKeys: true, maxAliasCount: 0 }); }
    catch (caught) { setError(true); setMessage(caught instanceof Error ? `YAML 语法错误：${caught.message}` : "YAML 语法错误"); return; }
    const documentCheck = kind === "rules"
      ? statutoryRulesDocumentSchema.safeParse(parsedYaml)
      : annualScheduleDocumentSchema.safeParse(parsedYaml);
    if (!documentCheck.success) {
      const issue = documentCheck.error.issues[0];
      setError(true);
      setMessage(issue ? `${issue.path.join(".") || "文档"}：${issue.message}` : "YAML 内容未通过标准校验");
      return;
    }
    const confirmed = window.confirm(`确认导入${title}？前端和服务端均已通过标准校验，系统将把该版本发布为当前生效版本。`);
    if (!confirmed) return;
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestData.data),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const reason = typeof payload === "object" && payload !== null && "message" in payload ? String(payload.message) : "导入失败";
        throw new Error(reason);
      }
      if (kind === "rules") {
        const details = statutoryRuleImportResponseSchema.safeParse(payload);
        if (!details.success) throw new Error("服务器导入结果格式不正确");
        setMessage(`导入成功：版本 ${details.data.version}，已载入 ${details.data.count} 条节日规则。`);
      } else {
        const details = annualScheduleImportResponseSchema.safeParse(payload);
        if (!details.success) throw new Error("服务器导入结果格式不正确");
        setMessage(`导入成功：${details.data.year} 年，${details.data.holidayCount} 个放假区间、${details.data.makeupCount} 个补班日期。`);
      }
      setError(false);
      router.refresh();
    } catch (caught) {
      setError(true);
      setMessage(caught instanceof Error ? caught.message : "导入失败，请检查文件格式");
    } finally { setBusy(false); }
  };

  return (
    <section className="admin-import-card">
      <div className="admin-import-heading">
        <div className="admin-icon"><FileText size={19} /></div>
        <div><h2>{title}</h2><p>{description}</p></div>
      </div>
      <div className="admin-sample-row">
        <a href={sampleHref} download={sampleName}>下载标准 YAML 示例</a>
        <span>支持 .yaml / .yml / .txt，最大 250KB</span>
      </div>
      <label className="admin-file-picker">
        <FileUp size={17} /> {fileName || "选择本地配置文件"}
        <input type="file" accept=".yaml,.yml,.txt,text/plain" onChange={(event) => void readFile(event.target.files?.[0])} />
      </label>
      {message && <p className={`manager-message ${error ? "error-message" : "success-message"}`}>{message}</p>}
      <div className="admin-import-actions">
        <span>导入前会校验结构、字段、日期及版本信息</span>
        <button className="manager-primary-button admin-import-submit" type="button" disabled={busy || !yamlText.trim()} aria-busy={busy} onClick={() => void importFile()}><UploadCloud size={15} />{busy ? "正在校验并导入…" : "校验并导入"}</button>
      </div>
    </section>
  );
}

function HistoryList({ title, items, onView, onToggle, onDelete, onExport, busyId }: {
  title: string;
  items: HistoryItem[];
  onView: (item: HistoryItem) => void;
  onToggle: (item: HistoryItem) => void;
  onDelete: (item: HistoryItem) => void;
  onExport: (item: HistoryItem) => void;
  busyId: string | null;
}) {
  return (
    <section className="admin-history-card">
      <div className="manager-list-heading"><div><h2>{title}</h2><p>支持启用/禁用、删除及 YAML 导出</p></div><span>{items.length}</span></div>
      {items.length === 0 ? <div className="admin-empty">暂无导入记录</div> : <div className="admin-history-list">
        {items.map((item) => <article className="admin-history-item" key={item.id}>
          <div className="admin-history-main"><strong>{item.title}</strong><small>{item.detail} · 版本 {item.version}</small><small>导入时间：{new Date(item.importedAt).toLocaleString("zh-CN", { hour12: false })}</small></div>
          <div className="admin-history-actions">
            <span className={`admin-state ${item.isActive ? "active" : "inactive"}`}>{item.isActive ? "当前生效" : "已禁用"}</span>
            <button type="button" className="admin-history-view" onClick={() => onView(item)}><Eye size={13} />详情</button>
            <button type="button" className="admin-history-view" onClick={() => onExport(item)}><Download size={13} />导出</button>
            <button type="button" className="admin-history-view" onClick={() => onToggle(item)} disabled={busyId === item.id}><Power size={13} />{item.isActive ? "禁用" : "启用"}</button>
            <button type="button" className="admin-history-view" onClick={() => onDelete(item)} disabled={busyId === item.id}><Trash2 size={13} />删除</button>
          </div>
        </article>)}
      </div>}
    </section>
  );
}

export default function AdminHolidayManager({ ruleHistory, scheduleHistory }: Props) {
  const router = useRouter();
  const [selectedHistory, setSelectedHistory] = useState<HistoryItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const manageVersion = async (item: HistoryItem, action: "toggle" | "delete") => {
    if (action === "delete" && !window.confirm(`确定永久删除“${item.title}”（版本 ${item.version}）吗？此操作无法撤销。`)) return;
    setBusyId(item.id);
    setActionError("");
    try {
      const endpoint = item.details.kind === "rules" ? `/api/admin/holiday-rules/${item.id}` : `/api/admin/annual-schedules/${item.id}`;
      const response = await fetch(endpoint, action === "toggle"
        ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !item.isActive }) }
        : { method: "DELETE" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "message" in payload ? String(payload.message) : "操作失败";
        throw new Error(message);
      }
      router.refresh();
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "操作失败，请稍后重试");
    } finally {
      setBusyId(null);
    }
  };
  const exportVersion = (item: HistoryItem) => {
    const blob = new Blob([item.details.sourceYaml], { type: "application/x-yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const kind = item.details.kind === "rules" ? "statutory-rules" : "annual-schedule";
    anchor.href = url;
    anchor.download = `${kind}.cn.${item.version.replace(/[^a-zA-Z0-9._-]/g, "_")}.yaml`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <main className="admin-holiday-page min-h-screen bg-[#f5f6f7] text-[#242a31]">
      <div className="manager-shell admin-shell">
        <div className="manager-intro admin-intro">
          <h1>国家节假日数据管理</h1>
        </div>
        <div className="admin-warning"><ShieldCheck size={17} /><div><strong>导入发布说明</strong><p>系统先按 Zod 标准校验 YAML，再写入数据库并切换生效版本。请以国务院或中国政府网正式发布文本为准；不要导入未经核实的日期。</p></div></div>
        <div className="admin-import-grid">
          <ImportCard kind="rules" title="国家法定节日规则导入" description="导入法定节日规则版本，支持公历、农历和节气日期。" endpoint="/api/admin/holiday-rules/import" sampleHref="/holiday-standards/statutory-rules.cn.2027.yaml" sampleName="statutory-rules.cn.2027.yaml" />
          <ImportCard kind="schedule" title="年度放假调休数据导入" description="按年份导入年度放假区间和调休补班日期。" endpoint="/api/admin/annual-schedules/import" sampleHref="/holiday-standards/annual-schedule.cn.2027.yaml" sampleName="annual-schedule.cn.2027.yaml" />
        </div>
        {actionError && <p className="manager-message error-message">{actionError}</p>}
        <div className="admin-history-grid">
          <HistoryList title="法定节日规则版本" items={ruleHistory} onView={setSelectedHistory} onToggle={(item) => void manageVersion(item, "toggle")} onDelete={(item) => void manageVersion(item, "delete")} onExport={exportVersion} busyId={busyId} />
          <HistoryList title="年度调休安排版本" items={scheduleHistory} onView={setSelectedHistory} onToggle={(item) => void manageVersion(item, "toggle")} onDelete={(item) => void manageVersion(item, "delete")} onExport={exportVersion} busyId={busyId} />
        </div>
        <div className="manager-footer-note"><span><CalendarCheck2 size={15} /> 配置数据为全站共享的国家级数据</span><span>普通用户仅能管理自己的自定义节日及日历样式</span></div>
      </div>
      {selectedHistory && <HistoryDetailModal item={selectedHistory} onClose={() => setSelectedHistory(null)} />}
    </main>
  );
}
