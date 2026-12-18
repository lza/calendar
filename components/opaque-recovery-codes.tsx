"use client";

import { useState } from "react";
import * as opaque from "@serenity-kit/opaque";
import { OPAQUE_IDENTIFIERS, OPAQUE_KEY_STRETCHING } from "@/lib/security/opaque-identifiers";

type LoginStartPayload = {
  challengeId: string;
  loginResponse: string;
  identifiers: { client: string; server: string };
};

export default function OpaqueRecoveryCodes({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"INITIAL" | "ROTATE">("INITIAL");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const issue = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setCodes(null);

    const pin = process.env.NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY;
    if (!pin || !/^[A-Za-z0-9_+/=-]{40,200}$/.test(pin)) {
      setMessage("未配置 OPAQUE 服务端公钥 pin，无法签发恢复码。");
      return;
    }
    if (!password || password.length > 128) {
      setMessage("请输入当前 OPAQUE 密码。");
      return;
    }

    setBusy(true);
    try {
      await opaque.ready;
      const client = opaque.client.startLogin({ password });
      const startResponse = await fetch("/api/auth/opaque/login/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ email, startLoginRequest: client.startLoginRequest }),
      });
      const startPayload: unknown = await startResponse.json();
      if (!startResponse.ok || typeof startPayload !== "object" || startPayload === null) {
        throw new Error("无法开始 OPAQUE 新鲜证明，请检查当前密码或稍后重试。");
      }
      const start = startPayload as LoginStartPayload;
      if (
        typeof start.challengeId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(start.challengeId) ||
        typeof start.loginResponse !== "string" ||
        start.loginResponse.length < 1 ||
        start.loginResponse.length > 8192 ||
        !/^[A-Za-z0-9_-]+$/.test(start.loginResponse) ||
        start.identifiers?.client !== OPAQUE_IDENTIFIERS.client ||
        start.identifiers?.server !== OPAQUE_IDENTIFIERS.server
      ) throw new Error("OPAQUE 服务端响应格式不正确。");

      const proof = opaque.client.finishLogin({
        clientLoginState: client.clientLoginState,
        loginResponse: start.loginResponse,
        password,
        identifiers: OPAQUE_IDENTIFIERS,
        keyStretching: OPAQUE_KEY_STRETCHING,
      });
      if (
        !proof ||
        proof.serverStaticPublicKey !== pin ||
        typeof proof.finishLoginRequest !== "string" ||
        proof.finishLoginRequest.length < 1 ||
        proof.finishLoginRequest.length > 8192 ||
        !/^[A-Za-z0-9_-]+$/.test(proof.finishLoginRequest)
      ) throw new Error("OPAQUE 新鲜证明或服务端公钥 pin 校验失败。");

      const response = await fetch("/api/account/opaque-recovery-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          mode,
          challengeId: start.challengeId,
          finishLoginRequest: proof.finishLoginRequest,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok || typeof payload !== "object" || payload === null || !("codes" in payload)) {
        const error = typeof payload === "object" && payload !== null && "message" in payload
          ? String(payload.message) : "恢复码签发失败。";
        throw new Error(error);
      }
      const result = payload as { codes: unknown; message?: unknown };
      if (!Array.isArray(result.codes) || result.codes.length !== 10 ||
          !result.codes.every((code) => typeof code === "string")) {
        throw new Error("服务端返回的恢复码格式不正确。");
      }
      setCodes(result.codes as string[]);
      setMessage(typeof result.message === "string" ? result.message : "恢复码已签发，请立即保存。");
      setPassword("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "恢复码签发失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="account-panel account-panel-opaque">
      <div className="account-panel-heading">
        <span aria-hidden="true">◈</span>
        <div>
          <h2>账号恢复码</h2>
          <p>恢复码用于邮箱确认后的账号恢复。每组10个，每个仅可使用一次。</p>
        </div>
      </div>
      {codes ? (
        <div className="account-form">
          <p className="account-feedback" role="status">{message}</p>
          <p>请将以下恢复码保存到密码管理器或其他安全的离线位置。它们不会再次显示。</p>
          <ol className="opaque-recovery-code-list">
            {codes.map((code) => <li key={code}><code>{code}</code></li>)}
          </ol>
          <button className="account-primary-button" type="button" onClick={() => setCodes(null)}>
            我已安全保存，关闭恢复码
          </button>
        </div>
      ) : (
        <form className="account-form" onSubmit={issue}>
          <label>
            <span>操作</span>
            <select value={mode} onChange={(event) => setMode(event.target.value as "INITIAL" | "ROTATE")}>
              <option value="INITIAL">首次签发（仅允许一次）</option>
              <option value="ROTATE">轮换恢复码（撤销旧码）</option>
            </select>
          </label>
          <label>
            <span>当前 OPAQUE 密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              maxLength={128}
              required
            />
          </label>
          <small>每次签发或轮换都要求一次新的 OPAQUE 协议证明；普通登录会话本身不构成授权。账号：{email}</small>
          {message && <p className="account-feedback" role="status">{message}</p>}
          <button className="account-primary-button" type="submit" disabled={busy}>
            {busy ? "正在验证并签发…" : mode === "INITIAL" ? "验证并首次签发恢复码" : "验证并轮换恢复码"}
          </button>
        </form>
      )}
    </section>
  );
}
