"use client";

import { useEffect, useState } from "react";

type ConfirmationState =
  | { status: "ready" }
  | { status: "submitting" }
  | { status: "email-confirmed"; message: string; recoveryId: string; error?: string }
  | { status: "verifying-code"; recoveryId: string }
  | { status: "factor-verified"; message: string }
  | { status: "error"; message: string };

export default function OpaqueRecoveryConfirmPage() {
  const [token, setToken] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [state, setState] = useState<ConfirmationState>({ status: "ready" });

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // Remove the bearer token from the visible address bar. The fragment is
    // never sent in the initial HTTP request or Referer headers.
    window.history.replaceState(null, "", window.location.pathname);
    if (!value || !/^[0-9a-f]{64}$/.test(value)) {
      setState({ status: "error", message: "恢复链接无效或缺少确认令牌。" });
      return;
    }
    setToken(value);
  }, []);

  async function confirmEmail() {
    if (!token || state.status === "submitting") return;
    setState({ status: "submitting" });
    try {
      const response = await fetch("/api/auth/opaque/recovery/confirm-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ token }),
      });
      const body = await response.json().catch(() => ({}));
      setToken(null);
      if (!response.ok) {
        setState({ status: "error", message: body.message ?? "恢复链接无效、已过期或已使用。" });
        return;
      }
      setState({
        status: "email-confirmed",
        message: body.message ?? "邮箱确认成功。",
        recoveryId: body.recoveryId,
      });
    } catch {
      setState({ status: "error", message: "暂时无法确认恢复请求，请稍后重试。" });
    }
  }

  async function verifyRecoveryCode() {
    if (state.status !== "email-confirmed" || !recoveryCode.trim()) return;
    const recoveryId = state.recoveryId;
    setState({ status: "verifying-code", recoveryId });
    try {
      const response = await fetch("/api/auth/opaque/recovery/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ recoveryId, code: recoveryCode }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setState({
          status: "email-confirmed",
          recoveryId,
          message: "邮箱确认成功。",
          error: body.message ?? "恢复码无效或恢复请求已过期。",
        });
        return;
      }
      setRecoveryCode("");
      setState({
        status: "factor-verified",
        message: body.message ?? "恢复码验证成功。",
      });
    } catch {
      setState({
        status: "email-confirmed",
        recoveryId,
        message: "邮箱确认成功。",
        error: "暂时无法验证恢复码，请稍后重试。",
      });
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-medium tracking-wide text-slate-500">雕刻时光 · 账号安全</p>
        <h1 className="mt-3 text-2xl font-semibold text-slate-900">确认账号恢复请求</h1>
        {state.status === "ready" ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm leading-6 text-slate-700">请确认你本人发起了本次账号恢复请求。打开此页面不会自动消费邮件令牌。</p>
            <button
              type="button"
              onClick={confirmEmail}
              disabled={!token}
              className="w-full rounded-lg bg-slate-800 px-4 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              确认邮箱并继续
            </button>
          </div>
        ) : state.status === "submitting" ? (
          <p className="mt-6 text-sm text-slate-600">正在确认恢复请求…</p>
        ) : state.status === "email-confirmed" ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm leading-6 text-slate-700">{state.message}</p>
            <label htmlFor="opaque-recovery-code" className="block text-sm font-medium text-slate-700">
              输入此前保存的一次性恢复码
            </label>
            <input
              id="opaque-recovery-code"
              autoComplete="off"
              spellCheck={false}
              value={recoveryCode}
              onChange={(event) => setRecoveryCode(event.target.value)}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXXX"
              className="w-full rounded-lg border border-slate-300 px-3 py-3 font-mono text-sm tracking-wide text-slate-900 outline-none focus:border-slate-600"
            />
            {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
            <p className="text-xs leading-5 text-slate-500">恢复码只会提交用于本次验证，不会保存到浏览器本地。</p>
            <button
              type="button"
              onClick={verifyRecoveryCode}
              disabled={!recoveryCode.trim()}
              className="w-full rounded-lg bg-slate-800 px-4 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              验证恢复码
            </button>
            <p className="text-xs text-slate-500">恢复事务编号：{state.recoveryId}</p>
          </div>
        ) : state.status === "verifying-code" ? (
          <p className="mt-6 text-sm text-slate-600">正在验证恢复码…</p>
        ) : state.status === "factor-verified" ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm leading-6 text-emerald-800">{state.message}</p>
            <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              恢复因子已验证，但新 OPAQUE 凭据创建与原子替换尚未完成。当前凭据和登录会话仍保持不变；请勿关闭页面以外的安全通知。
            </p>
          </div>
        ) : (
          <p className="mt-6 text-sm leading-6 text-red-700">{state.message}</p>
        )}
        <a href="/login" className="mt-8 inline-flex text-sm font-medium text-slate-700 underline underline-offset-4">
          返回登录
        </a>
      </section>
    </main>
  );
}
