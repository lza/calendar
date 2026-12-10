"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Sparkles } from "lucide-react";
import type { AuthUser } from "@/lib/schemas/auth";

function NavLink({ href, children, active }: { href: string; children: React.ReactNode; active: boolean }) {
  return <Link href={href} className={`account-nav-link global-nav-link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>{children}</Link>;
}

export default function SiteHeader({ user }: { user: AuthUser | null }) {
  const pathname = usePathname();
  const yearMatch = pathname.match(/^\/calendar\/(\d{4})/);
  const year = yearMatch ? Number(yearMatch[1]) : 2027;
  const onCalendar = pathname.startsWith("/calendar/");
  const calendarHref = `/calendar/${year}`;
  const personalFestivalsHref = `/calendar/${year}/festivals`;

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  return (
    <header className="site-header no-print global-site-header">
      <div className="header-inner global-header-inner">
        <Link className="brand" href={user ? calendarHref : "/login"} aria-label="雕刻时光首页">
          <span className="brand-icon"><CalendarDays size={19} /></span>
          <span>雕刻时光</span>
          <span className="brand-divider" />
          <span className="brand-subtitle">PRINTABLE CALENDAR</span>
        </Link>
        <div className="header-right global-header-right">
          <nav className="global-nav" aria-label="系统主菜单">
            {user ? <>
              <NavLink href={calendarHref} active={onCalendar && !pathname.endsWith("/festivals")}>日历</NavLink>
              {user.role === "USER" && <NavLink href={personalFestivalsHref} active={pathname.includes("/festivals")}>我的自定义节日</NavLink>}
              {user.role === "ADMIN" && <>
                <NavLink href="/admin/china-festivals" active={pathname.startsWith("/admin/china-festivals")}>中国节日库</NavLink>
                <NavLink href={"/admin/festivals?year=" + year} active={pathname.startsWith("/admin/festivals")}>公共自定义节日</NavLink>
                <NavLink href="/admin/holidays" active={pathname.startsWith("/admin/holidays")}>国家节假日管理</NavLink>
              </>}
              <Link className="account-nav-link global-help-link" href="/calendar/2027#help-section">使用说明</Link>
            </> : <>
              <Link className="account-nav-link global-nav-link" href="/login">登录</Link>
              <Link className="account-nav-link global-nav-link" href="/register">注册</Link>
            </>}
          </nav>
          {user && <span className="header-note global-user-note"><Sparkles size={14} /> {user.email}</span>}
          {user && <button className="account-nav-link account-logout" type="button" onClick={logout}>退出登录</button>}
        </div>
      </div>
    </header>
  );
}
