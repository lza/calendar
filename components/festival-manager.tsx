"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import {
  customFestivalInputSchema,
  customFestivalSchema,
  festivalDeleteResponseSchema,
  type CustomFestivalDto,
} from "@/lib/schemas/calendar";

type Props = {
  year: number;
  initialFestivals: CustomFestivalDto[];
  initialTotal?: number;
  initialPage?: number;
  initialPageSize?: number;
  initialTotalPages?: number;
  themeColor: string;
  mode: "personal" | "admin";
};

type FestivalForm = {
  name: string;
  startDate: string;
  endDate: string;
};

const emptyForm = (year: number): FestivalForm => ({ name: "", startDate: `${year}-01-01`, endDate: `${year}-01-01` });

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value));
}

function formatDateRange(startDate: string, endDate: string) {
  return startDate === endDate ? startDate : `${startDate} 至 ${endDate}`;
}

export default function FestivalManager({
  year,
  initialFestivals,
  initialTotal,
  initialPage = 1,
  initialPageSize = 10,
  initialTotalPages = 1,
  themeColor,
  mode,
}: Props) {
  const [festivals, setFestivals] = useState(initialFestivals);
  const [total, setTotal] = useState(initialTotal ?? initialFestivals.length);
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<FestivalForm>(() => emptyForm(year));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadPage = async (
    nextPage = page,
    nextPageSize = pageSize,
    nextSearch = appliedSearch,
  ) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(nextPageSize),
      });
      if (nextSearch) params.set("search", nextSearch);
      const response = await fetch(`/api/festivals?${params.toString()}`);
      const payload: unknown = await response.json();
      if (!response.ok || typeof payload !== "object" || payload === null || !("items" in payload)) {
        const message = typeof payload === "object" && payload !== null && "message" in payload
          ? String(payload.message)
          : "加载公共节日列表失败";
        throw new Error(message);
      }
      const result = payload as {
        items: CustomFestivalDto[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      };
      setFestivals(customFestivalSchema.array().parse(result.items));
      setTotal(result.total);
      setPage(result.page);
      setPageSize(result.pageSize);
      setTotalPages(result.totalPages);
      setAppliedSearch(nextSearch);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "加载公共节日列表失败");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const sortedFestivals = useMemo(
    () => [...festivals].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, "zh-CN")),
    [festivals],
  );

  const resetForm = () => {
    setForm(emptyForm(year));
    setEditingId(null);
    setError("");
  };

  const startEdit = (festival: CustomFestivalDto) => {
    setForm({ name: festival.name, startDate: festival.startDate, endDate: festival.endDate });
    setEditingId(festival.id);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveFestival = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const parsed = customFestivalInputSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "请检查填写内容");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(editingId ? `/api/festivals/${editingId}` : "/api/festivals", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "message" in payload
          ? String(payload.message)
          : "保存失败，请重试";
        throw new Error(message);
      }
      const festival = customFestivalSchema.parse(payload);
      if (mode !== "admin") {
        setFestivals((current) => editingId
          ? current.map((item) => item.id === festival.id ? festival : item)
          : [...current, festival]);
      }
      const successMessage = editingId ? "节日信息已更新" : "自定义节日已添加";
      resetForm();
      setNotice(successMessage);
      if (mode === "admin") await loadPage(page, pageSize, appliedSearch);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败，请检查网络或数据库连接");
    } finally {
      setBusy(false);
    }
  };

  const deleteFestival = async (festival: CustomFestivalDto) => {
    if (!window.confirm(`确定删除“${festival.name}”吗？此操作无法撤销。`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/festivals/${festival.id}`, { method: "DELETE" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "message" in payload
          ? String(payload.message)
          : "删除失败，请重试";
        throw new Error(message);
      }
      festivalDeleteResponseSchema.parse(payload);
      if (mode === "admin") {
        await loadPage(page, pageSize, appliedSearch);
      } else {
        setFestivals((current) => current.filter((item) => item.id !== festival.id));
      }
      if (editingId === festival.id) resetForm();
      setNotice(`已删除“${festival.name}”`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "删除失败，请检查网络或数据库连接");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="festival-manager-page min-h-screen bg-[#f5f6f7] text-[#242a31]" style={{ "--calendar-accent": themeColor } as React.CSSProperties}>
      <div className="manager-shell">
        <div className="manager-intro">
          <div className="eyebrow"><span /> {mode === "admin" ? "SHARED FESTIVAL LIBRARY" : "PERSONAL FESTIVAL LIBRARY"}</div>
          <h1>{mode === "admin" ? "公共自定义节日管理" : "自定义节日管理"}</h1>
          <p>{mode === "admin" ? "管理员在此维护全站公共节日。发布后，所有普通用户都可以在自己的日历中查看，但不能修改或删除。" : "维护自己的纪念日、家庭节日和活动日期。你也可以查看管理员发布的公共节日，但不能修改公共数据。"}</p>
          <div className="manager-summary">
            <span>{mode === "admin" ? total : festivals.length} 个{mode === "admin" ? "公共节日" : "可见节日"}</span>
            <i />
            <span>当前日历年份：{year}</span>
            <i />
            <span style={{ color: themeColor }}>展示颜色跟随日历主题色</span>
          </div>
        </div>

        <div className="manager-grid">
          <section className="manager-card manager-form-card">
            <div className="manager-card-heading">
              <div className="manager-card-icon" style={{ color: themeColor, background: `${themeColor}15` }}>
                {editingId ? <Pencil size={18} /> : <Plus size={18} />}
              </div>
              <div>
                <h2>{editingId ? "编辑节日信息" : mode === "admin" ? "添加公共节日" : "添加个人节日"}</h2>
                <p>{mode === "admin" ? "保存后对所有普通用户可见" : "个人节日仅自己可见；管理员公共节日全站共享"}</p>
              </div>
            </div>

            <form className="festival-form" onSubmit={saveFestival}>
              <label>
                <span>节日名称 <b>*</b></span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  maxLength={50}
                  placeholder="例如：家庭纪念日"
                  required
                />
                <small>最多 50 个字符</small>
              </label>
              <div className="festival-date-grid">
                <label>
                  <span>起始年月日 <b>*</b></span>
                  <input type="date" value={form.startDate} onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))} required />
                </label>
                <label>
                  <span>结束年月日 <b>*</b></span>
                  <input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))} required />
                </label>
              </div>
              <div className="festival-form-hint">节日可以是单日或连续多日；{mode === "admin" ? "公共节日对所有普通用户开放" : "个人节日仅自己可见，管理员公共节日所有用户可见"}。</div>
              {error && <p className="manager-message error-message">{error}</p>}
              {notice && <p className="manager-message success-message">{notice}</p>}
              <div className="festival-form-actions">
                {editingId && <button type="button" className="secondary-button" onClick={resetForm}><X size={15} /> 取消编辑</button>}
                <button type="submit" className="manager-primary-button" style={{ background: themeColor }} disabled={busy}>
                  <Save size={15} /> {busy ? "正在保存…" : editingId ? "保存修改" : "添加节日"}
                </button>
              </div>
            </form>
          </section>

          <section className="manager-card manager-list-card">
            <div className="manager-list-heading">
              <div><h2>{mode === "admin" ? "全站公共节日" : "可见节日列表"}</h2><p>{mode === "admin" ? "管理员创建的公共节日对所有普通用户开放" : "个人节日可编辑；管理员公共节日为共享只读"}</p></div>
              <span>{mode === "admin" ? total : festivals.length}</span>
            </div>
            {mode === "admin" && (
              <div className="festival-list-toolbar">
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void loadPage(1, pageSize, search.trim());
                  }}
                  placeholder="搜索公共节日名称"
                  aria-label="搜索公共节日名称"
                />
                <button type="button" onClick={() => void loadPage(1, pageSize, search.trim())} disabled={loading}>
                  {loading ? "查询中…" : "搜索"}
                </button>
                <button type="button" className="festival-search-reset" onClick={() => {
                  setSearch("");
                  void loadPage(1, pageSize, "");
                }} disabled={loading || !search}>
                  重置
                </button>
              </div>
            )}
            {loading ? (
              <div className="festival-empty"><strong>正在加载节日列表…</strong></div>
            ) : sortedFestivals.length === 0 ? (
              <div className="festival-empty">
                <div><CalendarPlus size={24} /></div>
                <strong>{mode === "admin" && appliedSearch ? "没有匹配的公共节日" : "还没有自定义节日"}</strong>
                <p>{mode === "admin" ? (appliedSearch ? "请调整搜索关键词后重试" : "使用左侧表单发布第一个公共节日") : "使用左侧表单添加个人节日"}</p>
              </div>
            ) : (
              <div className="festival-list">
                {sortedFestivals.map((festival) => (
                  <article className="festival-item" key={festival.id}>
                    <div className="festival-color-bar" style={{ background: themeColor }} />
                    <div className="festival-item-main">
                      <div className="festival-item-title-row">
                        <h3>{festival.name}</h3>
                        <span className="festival-date-pill">{formatDateRange(festival.startDate, festival.endDate)}</span>
                        <span className={`festival-scope-pill ${festival.scope === "PUBLIC" ? "public" : "personal"}`}>{festival.scope === "PUBLIC" ? "管理员公共" : "个人私有"}</span>
                      </div>
                      <div className="festival-audit">
                        <span>添加：{formatTimestamp(festival.createdAt)}</span>
                        <span>修改：{formatTimestamp(festival.updatedAt)}</span>
                      </div>
                    </div>
                    {festival.canManage ? (
                      <div className="festival-item-actions">
                        <button type="button" title="编辑" aria-label={`编辑${festival.name}`} onClick={() => startEdit(festival)} disabled={busy}><Pencil size={15} /></button>
                        <button type="button" title="删除" aria-label={`删除${festival.name}`} onClick={() => void deleteFestival(festival)} disabled={busy}><Trash2 size={15} /></button>
                      </div>
                    ) : <span className="festival-readonly-label">共享只读</span>}
                  </article>
                ))}
              </div>
            )}
            {mode === "admin" && (
              <div className="festival-pagination">
                <span>共 {total} 条 · 第 {page} / {Math.max(totalPages, 1)} 页</span>
                <div className="festival-pagination-controls">
                  <label>
                    <span>每页</span>
                    <select
                      value={pageSize}
                      onChange={(event) => void loadPage(1, Number(event.target.value), appliedSearch)}
                      disabled={loading}
                    >
                      <option value={10}>10 条</option>
                      <option value={20}>20 条</option>
                      <option value={50}>50 条</option>
                    </select>
                  </label>
                  <button type="button" onClick={() => void loadPage(page - 1, pageSize, appliedSearch)} disabled={loading || page <= 1}>上一页</button>
                  <button type="button" onClick={() => void loadPage(page + 1, pageSize, appliedSearch)} disabled={loading || page >= totalPages}>下一页</button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="manager-footer-note">
          <span><CalendarPlus size={15} /> {mode === "admin" ? "公共节日保存在全站共享数据库中" : "个人节日与账号绑定，公共节日全站共享"}</span>
          <span>{mode === "admin" ? "管理员发布后所有普通用户可见" : "仅本人可修改个人节日，公共节日只读"}</span>
        </div>
      </div>
    </main>
  );
}
