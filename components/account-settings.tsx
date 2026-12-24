"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Laptop, LockKeyhole, Mail, Save, UserRound, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { AuthUser } from "@/lib/schemas/auth";
import { passwordChangeSchema, profilePatchSchema } from "@/lib/schemas/auth";
import OpaqueRegistrationPrototype from "@/components/opaque-registration-prototype";
import OpaqueRecoveryCodes from "@/components/opaque-recovery-codes";
import { enrollCurrentBrowserDevice } from "@/lib/security/device-enrollment-client";

type CurrentSessionDeviceStatus = "UNBOUND" | "BOUND" | "INCONSISTENT";
type AccountDevice = {
  id: string; label: string | null; algorithm: string; status: "ACTIVE" | "REVOKED";
  credentialVersion: number; createdAt: string; lastSeenAt: string | null; revokedAt: string | null;
  isCurrentSession: boolean;
};

export default function AccountSettings({
  user,
  opaquePrototypeEnabled = false,
  deviceEnrollmentPrototypeEnabled = false,
  currentSessionDeviceStatus = "UNBOUND",
}: {
  user: AuthUser;
  opaquePrototypeEnabled?: boolean;
  deviceEnrollmentPrototypeEnabled?: boolean;
  currentSessionDeviceStatus?: CurrentSessionDeviceStatus;
}) {
  const router = useRouter();
  const [nickname, setNickname] = useState(user.nickname);
  const [hasAvatar, setHasAvatar] = useState(user.hasAvatar);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [profileMessage, setProfileMessage] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [deviceStatus, setDeviceStatus] = useState<CurrentSessionDeviceStatus>(currentSessionDeviceStatus);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceMessage, setDeviceMessage] = useState("");
  const [devices, setDevices] = useState<AccountDevice[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devicesMessage, setDevicesMessage] = useState("");
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);

  useEffect(() => { setDeviceStatus(currentSessionDeviceStatus); }, [currentSessionDeviceStatus]);

  useEffect(() => {
    if (!avatarFile) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(avatarFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setProfileMessage("");
    const parsed = profilePatchSchema.safeParse({ nickname });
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

  const uploadAvatar = async () => {
    if (!avatarFile) { setProfileMessage("请先选择头像图片"); return; }
    setAvatarBusy(true); setProfileMessage("");
    try {
      const form = new FormData(); form.set("avatar", avatarFile);
      const response = await fetch("/api/account/avatar", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "头像上传失败");
      setHasAvatar(true); setAvatarFile(null); setAvatarVersion(Date.now());
      setProfileMessage("头像已更新"); router.refresh();
    } catch (error) { setProfileMessage(error instanceof Error ? error.message : "头像上传失败"); }
    finally { setAvatarBusy(false); }
  };

  const deleteAvatar = async () => {
    setAvatarBusy(true); setProfileMessage("");
    try {
      const response = await fetch("/api/account/avatar", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "头像删除失败");
      setHasAvatar(false); setAvatarFile(null); setAvatarVersion(Date.now());
      setProfileMessage("头像已删除"); router.refresh();
    } catch (error) { setProfileMessage(error instanceof Error ? error.message : "头像删除失败"); }
    finally { setAvatarBusy(false); }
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

  const loadDevices = useCallback(async () => {
    setDevicesLoading(true); setDevicesMessage("");
    try {
      const response = await fetch("/api/account/devices", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.devices)) throw new Error(data.message ?? "设备列表读取失败");
      setDevices(data.devices as AccountDevice[]);
    } catch (error) {
      setDevicesMessage(error instanceof Error ? error.message : "设备列表读取失败");
    } finally { setDevicesLoading(false); }
  }, []);

  useEffect(() => {
    if (deviceEnrollmentPrototypeEnabled) void loadDevices();
  }, [deviceEnrollmentPrototypeEnabled, loadDevices]);

  const enrollDevice = async () => {
    setDeviceBusy(true); setDeviceMessage("");
    try {
      const result = await enrollCurrentBrowserDevice("当前浏览器");
      setDeviceStatus("BOUND");
      setDeviceMessage(result.localStatePersisted
        ? "当前登录会话已完成设备登记。"
        : "服务端已绑定当前会话，但浏览器未能保存登记标记。请勿重复登记，刷新页面确认状态。");
      router.refresh();
      await loadDevices();
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const messages: Record<string, string> = {
        DEVICE_ENROLLMENT_BROWSER_CAPABILITY_UNAVAILABLE: "当前浏览器缺少安全登记所需能力（WebCrypto、IndexedDB 或 Web Locks）。",
        DEVICE_ENROLLMENT_KEY_ALREADY_REGISTERED: "此浏览器已有已登记设备；当前版本尚未支持使用该设备密钥完成后续登录。",
        DEVICE_ENROLLMENT_STORED_KEY_INVALID: "本地设备密钥记录无效。为避免覆盖原有设备身份，已停止登记。",
        DEVICE_ENROLLMENT_START_REJECTED: "设备登记挑战签发失败，请确认当前会话尚未绑定设备后重试。",
        DEVICE_ENROLLMENT_FINISH_REJECTED: "设备登记证明未通过或挑战已失效，请重新尝试。",
        DEVICE_ENROLLMENT_PRIVATE_KEY_EXPORTABLE: "浏览器未能创建不可导出的设备私钥，已停止登记。",
      };
      setDeviceMessage(messages[code] ?? "设备登记失败，请稍后重试。");
    } finally { setDeviceBusy(false); }
  };

  const revokeDevice = async (device: AccountDevice) => {
    setRevokingDeviceId(device.id); setDevicesMessage("");
    try {
      const response = await fetch(`/api/account/devices/${encodeURIComponent(device.id)}`, {
        method: "DELETE", cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "设备撤销失败");
      if (data.currentSessionRevoked === true) {
        setDeviceMessage("当前设备已撤销，正在退出当前登录会话。");
        router.replace("/login");
        router.refresh();
        return;
      }
      setDevicesMessage("设备已撤销，关联登录会话已失效。");
      await loadDevices();
    } catch (error) {
      setDevicesMessage(error instanceof Error ? error.message : "设备撤销失败");
    } finally { setRevokingDeviceId(null); }
  };

  const shownAvatar = previewUrl ?? (hasAvatar ? `/api/account/avatar?v=${avatarVersion}` : null);

  return <main className="account-page">
    <div className="account-page-heading"><div><h1>个人信息</h1><p>管理你的账号资料与登录密码。</p></div></div>
    <div className="account-settings-grid">
      <section className="account-panel">
        <div className="account-panel-heading"><UserRound size={17} /><div><h2>基本资料</h2><p>昵称和头像会展示在系统顶部导航中。</p></div></div>
        <form className="account-form" onSubmit={saveProfile}>
          <div className="account-avatar-editor">
            <div className="account-avatar-large">
              {shownAvatar ? <img src={shownAvatar} alt="当前头像预览" /> : <UserRound size={30} />}
              <input
                id="account-avatar-file"
                className="account-avatar-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="选择新的头像图片"
                onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)}
              />
              <label className="account-avatar-change" htmlFor="account-avatar-file">
                <Camera size={20} />
                <span>更换头像</span>
              </label>
            </div>
            <div>
              <div>头像预览</div>
              <small>悬浮头像并点击相机即可更换，支持 JPG、PNG、WebP，最大 2 MB。</small>
              {avatarFile && <small className="account-avatar-filename">{avatarFile.name}</small>}
            </div>
          </div>
          <div className="account-avatar-upload">
            <div className="account-avatar-actions">
              <button className="account-secondary-button" type="button" onClick={uploadAvatar} disabled={avatarBusy || !avatarFile}><Upload size={14} />{avatarBusy ? "正在上传…" : "上传头像"}</button>
              {hasAvatar && <button className="account-secondary-button danger" type="button" onClick={deleteAvatar} disabled={avatarBusy}><Trash2 size={14} />删除头像</button>}
            </div>
          </div>
          <label><span>昵称</span><input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40} required /></label>
          <label><span>注册邮箱</span><div className="account-input-with-icon account-readonly"><Mail size={16} /><input value={user.email} readOnly aria-readonly="true" /></div><small>邮箱是账号唯一标识，注册成功后不可修改。</small></label>
          {profileMessage && <p className="account-feedback" role="status">{profileMessage}</p>}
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
          {passwordMessage && <p className="account-feedback" role="status">{passwordMessage}</p>}
          <button className="account-primary-button" disabled={passwordBusy} type="submit"><ShieldCheck size={15} />{passwordBusy ? "正在修改…" : "修改密码"}</button>
        </form>
      </section>
      {deviceEnrollmentPrototypeEnabled && <section className="account-panel">
        <div className="account-panel-heading"><Laptop size={17} /><div><h2>当前浏览器设备</h2><p>为当前登录会话登记设备公钥，私钥仅保存在此浏览器。</p></div></div>
        <div className="account-form">
          {deviceStatus === "BOUND" && <p className="account-feedback" role="status">当前登录会话已绑定此浏览器设备。</p>}
          {deviceStatus === "UNBOUND" && <p className="account-field-note">当前会话尚未绑定设备。</p>}
          {deviceStatus === "INCONSISTENT" && <p className="account-feedback" role="alert">当前会话的设备关联状态不一致，暂不允许重新登记。</p>}
          {deviceStatus === "UNBOUND" && <button className="account-primary-button" type="button" onClick={enrollDevice} disabled={deviceBusy}><ShieldCheck size={15} />{deviceBusy ? "正在登记…" : "登记此浏览器设备"}</button>}
          {deviceMessage && <p className="account-feedback" role="status">{deviceMessage}</p>}
          <div className="account-device-list" aria-live="polite">
            <div className="account-device-list-heading"><strong>已登记设备</strong>{devicesLoading && <small>正在读取…</small>}</div>
            {!devicesLoading && devices.length === 0 && <small>尚无登记设备。</small>}
            {devices.map((device) => <div className="account-device-row" key={device.id}>
              <div className="account-device-info">
                <strong>{device.label || "未命名设备"}{device.isCurrentSession && <span className="account-device-current">当前会话</span>}</strong>
                <small>{device.algorithm} · 登记于 {new Date(device.createdAt).toLocaleString("zh-CN")}</small>
                <small>最后活动：{device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString("zh-CN") : "暂无记录"}</small>
              </div>
              <div className="account-device-actions">
                <span className={device.status === "ACTIVE" ? "account-device-status active" : "account-device-status"}>{device.status === "ACTIVE" ? "正常" : "已撤销"}</span>
                {device.status === "ACTIVE" && <button className="account-secondary-button danger" type="button" onClick={() => revokeDevice(device)} disabled={revokingDeviceId !== null}>{revokingDeviceId === device.id ? "正在撤销…" : "撤销"}</button>}
              </div>
            </div>)}
          </div>
          {devicesMessage && <p className="account-feedback" role="status">{devicesMessage}</p>}
          <small>此功能仍处于技术验证阶段，只绑定当前登录会话；其他登录会话尚未切换为设备密钥认证。</small>
        </div>
      </section>}
      {opaquePrototypeEnabled && <>
        <OpaqueRegistrationPrototype email={user.email} />
        <OpaqueRecoveryCodes email={user.email} />
      </>}
    </div>
  </main>;
}
