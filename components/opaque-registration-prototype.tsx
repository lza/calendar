"use client";

import { useState } from "react";
import * as opaque from "@serenity-kit/opaque";
import { OPAQUE_IDENTIFIERS } from "@/lib/security/opaque-identifiers";

const KEY_STRETCHING = "memory-constrained" as const;

type StartResponse = {
  challengeId: string;
  registrationResponse: string;
  identifiers: { client: string; server: string };
};

export default function OpaqueRegistrationPrototype({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const enroll = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");

    const expectedServerPublicKey = process.env.NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY;
    if (!expectedServerPublicKey || !/^[A-Za-z0-9_+/=-]{40,200}$/.test(expectedServerPublicKey)) {
      setMessage("尚未配置 OPAQUE 服务端公钥 pin；请先完成服务端初始化和环境配置。");
      return;
    }
    if (password.length < 1 || password.length > 128) {
      setMessage("请输入当前账号密码。");
      return;
    }

    setBusy(true);
    try {
      await opaque.ready;

      // The short-lived client state stays in this function's memory only.
      const { clientRegistrationState, registrationRequest } =
        opaque.client.startRegistration({
          password,
          keyStretching: KEY_STRETCHING,
        });

      const startResponse = await fetch("/api/auth/opaque/registration/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          currentPassword: password,
          registrationRequest,
        }),
      });
      const startPayload: unknown = await startResponse.json();
      if (!startResponse.ok) {
        const errorMessage =
          typeof startPayload === "object" && startPayload !== null && "message" in startPayload
            ? String(startPayload.message)
            : "无法开始 OPAQUE 注册。";
        throw new Error(errorMessage);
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

      const payload = startPayload as StartResponse;
      if (
        typeof payload.challengeId !== "string" ||
        typeof payload.registrationResponse !== "string" ||
        payload.registrationResponse.length < 1 ||
        payload.registrationResponse.length > 8192 ||
        !/^[A-Za-z0-9_-]+$/.test(payload.registrationResponse) ||
        !/^[0-9a-f-]{36}$/i.test(payload.challengeId) ||
        payload.identifiers?.client !== OPAQUE_IDENTIFIERS.client ||
        payload.identifiers?.server !== OPAQUE_IDENTIFIERS.server
      ) {
        throw new Error("服务端返回的 OPAQUE 协议配置与客户端不一致。");
      }

      const registration = opaque.client.finishRegistration({
        clientRegistrationState,
        registrationResponse: payload.registrationResponse,
        password,
        identifiers: OPAQUE_IDENTIFIERS,
      });

      // Pin the protocol key against a build-time application value. Never
      // trust a key merely because the same API response supplied it.
      if (registration.serverStaticPublicKey !== expectedServerPublicKey) {
        throw new Error("OPAQUE 服务端静态公钥校验失败；注册结果未提交。");
      }

      if (
        typeof registration.registrationRecord !== "string" ||
        registration.registrationRecord.length < 1 ||
        registration.registrationRecord.length > 32768 ||
        !/^[A-Za-z0-9_-]+$/.test(registration.registrationRecord)
      ) {
        throw new Error("浏览器生成的 OPAQUE 注册记录格式不正确。");
      }

      const finishResponse = await fetch("/api/auth/opaque/registration/finish", {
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
        const errorMessage =
          typeof finishPayload === "object" && finishPayload !== null && "message" in finishPayload
            ? String(finishPayload.message)
            : "无法保存 OPAQUE 注册记录。";
        throw new Error(errorMessage);
      }

      setPassword("");
      setMessage("浏览器端注册与 Node.js 服务端响应互操作成功，OPAQUE 凭据原型记录已保存。账号仍使用原有 scrypt 登录；本操作没有启用 OPAQUE 登录。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "OPAQUE 注册原型失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="account-panel">
      <div className="account-panel-heading">
        <span aria-hidden="true">◈</span>
        <div>
          <h2>OPAQUE 注册互操作原型</h2>
          <p>仅用于浏览器与服务端协议验证，不会切换当前登录方式。</p>
        </div>
      </div>
      <form className="account-form" onSubmit={enroll}>
        <label>
          <span>当前账号密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        <small>账号：{email}。浏览器使用 Argon2id memory-constrained（64 MiB / 3 次迭代 / 4 并行），服务端会再次通过现有 scrypt 凭据验证当前密码。</small>
        {message && <p className="account-feedback" role="status">{message}</p>}
        <button className="account-primary-button" type="submit" disabled={busy}>
          {busy ? "正在执行协议交互…" : "验证并保存 OPAQUE 原型凭据"}
        </button>
      </form>
    </section>
  );
}
