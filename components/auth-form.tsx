"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Mail, UserRoundPlus, LogIn, UserRound } from "lucide-react";
import { authResponseSchema, loginSchema, registerSchema } from "@/lib/schemas/auth";
import * as opaque from "@serenity-kit/opaque";
import { OPAQUE_IDENTIFIERS, OPAQUE_KEY_STRETCHING } from "@/lib/security/opaque-identifiers";

type Props = { mode: "login" | "register"; nextPath: string; registeredNotice?: boolean; opaquePrototypeEnabled?: boolean };
export default function AuthForm({ mode, nextPath, registeredNotice = false, opaquePrototypeEnabled = false }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register";


  const submitOpaqueLogin = async () => {
    setError("");
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "请检查邮箱和密码"); return; }
    const expectedServerPublicKey = process.env.NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY;
    if (!expectedServerPublicKey || !/^[A-Za-z0-9_+/=-]{40,200}$/.test(expectedServerPublicKey)) {
      setError("尚未配置 OPAQUE 服务端公钥 pin，无法执行原型登录。");
      return;
    }

    setBusy(true);
    let failureStage = "opaque_runtime_ready";
    try {
      await opaque.ready;
      // Client protocol state and the OPAQUE session key remain transient in
      // this function. Only the independent HttpOnly application session is
      // retained by the server; never persist sessionKey in browser storage.
      failureStage = "client_start_login";
      const client = opaque.client.startLogin({ password: parsed.data.password });
      failureStage = "server_start_request";
      const startResponse = await fetch("/api/auth/opaque/login/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          email: parsed.data.email,
          startLoginRequest: client.startLoginRequest,
        }),
      });
      failureStage = "server_start_response";
      const startPayload: unknown = await startResponse.json();
      if (!startResponse.ok) {
        const message = typeof startPayload === "object" && startPayload !== null && "message" in startPayload
          ? String(startPayload.message) : "OPAQUE 登录暂不可用";
        throw new Error(message);
      }
      if (typeof startPayload !== "object" || startPayload === null ||
          !("challengeId" in startPayload) || !("loginResponse" in startPayload) ||
          !("identifiers" in startPayload)) {
        throw new Error("服务端返回的 OPAQUE 登录响应格式不正确");
      }
      const payload = startPayload as {
        challengeId: string;
        loginResponse: string;
        identifiers: { client: string; server: string };
      };
      if (!/^[0-9a-f-]{36}$/i.test(payload.challengeId) ||
          typeof payload.loginResponse !== "string" ||
          payload.loginResponse.length < 1 || payload.loginResponse.length > 8192 ||
          !/^[A-Za-z0-9_-]+$/.test(payload.loginResponse) ||
          payload.identifiers?.client !== OPAQUE_IDENTIFIERS.client ||
          payload.identifiers?.server !== OPAQUE_IDENTIFIERS.server) {
        throw new Error("服务端返回的 OPAQUE 协议配置与客户端不一致");
      }

      failureStage = "client_finish_login";
      const result = opaque.client.finishLogin({
        clientLoginState: client.clientLoginState,
        loginResponse: payload.loginResponse,
        password: parsed.data.password,
        identifiers: OPAQUE_IDENTIFIERS,
        keyStretching: OPAQUE_KEY_STRETCHING,
      });
      failureStage = "client_finish_result_validation";
      const finishRequest = result && typeof result === "object"
        ? result.finishLoginRequest
        : undefined;
      const finishRequestIsString = typeof finishRequest === "string";
      const finishRequestLength = finishRequestIsString ? finishRequest.length : null;
      const finishRequestAlphabetValid = finishRequestIsString
        ? /^[A-Za-z0-9_-]+$/.test(finishRequest)
        : false;
      if (!result || !finishRequestIsString ||
          finishRequestLength === 0 || (finishRequestLength !== null && finishRequestLength > 8192) ||
          !finishRequestAlphabetValid) {
        console.error("OPAQUE login client finish result rejected", {
          resultType: result === null ? "null" : typeof result,
          resultKeys: result && typeof result === "object" ? Object.keys(result).sort() : [],
          finishLoginRequestType: typeof finishRequest,
          finishLoginRequestLength: finishRequestLength,
          finishLoginRequestAlphabetValid: finishRequestAlphabetValid,
          hasServerStaticPublicKey: Boolean(result && typeof result === "object" && "serverStaticPublicKey" in result),
        });
        throw new Error("邮箱或密码不正确");
      }
      if (result.serverStaticPublicKey !== expectedServerPublicKey) {
        throw new Error("OPAQUE 服务端静态公钥校验失败，已中止登录");
      }

      failureStage = "server_finish_request";
      const finishResponse = await fetch("/api/auth/opaque/login/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          email: parsed.data.email,
          challengeId: payload.challengeId,
          finishLoginRequest: result.finishLoginRequest,
        }),
      });
      const finishPayload: unknown = await finishResponse.json();
      if (!finishResponse.ok) {
        const message = typeof finishPayload === "object" && finishPayload !== null && "message" in finishPayload
          ? String(finishPayload.message) : "邮箱或密码不正确";
        throw new Error(message);
      }
      const authPayload = authResponseSchema.safeParse(finishPayload);
      if (!authPayload.success) throw new Error("服务器返回的账号信息格式不正确");
      setPassword("");
      router.replace(nextPath);
      router.refresh();
    } catch (caught) {
      console.error("OPAQUE login client failed", {
        stage: failureStage,
        errorName: caught instanceof Error ? caught.name : "UnknownError",
      });
      setError(caught instanceof Error ? caught.message : "OPAQUE 登录失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError("");
    const schema = isRegister ? registerSchema : loginSchema;
    const parsed = schema.safeParse(isRegister ? { email, password, nickname } : { email, password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "请检查填写内容"); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "message" in payload ? String(payload.message) : "请求失败，请重试";
        throw new Error(message);
      }
      if (isRegister) {
        router.replace(`/login?registered=1&next=${encodeURIComponent(nextPath)}`);
        router.refresh();
        return;
      }
      const authPayload = authResponseSchema.safeParse(payload);
      if (!authPayload.success) throw new Error("服务器返回的账号信息格式不正确");
      router.replace(nextPath); router.refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "网络异常，请稍后重试"); }
    finally { setBusy(false); }
  };

  return <main className="auth-page">
    <section className="auth-card">
      <h1>{isRegister ? "创建你的账号" : "欢迎回来"}</h1>
      <p className="auth-description">{isRegister ? "注册后可在不同时间继续管理自己的日历和自定义节日。" : "登录后继续使用你的全年日历和节日管理空间。"}</p>
      {registeredNotice && !isRegister && <p className="manager-message">注册请求已处理：如果账号已创建，请使用邮箱和密码登录；如果邮箱已注册，请直接登录或找回密码。</p>}
      <form onSubmit={submit} className="auth-form">
        {isRegister && <>
          <label><span>昵称</span><div className="auth-input-wrap"><UserRound size={16} /><input value={nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" maxLength={40} placeholder="请输入昵称" required /></div></label>
        </>}
        <label><span>邮箱地址</span><div className="auth-input-wrap"><Mail size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" required /></div>{isRegister && <small className="account-field-note">邮箱是账号唯一标识，注册成功后不可修改。</small>}</label>
        <label><span>密码</span><div className="auth-input-wrap"><LockKeyhole size={16} /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} placeholder={isRegister ? "至少10位，包含大小写字母和数字" : "请输入密码"} required /></div></label>
        {isRegister && <div className="auth-hint">密码至少10个字符，须包含大写字母、小写字母和数字。</div>}
        {!isRegister && <div className="auth-forgot-link"><a href="/forgot-password">忘记密码？</a></div>}
        {error && <p className="manager-message error-message">{error}</p>}
        <button className="auth-submit" disabled={busy} type="submit">{isRegister ? <UserRoundPlus size={16} /> : <LogIn size={16} />}{busy ? "正在处理…" : isRegister ? "创建账号" : "登录"}</button>
        {!isRegister && opaquePrototypeEnabled && <>
          <small className="account-field-note">仅适用于已登记 OPAQUE 凭据且 authScheme 已明确设为 OPAQUE 的隔离测试账号；现有 LEGACY_SCRYPT 账号继续使用普通登录。</small>
          <button className="account-secondary-button" type="button" disabled={busy} onClick={submitOpaqueLogin}>{busy ? "正在执行 OPAQUE 协议…" : "使用 OPAQUE 原型登录"}</button>
        </>}
      </form>
    </section>
    <p className="auth-footer">账号数据保存在应用配置的 PostgreSQL 数据库中</p>
  </main>;
}
