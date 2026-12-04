import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "雕刻时光 · 可打印日历",
  description: "自定义公历、农历、节气与节日信息，生成可打印的全年日历。",
  icons: {
    icon: "/favicon.svg",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
