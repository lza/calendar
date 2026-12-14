"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Mail, Send } from "lucide-react";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(""); setError(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "请求失败，请稍后重试");
      setMessage(data.message);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "网络异常，请稍后重试"); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <div className="auth-eyebrow">ACCOUNT RECOVERY</div><h1>找回密码</h1>
    <p className="auth-description">输入注册时使用的邮箱，我们会向你发送密码重置链接。</p>
    <form onSubmit={submit} className="auth-form">
      <label><span>邮箱地址</span><div className="auth-input-wrap"><Mail size={16}/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" required maxLength={254}/></div></label>
      {message && <p className="account-feedback" role="status">{message}</p>}
      {error && <p className="manager-message error-message" role="alert">{error}</p>}
      <button className="auth-submit" disabled={busy} type="submit"><Send size={16}/>{busy ? "正在发送…" : "发送重置邮件"}</button>
    </form><p className="auth-back-link"><a href="/login">返回登录</a></p>
  </section></main>;
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(""); setError("");
    if (password !== confirm) { setError("两次输入的密码不一致"); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "密码重置失败");
      setMessage(data.message); setPassword(""); setConfirm("");
      window.setTimeout(() => router.replace("/login"), 1600);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "网络异常，请稍后重试"); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <div className="auth-eyebrow">ACCOUNT RECOVERY</div><h1>设置新密码</h1>
    <p className="auth-description">请设置一个新的登录密码。密码至少10个字符，须包含大小写字母和数字。</p>
    <form onSubmit={submit} className="auth-form">
      <label><span>新密码</span><div className="auth-input-wrap"><LockKeyhole size={16}/><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" required minLength={10} maxLength={128}/></div></label>
      <label><span>确认新密码</span><div className="auth-input-wrap"><LockKeyhole size={16}/><input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password" required maxLength={128}/></div></label>
      {message && <p className="account-feedback" role="status">{message}</p>}
      {error && <p className="manager-message error-message" role="alert">{error}</p>}
      <button className="auth-submit" disabled={busy} type="submit"><LockKeyhole size={16}/>{busy ? "正在重置…" : "重置密码"}</button>
    </form><p className="auth-back-link"><a href="/login">返回登录</a></p>
  </section></main>;
}
