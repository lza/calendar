"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogOut, UserCircle, UserRound } from "lucide-react";
import type { AuthUser } from "@/lib/schemas/auth";
import { requestLogout } from "@/lib/logout-client";
type LogoutState = "idle" | "pending" | "http-failure" | "network-failure";
export default function AccountMenu({ user }: { user: AuthUser }) {
  const pathname = usePathname();
  const accountMenuRef = useRef<HTMLDetailsElement>(null);
  const logoutPendingRef = useRef(false);
  const [logoutState, setLogoutState] = useState<LogoutState>("idle");
  const [avatarUnavailable, setAvatarUnavailable] = useState(false);
  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const menu = accountMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      const menu = accountMenuRef.current;
      if (event.key === "Escape" && menu?.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  useEffect(() => {
    const menu = accountMenuRef.current;
    if (menu) menu.open = false;
    setLogoutState("idle");
  }, [pathname]);
  const logout = async () => {
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    setLogoutState("pending");
    const result = await requestLogout();
    if (result === "success") {
      window.location.assign("/login");
      return;
    }
    logoutPendingRef.current = false;
    setLogoutState(result);
  };
  return <details ref={accountMenuRef} className="global-account-menu">
    <summary className="global-account-trigger" aria-label="打开个人菜单" title="个人菜单">
      <span className="global-account-avatar">{user.hasAvatar && !avatarUnavailable
        ? <img src="/api/account/avatar" alt="" onError={() => setAvatarUnavailable(true)} />
        : <UserCircle size={18} />}</span>
      <span className="global-account-nickname">{user.nickname}</span>
      <span className="global-account-chevron" aria-hidden="true">⌄</span>
    </summary>
    <div className="global-account-dropdown">
      <Link href="/account" className="global-account-menu-item"><UserRound size={15} />个人信息</Link>
      <button type="button" className="global-account-menu-item global-account-logout" onClick={logout} disabled={logoutState === "pending"}>
        <LogOut size={15} />{logoutState === "pending" ? "正在退出…" : "退出登录"}
      </button>
      {logoutState === "http-failure" && <p className="global-account-error" role="alert">退出登录暂时不可用，请稍后重试。</p>}
      {logoutState === "network-failure" && <p className="global-account-error" role="alert">未能确认退出结果，请检查网络后刷新页面。</p>}
    </div>
  </details>;
}
