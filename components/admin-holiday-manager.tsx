"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarCheck2, FileUp, FileText, ShieldCheck, UploadCloud } from "lucide-react";
import { parse as parseYaml } from "yaml";
import {
  annualScheduleDocumentSchema,
  annualScheduleImportResponseSchema,
  statutoryRuleImportResponseSchema,
  statutoryRulesDocumentSchema,
  yamlImportRequestSchema,
} from "@/lib/schemas/holiday-import";

type ImportKind = "rules" | "schedule";
type HistoryItem = { id: string; title: string; version: string; importedAt: string; isActive: boolean; detail: string };
type Props = { email: string; ruleHistory: HistoryItem[]; scheduleHistory: HistoryItem[] };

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
      <label className="admin-yaml-label">或直接粘贴、编辑 YAML 文本</label>
      <textarea className="admin-yaml-editor" spellCheck={false} value={yamlText} onChange={(event) => { setYamlText(event.target.value); setMessage(""); }} placeholder={`kind: ${kind === "rules" ? "cn.statutory-holiday-rules" : "cn.annual-holiday-schedule"}\nschemaVersion: 1\n...`} />
      {message && <p className={`manager-message ${error ? "error-message" : "success-message"}`}>{message}</p>}
      <div className="admin-import-actions">
        <span>导入前会校验结构、字段、日期及版本信息</span>
        <button className="manager-primary-button admin-import-submit" type="button" disabled={busy || !yamlText.trim()} aria-busy={busy} onClick={() => void importFile()}><UploadCloud size={15} />{busy ? "正在校验并导入…" : "校验并导入"}</button>
      </div>
    </section>
  );
}

function HistoryList({ title, items }: { title: string; items: HistoryItem[] }) {
  return (
    <section className="admin-history-card">
      <div className="manager-list-heading"><div><h2>{title}</h2><p>历史版本保留，可追溯导入来源</p></div><span>{items.length}</span></div>
      {items.length === 0 ? <div className="admin-empty">暂无导入记录</div> : <div className="admin-history-list">
        {items.map((item) => <article className="admin-history-item" key={item.id}>
          <div className="admin-history-main"><strong>{item.title}</strong><small>{item.detail} · 版本 {item.version}</small><small>导入时间：{new Date(item.importedAt).toLocaleString("zh-CN", { hour12: false })}</small></div>
          <span className={`admin-state ${item.isActive ? "active" : "inactive"}`}>{item.isActive ? "当前生效" : "历史版本"}</span>
        </article>)}
      </div>}
    </section>
  );
}

export default function AdminHolidayManager({ email, ruleHistory, scheduleHistory }: Props) {
  return (
    <main className="min-h-screen bg-[#f5f6f7] text-[#242a31]">
      <header className="site-header"><div className="header-inner">
        <a className="brand" href="/admin/holidays"><span className="brand-icon"><ShieldCheck size={19} /></span><span>雕刻时光</span><span className="brand-divider" /><span className="brand-subtitle">SYSTEM ADMINISTRATION</span></a>
        <div className="header-right"><span className="header-note">管理员：{email}</span><button className="account-nav-link account-logout" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}>退出登录</button></div>
      </div></header>
      <div className="manager-shell admin-shell">
        <Link href="/calendar/2027" className="manager-back-link"><ArrowLeft size={15} /> 返回日历</Link>
        <div className="manager-intro admin-intro"><div className="eyebrow"><span /> SYSTEM ADMINISTRATION</div><h1>国家节假日数据管理</h1><p>仅系统管理员可以维护国家级规则。导入后，规则和年度安排将按版本保存在 PostgreSQL 中，并用于所有普通用户的日历计算。</p>
          <div className="manager-summary"><span><ShieldCheck size={13} /> 管理员权限</span><i /><span>规则集与年度通知独立版本管理</span><i /><span>导入后事务发布</span></div>
          <p className="admin-format-link"><a href="/admin/festivals">管理全站公共自定义节日</a> · <a href="/holiday-standards/FORMAT-SPEC.md" download="CN-Holiday-YAML-Format-Spec.md">下载两类 YAML 标准格式说明</a></p>
        </div>
        <div className="admin-warning"><ShieldCheck size={17} /><div><strong>导入发布说明</strong><p>系统先按 Zod 标准校验 YAML，再写入数据库并切换生效版本。请以国务院或中国政府网正式发布文本为准；不要导入未经核实的日期。</p></div></div>
        <div className="admin-import-grid">
          <ImportCard kind="rules" title="国家法定节日规则导入" description="导入《全国年节及纪念日放假办法》的规则版本，支持公历固定日、农历日期和节气日期。" endpoint="/api/admin/holiday-rules/import" sampleHref="/holiday-standards/statutory-rules.cn.2027.yaml" sampleName="statutory-rules.cn.2027.yaml" />
          <ImportCard kind="schedule" title="国务院年度放假调休数据导入" description="按年份导入国务院办公厅通知中的放假区间和调休补班日期。" endpoint="/api/admin/annual-schedules/import" sampleHref="/holiday-standards/annual-schedule.cn.2027.yaml" sampleName="annual-schedule.cn.2027.yaml" />
        </div>
        <div className="admin-history-grid">
          <HistoryList title="法定节日规则版本" items={ruleHistory} />
          <HistoryList title="年度调休安排版本" items={scheduleHistory} />
        </div>
        <div className="manager-footer-note"><span><CalendarCheck2 size={15} /> 配置数据为全站共享的国家级数据</span><span>普通用户仅能管理自己的自定义节日及日历样式</span></div>
      </div>
    </main>
  );
}
