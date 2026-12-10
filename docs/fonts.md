# Noto Sans SC 本地字体资源

项目使用 Google Fonts 官方 CSS API 提供的 Noto Sans SC 字符频率子集。每个 WOFF2 文件都带有对应的 `unicode-range`，浏览器只请求当前页面实际需要的字符切片；变量字重范围为 100–900。

## 同步字体资源

开发者主动更新字体资源时执行：

```bash
pnpm fonts:sync
```

该命令会在开发阶段访问 Google Fonts，下载官方 WOFF2 子集和 SIL Open Font License，并生成：

- `public/fonts/noto-sans-sc/subset-*.woff2`
- `public/fonts/noto-sans-sc/OFL.txt`
- `public/fonts/noto-sans-sc/manifest.json`
- `app/fonts.generated.css`

同步脚本会校验切片数量（至少 80 片）、WOFF2 文件大小及 CSS 必需字段，避免把不完整字体集写入项目。生成的字体文件和 CSS 必须一并提交 Git。

生产运行时不执行同步脚本，也不请求 Google Fonts；字体仅从本站 `/fonts/noto-sans-sc/` 路径加载。首次接入 PR 会由 GitHub Actions 执行一次同步并将资源提交到 PR 分支；之后开发者仍可按需手动运行命令更新。
