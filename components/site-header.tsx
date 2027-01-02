"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays } from "lucide-react";
import type { AuthUser } from "@/lib/schemas/auth";
import AccountMenu from "@/components/account-menu";
function NavLink({ href, children, active }: { href: string; children: React.ReactNode; active: boolean }) {
  return <Link href={href} className={`account-nav-link global-nav-link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>{children}</Link>;
}
/** Calendar navigation shell; SSO account/session presentation is isolated in AccountMenu. */
export default function SiteHeader({ user }: { user: AuthUser | null }) {
  const pathname = usePathname();
  const candidateYear = Number(pathname.split("/")[2]);
  const year = Number.isInteger(candidateYear) && candidateYear >= 1900 && candidateYear <= 2100 ? candidateYear : 2027;
  const onCalendar = pathname.startsWith("/calendar/");
  const calendarHref = `/calendar/${year}`;
  const personalFestivalsHref = `/calendar/${year}/festivals`;
  return <header className="site-header no-print global-site-header">
    <div className="header-inner global-header-inner">
      <Link className="brand" href={user ? calendarHref : "/login"} aria-label="雕刻时光首页">
        <span className="brand-icon"><CalendarDays size={19} /></span><span>雕刻时光</span><span className="brand-divider" /><span className="brand-subtitle">PRINTABLE CALENDAR</span>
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
          </> : <><Link className="account-nav-link global-nav-link" href="/login">登录</Link><Link className="account-nav-link global-nav-link" href="/register">注册</Link></>}
        </nav>
        {user && <AccountMenu user={user} />}
      </div>
    </div>
  </header>;
}
