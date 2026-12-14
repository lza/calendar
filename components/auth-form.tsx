"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Mail, UserRoundPlus, LogIn, UserRound, ImagePlus } from "lucide-react";
import { authResponseSchema, loginSchema, registerSchema } from "@/lib/schemas/auth";

type Props = { mode: "login" | "register"; nextPath: string };
export default function AuthForm({ mode, nextPath }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register";

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError("");
    const schema = isRegister ? registerSchema : loginSchema;
    const parsed = schema.safeParse(isRegister ? { email, password, nickname, avatarUrl } : { email, password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "请检查填写内容"); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "message" in payload ? String(payload.message) : "请求失败，请重试";
        throw new Error(message);
      }
      const authPayload = authResponseSchema.safeParse(payload);
      if (!authPayload.success) throw new Error("服务器返回的账号信息格式不正确");
      const defaultPath = "/calendar/2027";
      const destination = authPayload.data.user.role === "ADMIN" && nextPath === defaultPath ? "/admin/holidays" : nextPath;
      router.replace(destination); router.refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "网络异常，请稍后重试"); }
    finally { setBusy(false); }
  };

  return <main className="auth-page">
    <section className="auth-card">
      <div className="auth-eyebrow">YOUR PERSONAL CALENDAR</div>
      <h1>{isRegister ? "创建你的账号" : "欢迎回来"}</h1>
      <p className="auth-description">{isRegister ? "注册后可在不同时间继续管理自己的日历和自定义节日。" : "登录后继续使用你的全年日历和节日管理空间。"}</p>
      <form onSubmit={submit} className="auth-form">
        {isRegister && <>
          <label><span>昵称</span><div className="auth-input-wrap"><UserRound size={16} /><input value={nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" maxLength={40} placeholder="请输入昵称" required /></div></label>
          <label><span>头像图片地址（选填）</span><div className="auth-input-wrap"><ImagePlus size={16} /><input type="url" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://example.com/avatar.png" /></div></label>
          {avatarUrl && <div className="account-avatar-preview"><img src={avatarUrl} alt="头像预览" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /></div>}
        </>}
        <label><span>邮箱地址</span><div className="auth-input-wrap"><Mail size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" required /></div>{isRegister && <small className="account-field-note">邮箱是账号唯一标识，注册成功后不可修改。</small>}</label>
        <label><span>密码</span><div className="auth-input-wrap"><LockKeyhole size={16} /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} placeholder={isRegister ? "至少10位，包含大小写字母和数字" : "请输入密码"} required /></div></label>
        {isRegister && <div className="auth-hint">密码至少10个字符，须包含大写字母、小写字母和数字。</div>}
        {error && <p className="manager-message error-message">{error}</p>}
        <button className="auth-submit" disabled={busy} type="submit">{isRegister ? <UserRoundPlus size={16} /> : <LogIn size={16} />}{busy ? "正在处理…" : isRegister ? "创建账号" : "登录"}</button>
      </form>
    </section>
    <p className="auth-footer">账号数据保存在应用配置的 PostgreSQL 数据库中</p>
  </main>;
}
