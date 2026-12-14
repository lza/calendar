"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Mail, Save, UserRound, ImagePlus, ShieldCheck } from "lucide-react";
import type { AuthUser } from "@/lib/schemas/auth";
import { passwordChangeSchema, profilePatchSchema } from "@/lib/schemas/auth";

export default function AccountSettings({ user }: { user: AuthUser }) {
  const router = useRouter();
  const [nickname, setNickname] = useState(user.nickname);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl ?? "");
  const [profileMessage, setProfileMessage] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setProfileMessage("");
    const parsed = profilePatchSchema.safeParse({ nickname, avatarUrl });
    if (!parsed.success) { setProfileMessage(parsed.error.issues[0]?.message ?? "请检查填写内容"); return; }
    setProfileBusy(true);
    try {
      const response = await fetch("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "保存失败");
      setProfileMessage("个人信息已保存"); router.refresh();
    } catch (error) { setProfileMessage(error instanceof Error ? error.message : "保存失败"); }
    finally { setProfileBusy(false); }
  };

  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setPasswordMessage("");
    if (newPassword !== confirmPassword) { setPasswordMessage("两次输入的新密码不一致"); return; }
    const parsed = passwordChangeSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) { setPasswordMessage(parsed.error.issues[0]?.message ?? "请检查密码"); return; }
    setPasswordBusy(true);
    try {
      const response = await fetch("/api/account/password", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "密码修改失败");
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setPasswordMessage("密码已修改，其他设备上的登录会话已退出");
    } catch (error) { setPasswordMessage(error instanceof Error ? error.message : "密码修改失败"); }
    finally { setPasswordBusy(false); }
  };

  return <main className="account-page">
    <div className="account-page-heading"><div><span className="account-eyebrow">ACCOUNT SETTINGS</span><h1>个人信息</h1><p>管理你的账号资料与登录密码。</p></div></div>
    <div className="account-settings-grid">
      <section className="account-panel">
        <div className="account-panel-heading"><UserRound size={17} /><div><h2>基本资料</h2><p>昵称和头像会展示在系统顶部导航中。</p></div></div>
        <form className="account-form" onSubmit={saveProfile}>
          <div className="account-avatar-editor">
            <div className="account-avatar-large">{avatarUrl ? <img src={avatarUrl} alt="当前头像" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /> : <UserRound size={30} />}</div>
            <span>头像预览</span>
          </div>
          <label><span>昵称</span><input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40} required /></label>
          <label><span>头像图片地址（选填）</span><div className="account-input-with-icon"><ImagePlus size={16} /><input type="url" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://example.com/avatar.png" /></div></label>
          <label><span>注册邮箱</span><div className="account-input-with-icon account-readonly"><Mail size={16} /><input value={user.email} readOnly aria-readonly="true" /></div><small>邮箱是账号唯一标识，注册成功后不可修改。</small></label>
          {profileMessage && <p className="account-feedback">{profileMessage}</p>}
          <button className="account-primary-button" disabled={profileBusy} type="submit"><Save size={15} />{profileBusy ? "正在保存…" : "保存个人信息"}</button>
        </form>
      </section>
      <section className="account-panel">
        <div className="account-panel-heading"><LockKeyhole size={17} /><div><h2>修改密码</h2><p>修改密码后，其他设备上的登录会话将自动失效。</p></div></div>
        <form className="account-form" onSubmit={changePassword}>
          <label><span>当前密码</span><input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required /></label>
          <label><span>新密码</span><input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" placeholder="至少10位，包含大小写字母和数字" required /></label>
          <label><span>确认新密码</span><input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required /></label>
          <small>密码至少10个字符，须包含大写字母、小写字母和数字。</small>
          {passwordMessage && <p className="account-feedback">{passwordMessage}</p>}
          <button className="account-primary-button" disabled={passwordBusy} type="submit"><ShieldCheck size={15} />{passwordBusy ? "正在修改…" : "修改密码"}</button>
        </form>
      </section>
    </div>
  </main>;
}
