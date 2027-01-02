import { db } from "@/lib/db/client";
import type { Metadata } from "next";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import { getCurrentUser } from "@/lib/session";
import { authUserSchema } from "@/lib/schemas/auth";

export const metadata: Metadata = {
  title: "雕刻时光 · 可打印日历",
  description: "自定义公历、农历、节气与节日信息，生成可打印的全年日历。",
  icons: {
    icon: "/favicon.svg",
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const resolvedUser = await getCurrentUser(db);
  const user = resolvedUser === null ? null : authUserSchema.parse(resolvedUser);
  return (
    <html lang="zh-CN">
      <body><SiteHeader user={user} />{children}</body>
    </html>
  );
}
