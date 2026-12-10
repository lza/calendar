"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Rule = {
  type: "solar-fixed" | "lunar-fixed" | "lunar-last-day" | "solar-term";
  month?: number;
  day?: number;
  term?: string;
  offsetDays: number;
  durationDays: number;
  includeLeapMonth?: boolean;
};

type Festival = {
  id: string;
  key: string;
  name: string;
  dateRule: Rule;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
};

type FestivalPage = {
  items: Festival[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

const terms = [
  "小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
  "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑",
  "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至",
];
const field = {
  padding: "9px 10px",
  border: "1px solid #e5e8eb",
  borderRadius: 7,
  width: "100%",
  fontSize: 13,
} as const;

export default function ChinaFestivalManager({
  initial,
  initialTotal,
  initialPageSize,
}: {
  initial: Festival[];
  initialTotal: number;
  initialPageSize: number;
}) {
  const [rows, setRows] = useState(initial);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [totalPages, setTotalPages] = useState(Math.ceil(initialTotal / initialPageSize));
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [type, setType] = useState<Rule["type"]>("lunar-fixed");
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [term, setTerm] = useState("清明");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const reset = () => {
    setEditing(null);
    setName("");
    setKey("");
    setDescription("");
    setType("lunar-fixed");
    setMonth(1);
    setDay(1);
    setTerm("清明");
    setError("");
  };

  const loadPage = async (
    nextPage = page,
    nextSearch = appliedSearch,
    nextPageSize = pageSize,
  ) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(nextPageSize),
      });
      if (nextSearch) params.set("search", nextSearch);
      const response = await fetch("/api/admin/china-festivals?" + params.toString());
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "加载节日列表失败");
      const result = data as FestivalPage;
      setRows(result.items);
      setTotal(result.total);
      setPage(result.page);
      setPageSize(result.pageSize);
      setTotalPages(result.totalPages);
      setAppliedSearch(nextSearch);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加载节日列表失败");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const edit = (row: Festival) => {
    setEditing(row.id);
    setName(row.name);
    setKey(row.key);
    setDescription(row.description ?? "");
    setType(row.dateRule.type);
    setMonth(row.dateRule.month ?? 1);
    setDay(row.dateRule.day ?? 1);
    setTerm(row.dateRule.term ?? "清明");
    setError("");
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const dateRule: Rule = type === "solar-term"
      ? { type, term, offsetDays: 0, durationDays: 1 }
      : type === "lunar-last-day"
        ? { type, month, offsetDays: 0, durationDays: 1 }
        : { type, month, day, offsetDays: 0, durationDays: 1 };

    try {
      const response = await fetch(
        editing ? "/api/admin/china-festivals/" + editing : "/api/admin/china-festivals",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key,
            name,
            dateRule,
            description,
            sortOrder: total,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "保存失败");
      reset();
      await loadPage(page, appliedSearch, pageSize);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row: Festival) => {
    const response = await fetch("/api/admin/china-festivals/" + row.id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !row.isActive }),
    });
    if (response.ok) {
      setRows((current) => current.map((item) =>
        item.id === row.id ? { ...item, isActive: !item.isActive } : item
      ));
    } else {
      setError("状态更新失败");
    }
  };

  const remove = async (row: Festival) => {
    if (!confirm("确定删除“" + row.name + "”？")) return;
    const response = await fetch("/api/admin/china-festivals/" + row.id, {
      method: "DELETE",
    });
    if (response.ok) {
      await loadPage(page, appliedSearch, pageSize);
      router.refresh();
    } else {
      setError("删除失败");
    }
  };

  const ruleText = (rule: Rule) =>
    rule.type === "solar-term"
      ? "节气：" + rule.term
      : rule.type === "lunar-last-day"
        ? "农历 " + rule.month + "月末"
        : rule.type === "solar-fixed"
          ? "公历 " + rule.month + "月" + rule.day + "日"
          : "农历 " + rule.month + "月" + rule.day + "日";

  const pageButtonStyle = (disabled: boolean) => ({
    padding: "6px 11px",
    border: "1px solid #e5e8eb",
    borderRadius: 6,
    background: "#fff",
    color: disabled ? "#b8c0c7" : "#405363",
    cursor: disabled ? "not-allowed" as const : "pointer" as const,
    fontSize: 12,
  });

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "30px 22px", color: "#27313a" }}>
      <a href="/calendar/2027" style={{ color: "#718092", fontSize: 13 }}>← 返回日历</a>
      <h1 style={{ fontSize: 25, margin: "16px 0 6px" }}>中国节日公共数据管理</h1>
      <p style={{ color: "#89939c", fontSize: 13 }}>
        维护全站中国节日规则。停用的节日不会出现在日历预览、打印和导出中。
      </p>

      <div style={{
        display: "grid",
        gridTemplateColumns: "minmax(260px,.75fr) minmax(0,1.5fr)",
        gap: 18,
        alignItems: "start",
        marginTop: 22,
      }}>
        <form onSubmit={save} style={{
          background: "#fff",
          border: "1px solid #e8ebee",
          borderRadius: 12,
          padding: 18,
          display: "grid",
          gap: 10,
        }}>
          <h2>{editing ? "编辑节日" : "新增节日"}</h2>
          <label>节日名称<input required value={name} onChange={(event) => setName(event.target.value)} style={field} /></label>
          <label>唯一标识<input required value={key} onChange={(event) => setKey(event.target.value)} disabled={!!editing} placeholder="例如 qing-ming" style={field} /></label>
          <label>
            日期规则
            <select value={type} onChange={(event) => setType(event.target.value as Rule["type"])} style={field}>
              <option value="lunar-fixed">农历固定日期</option>
              <option value="solar-fixed">公历固定日期</option>
              <option value="lunar-last-day">农历月末</option>
              <option value="solar-term">二十四节气</option>
            </select>
          </label>
          {type === "solar-term" ? (
            <label>节气<select value={term} onChange={(event) => setTerm(event.target.value)} style={field}>{terms.map((item) => <option key={item}>{item}</option>)}</select></label>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: type === "lunar-last-day" ? "1fr" : "1fr 1fr", gap: 8 }}>
              <label>月份<input type="number" min="1" max="12" value={month} onChange={(event) => setMonth(+event.target.value)} style={field} /></label>
              {type !== "lunar-last-day" && <label>日期<input type="number" min="1" max={type === "lunar-fixed" ? 30 : 31} value={day} onChange={(event) => setDay(+event.target.value)} style={field} /></label>}
            </div>
          )}
          <label>备注<textarea value={description} onChange={(event) => setDescription(event.target.value)} style={field} /></label>
          {error && <p style={{ color: "#b54b43", fontSize: 12 }}>{error}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button disabled={busy} style={{ background: "#536f87", color: "#fff", border: 0, padding: "9px 14px", borderRadius: 7 }}>
              {busy ? "保存中…" : editing ? "保存修改" : "添加节日"}
            </button>
            {editing && <button type="button" onClick={reset} style={{ padding: "9px 14px", border: "1px solid #ddd", borderRadius: 7 }}>取消</button>}
          </div>
        </form>

        <section style={{ background: "#fff", border: "1px solid #e8ebee", borderRadius: 12, padding: 18 }}>
          <h2>全站节日列表（{total}）</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void loadPage(1, search.trim(), pageSize);
            }}
            style={{ display: "flex", gap: 8, marginTop: 10 }}
          >
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="按节日名称或标识查询"
              style={{ ...field, flex: 1 }}
            />
            <button type="submit" disabled={loading} style={pageButtonStyle(loading)}>查询</button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setSearch("");
                void loadPage(1, "", pageSize);
              }}
              style={pageButtonStyle(loading)}
            >
              重置
            </button>
          </form>

          <div style={{ opacity: loading ? 0.55 : 1 }}>
            {rows.map((row) => (
              <article key={row.id} style={{
                display: "flex",
                gap: 12,
                alignItems: "center",
                padding: "12px 0",
                borderBottom: "1px solid #eef0f2",
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{row.name}</strong>
                  <div style={{ fontSize: 12, color: "#89939c", marginTop: 4 }}>
                    {ruleText(row.dateRule)} · {row.key}
                  </div>
                </div>
                <span style={{ fontSize: 11, color: row.isActive ? "#46816b" : "#9a7e61" }}>
                  {row.isActive ? "已启用" : "已禁用"}
                </span>
                <button onClick={() => void toggle(row)} style={{ fontSize: 12 }}>{row.isActive ? "禁用" : "启用"}</button>
                <button onClick={() => edit(row)} style={{ fontSize: 12 }}>编辑</button>
                <button onClick={() => void remove(row)} style={{ fontSize: 12, color: "#b45e55" }}>删除</button>
              </article>
            ))}
            {!rows.length && <p style={{ padding: "24px 0", color: "#89939c", textAlign: "center", fontSize: 13 }}>没有找到符合条件的节日</p>}
          </div>

          <div style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            paddingTop: 14,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#89939c", fontSize: 12 }}>
              <span>每页</span>
              <select
                value={pageSize}
                disabled={loading}
                onChange={(event) => void loadPage(1, appliedSearch, Number(event.target.value))}
                style={{ ...field, width: 76, padding: "6px 8px" }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
              <span>条，共 {total} 条</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                disabled={loading || page <= 1}
                onClick={() => void loadPage(page - 1)}
                style={pageButtonStyle(loading || page <= 1)}
              >
                上一页
              </button>
              <span style={{ fontSize: 12, color: "#687783", minWidth: 72, textAlign: "center" }}>
                {totalPages ? page + " / " + totalPages : "0 / 0"}
              </span>
              <button
                type="button"
                disabled={loading || page >= totalPages}
                onClick={() => void loadPage(page + 1)}
                style={pageButtonStyle(loading || page >= totalPages)}
              >
                下一页
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
