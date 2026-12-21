"use client";

import { useEffect, useRef, useState } from "react";
import * as opaque from "@serenity-kit/opaque";
import { OPAQUE_IDENTIFIERS, OPAQUE_KEY_STRETCHING } from "@/lib/security/opaque-identifiers";

type ConfirmationState =
  | { status: "ready" }
  | { status: "submitting" }
  | { status: "email-confirmed"; message: string; recoveryId: string; error?: string }
  | { status: "verifying-code"; recoveryId: string }
  | { status: "factor-verified"; message: string; recoveryId: string; error?: string }
  | { status: "creating-credential"; recoveryId: string }
  | { status: "completed"; message: string }
  | { status: "error"; message: string };

type RegistrationStartResponse = {
  challengeId: string;
  registrationResponse: string;
  identifiers: { client: string; server: string };
};

export default function OpaqueRecoveryConfirmPage() {
  const [token, setToken] = useState<string | null>(null);
  const tokenReadRef = useRef(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [state, setState] = useState<ConfirmationState>({ status: "ready" });

  useEffect(() => {
    // React Strict Mode replays effects in development. Read the one-time URL
    // fragment only once, otherwise the second setup sees the already-cleared
    // fragment and overwrites the valid token state with an error.
    if (tokenReadRef.current) return;
    tokenReadRef.current = true;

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
      const body = await response.json().catch(() => ({})) as { message?: string; recoveryId?: string };
      setToken(null);
      if (!response.ok || typeof body.recoveryId !== "string") {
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
      const body = await response.json().catch(() => ({})) as { message?: string };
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
        recoveryId,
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

  async function createReplacementCredential() {
    if (state.status !== "factor-verified") return;
    const recoveryId = state.recoveryId;
    if (
      newPassword.length < 10 ||
      newPassword.length > 128 ||
      !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      setState({ ...state, error: "新密码至少10个字符，且需同时包含大小写字母和数字。" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setState({ ...state, error: "两次输入的新密码不一致。" });
      return;
    }

    const expectedServerPublicKey = process.env.NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY;
    if (!expectedServerPublicKey || !/^[A-Za-z0-9_+/=-]{40,200}$/.test(expectedServerPublicKey)) {
      setState({ ...state, error: "尚未配置 OPAQUE 服务端公钥 pin；无法安全完成恢复。" });
      return;
    }

    setState({ status: "creating-credential", recoveryId });
    try {
      await opaque.ready;

      // The registration state and replacement password remain in memory only.
      const { clientRegistrationState, registrationRequest } =
        opaque.client.startRegistration({ password: newPassword });

      const startResponse = await fetch("/api/auth/opaque/recovery/registration/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ recoveryId, registrationRequest }),
      });
      const startPayload: unknown = await startResponse.json();
      if (!startResponse.ok) {
        const message =
          typeof startPayload === "object" && startPayload !== null && "message" in startPayload
            ? String(startPayload.message)
            : "无法开始新的 OPAQUE 凭据注册。";
        throw new Error(message);
      }
      if (
        typeof startPayload !== "object" ||
        startPayload === null ||
        !("challengeId" in startPayload) ||
        !("registrationResponse" in startPayload) ||
        !("identifiers" in startPayload)
      ) {
        throw new Error("服务端返回的 OPAQUE 注册响应格式不正确。");
      }

      const payload = startPayload as RegistrationStartResponse;
      if (
        typeof payload.challengeId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(payload.challengeId) ||
        typeof payload.registrationResponse !== "string" ||
        payload.registrationResponse.length < 1 ||
        payload.registrationResponse.length > 8192 ||
        !/^[A-Za-z0-9_+/=-]+$/.test(payload.registrationResponse) ||
        payload.identifiers?.client !== OPAQUE_IDENTIFIERS.client ||
        payload.identifiers?.server !== OPAQUE_IDENTIFIERS.server
      ) {
        throw new Error("服务端返回的 OPAQUE 协议配置与客户端不一致。");
      }

      const registration = opaque.client.finishRegistration({
        clientRegistrationState,
        registrationResponse: payload.registrationResponse,
        password: newPassword,
        identifiers: OPAQUE_IDENTIFIERS,
        keyStretching: OPAQUE_KEY_STRETCHING,
      });

      // The pin is an application build-time value, never trusted from the API response.
      if (registration.serverStaticPublicKey !== expectedServerPublicKey) {
        throw new Error("OPAQUE 服务端静态公钥校验失败；新凭据未提交。");
      }
      if (
        typeof registration.registrationRecord !== "string" ||
        registration.registrationRecord.length < 1 ||
        registration.registrationRecord.length > 32768 ||
        !/^[A-Za-z0-9_+/=-]+$/.test(registration.registrationRecord)
      ) {
        throw new Error("浏览器生成的 OPAQUE 注册记录格式不正确。");
      }

      const finishResponse = await fetch("/api/auth/opaque/recovery/registration/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          challengeId: payload.challengeId,
          registrationRecord: registration.registrationRecord,
        }),
      });
      const finishPayload: unknown = await finishResponse.json();
      if (!finishResponse.ok) {
        const message =
          typeof finishPayload === "object" && finishPayload !== null && "message" in finishPayload
            ? String(finishPayload.message)
            : "无法完成新 OPAQUE 凭据保存。";
        throw new Error(message);
      }

      setNewPassword("");
      setConfirmPassword("");
      setRecoveryCode("");
      setState({ status: "completed", message: "账号凭据已安全更新。为保护账号，系统不会自动登录，请使用新密码重新登录。" });
      // The finish endpoint deliberately issues no session cookie.
      window.location.replace("/login?recovered=1");
    } catch (error) {
      // Keep the password in memory after an ambiguous network failure: the
      // server may have committed the atomic replacement before the response
      // was lost. The user can try the new password at login before retrying.
      setState({
        status: "factor-verified",
        recoveryId,
        message: "恢复因子已验证。",
        error: `${error instanceof Error ? error.message : "恢复注册失败，请重新尝试。"} 如果提交时网络中断，请先尝试使用刚设置的新密码登录；不要连续重复提交。`,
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
          </div>
        ) : state.status === "verifying-code" ? (
          <p className="mt-6 text-sm text-slate-600">正在验证恢复码…</p>
        ) : state.status === "factor-verified" ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm leading-6 text-emerald-800">{state.message}</p>
            <label htmlFor="opaque-new-password" className="block text-sm font-medium text-slate-700">设置新密码</label>
            <input
              id="opaque-new-password"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm text-slate-900 outline-none focus:border-slate-600"
            />
            <label htmlFor="opaque-confirm-password" className="block text-sm font-medium text-slate-700">再次输入新密码</label>
            <input
              id="opaque-confirm-password"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm text-slate-900 outline-none focus:border-slate-600"
            />
            <p className="text-xs leading-5 text-slate-500">至少10个字符，包含大小写字母和数字。密码只在浏览器内存中用于生成 OPAQUE 凭据，不会发送给服务器。</p>
            {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
            <button
              type="button"
              onClick={createReplacementCredential}
              disabled={!newPassword || !confirmPassword}
              className="w-full rounded-lg bg-slate-800 px-4 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              创建新凭据并完成恢复
            </button>
          </div>
        ) : state.status === "creating-credential" ? (
          <p className="mt-6 text-sm text-slate-600">正在创建新 OPAQUE 凭据并撤销旧授权状态，请勿关闭页面…</p>
        ) : state.status === "completed" ? (
          <p className="mt-6 text-sm leading-6 text-emerald-800">{state.message}</p>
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
