# 雕刻时光｜Next.js 全栈日历项目

> 项目架构、工程质量、数据库/API 契约和研发交付的唯一规范入口：[全局架构规范索引](docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md)。当前 ORM 为 Drizzle + drizzle-zod；历史 Prisma Migration 只读归档，不参与初始化或部署。

基于 Next.js App Router、React、TypeScript、Tailwind CSS 4、Drizzle ORM 0.45、PostgreSQL 和 Zod 的可打印全年日历应用。支持公历/农历、节气、中国法定节日、国务院年度调休、个人自定义节日、SVG/PNG/打印导出，以及注册登录和角色权限。

## 核心功能

### 普通用户（USER）
- 邮箱注册、登录、退出登录。
- 独立的个人日历配置：年份、纸张、方向、周起始日、农历格式、显示开关和主题颜色。
- 全年预览表头显示对应农历干支与生肖年份（例如“农历丁未羊年”）；各月标题显示当月周一至周五的日期数量。该数量仅按星期计算，不扣除法定节假日，也不将周末调休补班计入。
- 自定义节日 CRUD：名称、开始日期、结束日期、创建时间和更新时间；每条个人节日绑定当前用户。
- 数据隔离：普通用户只能修改、删除自己的个人节日；日历与列表中可以查看管理员发布的公共节日，但不能修改或删除。
- 自定义节日独立显示开关；个人节日和公共节日均使用当前用户的日历主题颜色。
- 个人设置和节日数据写入 PostgreSQL。

### 系统管理员（ADMIN）
- 管理员可进入 `/admin/china-festivals` 维护中国节日公共规则，进入 `/admin/festivals` 管理全站公共自定义节日，并在 `/admin/holidays` 管理国家法定节日规则及年度调休安排。
- 管理员创建的自定义节日由服务器强制标记为 `PUBLIC`，对所有普通用户可见；管理员可以维护所有公共节日。
- 导入国家法定节日规则 YAML。
- 导入国务院年度放假调休 YAML。
- 查看导入版本历史、生效状态、法规/通知依据。
- 服务端再次校验管理员角色；普通用户无法访问管理 API。
- 普通注册接口只能创建 `USER`，不会接受客户端传入角色。

### 国家级节假日数据
- 法定节日规则与年度调休安排分开管理、分开导入。
- 法定节日规则支持公历固定日、农历日期（含偏移和连续天数）、节气规则。
- 规则集按 `effectiveFrom` / `effectiveTo` 生效区间进行版本选择。
- 年度调休安排支持多段连续放假区间与补班日期；补班优先级高于周末和放假区间。
- YAML 原文、版本号、来源文件信息、导入人和导入时间留档。

## 技术栈

- Next.js 16 App Router / React 19 / TypeScript（ESM 项目）
- Tailwind CSS 4
- Drizzle ORM 0.45 + PostgreSQL (`node-postgres` Pool)
- Zod 4：前端表单、API 请求、查询参数、YAML 解析结果和数据库输出校验
- `yaml`：人类可读的 YAML 配置解析
- `lunar-javascript`：农历及节气计算
- Node.js `scrypt`：密码哈希；随机会话令牌只以 SHA-256 摘要存储在数据库

## 环境要求

- Node.js 24 或更高版本
- PostgreSQL 16

## 本地开发调试（推荐方式）

本地开发使用**本机安装并运行的 PostgreSQL**，Next.js 和 Drizzle 直接通过 `DATABASE_URL` 连接数据库。此流程不依赖 Docker 或 Docker Compose。

### 1. 环境要求

- Node.js 24 或更高版本
- Corepack / pnpm 10.12.1
- PostgreSQL 16

检查版本：

```bash
node -v
corepack --version
pnpm -v
psql --version
```

启用项目指定的 pnpm 版本：

```bash
corepack enable
corepack prepare pnpm@10.12.1 --activate
```

### 2. 启动本机 PostgreSQL

macOS（Homebrew 安装的 PostgreSQL 16）：

```bash
brew services start postgresql@16
brew services list
```

Linux（systemd）：

```bash
sudo systemctl enable --now postgresql
sudo systemctl status postgresql
```

如果 PostgreSQL 已经安装并运行，跳过安装和启动步骤即可。

### 3. 创建本地数据库用户和数据库

使用 PostgreSQL 管理员连接默认的 `postgres` 数据库。

macOS（Homebrew 默认本机管理员角色）：

```bash
psql -d postgres
```

Linux：

```bash
sudo -u postgres psql -d postgres
```

在 psql 中执行以下 SQL（首次创建时执行；如果角色或数据库已存在，只需按需执行 `ALTER ROLE` / `ALTER DATABASE`）：

```sql
CREATE ROLE calendar WITH LOGIN PASSWORD 'calendar_dev_password';
CREATE DATABASE calendar OWNER calendar;
```

如果角色已存在，更新密码：

```sql
ALTER ROLE calendar WITH LOGIN PASSWORD 'calendar_dev_password';
ALTER DATABASE calendar OWNER TO calendar;
```

退出 psql：

```sql
\q
```

验证数据库连接：

```bash
psql "postgresql://calendar:calendar_dev_password@localhost:5432/calendar"
```

### 4. 配置环境变量

在项目根目录执行：

```bash
cp .env.example .env
```

Windows PowerShell：

```powershell
Copy-Item .env.example .env
```

编辑 `.env`，保留模板中的字段，通过 `DATABASE_URL` 配置本机 PostgreSQL：

```dotenv
DATABASE_URL="postgresql://calendar:calendar_dev_password@localhost:5432/calendar"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="替换为强密码"
```

`ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 仅在显式执行 `pnpm db:seed-admin` 时使用。项目当前使用服务器生成的随机会话令牌，不需要额外的 `SESSION_SECRET`。不要提交真实的 `.env` 或密码。

### 5. 安装依赖并初始化数据库

在项目根目录执行：

```bash
pnpm install
pnpm db:init
```

`pnpm db:init` 是标准初始化入口，依次执行：

1. `drizzle-kit migrate`：应用已提交的 Drizzle SQL migrations。
2. 初始化内置中国节日数据（可重复执行）。

该命令不会清空数据库，也不会创建或重置管理员密码。首次需要管理员账号时，单独执行：

```bash
pnpm db:seed-admin
```

注意：该命令会将 `.env` 中对应邮箱的账号提升为管理员，并更新该账号密码；只在首次初始化或明确需要重置管理员密码时执行。

### 6. 启动和检查项目

启动开发服务器：

```bash
pnpm dev
```

打开：

- 日历：`http://localhost:3000/calendar/2027`
- 中国节日公共库（管理员）：`http://localhost:3000/admin/china-festivals`
- 公共自定义节日（管理员）：`http://localhost:3000/admin/festivals`
- 国家节假日及年度调休（管理员）：`http://localhost:3000/admin/holidays`

代码检查、测试和生产构建：

```bash
pnpm check
```

常用数据库操作：

```bash
pnpm db:migrate                       # 生成新的 Drizzle SQL migration
pnpm db:deploy                         # 仅应用已提交的迁移
pnpm db:seed-festivals                 # 单独补齐/更新中国节日数据
pnpm db:studio                         # 打开 Drizzle Studio
```

### 7. 破坏性重置本地数据库

只有明确需要**删除当前数据库中的全部业务数据并从迁移重新建立结构**时，才执行：

```bash
pnpm db:reset
```

该命令先校验显式数据库目标，再删除并重建当前 `DATABASE_URL` 指向的测试数据库 schema，重新执行全部 Drizzle migrations 并初始化中国节日数据。用户账号、管理员账号、登录会话、个人日历设置、自定义节日、法定节日规则和年度调休导入版本都会丢失。管理员账号如需恢复，重置后再执行 `pnpm db:seed-admin`。

**执行前务必确认 `.env` 中的 `DATABASE_URL` 指向本地开发数据库。不要对生产数据库执行此命令。** 需要保留数据时，不要使用 `db:reset`，日常升级只运行 `pnpm db:init`。

停止本机 PostgreSQL（不会删除数据库数据）：

```bash
# macOS
brew services stop postgresql@16

# Linux
sudo systemctl stop postgresql
```

## Git 版本控制与交付

仓库已提供 `.gitignore`、`.gitattributes` 和 `.editorconfig`。不要提交真实 `.env`、数据库备份、管理员密码、Session/Token 或密钥文件。

本项目使用功能分支 + Pull Request 交付；不得直接修改受保护主分支。CI 只负责验证，不自动提交或推送代码。所有源代码、锁文件和文档由授权开发者/助手通过 Git commit 控制，并通过 PR 审查。不要用 ZIP 作为代码交付方式。

具体分支、PR、CI、提交权限和跨对话执行要求见 [全局研发交付规范](docs/architecture/development-and-delivery-governance.md)。

## 账号与权限设计

`User.role` 是数据库枚举 `USER | ADMIN`。公开注册 API 固定创建 `USER`；只有命令行 `db:seed-admin` 可初始化管理员角色。页面访问和所有管理 API 都在服务端检查数据库中的角色。自定义节日额外使用 `CustomFestival.scope` 区分 `PERSONAL | PUBLIC`：普通用户创建时服务端强制设为 `PERSONAL`；管理员创建时服务端强制设为 `PUBLIC`。普通用户列表查询采用“本人 PERSONAL + 管理员 PUBLIC”，不会返回其他普通用户的记录；管理员可管理全部 PUBLIC 数据。数据库迁移会把旧版本中由 ADMIN 创建的节日升级为 PUBLIC，并保留普通用户旧节日的 PERSONAL 私有属性。

登录成功后生成 256-bit 随机会话令牌：浏览器仅持有 `HttpOnly`、`SameSite=Lax` Cookie，数据库只保存令牌的 SHA-256 摘要和过期时间。密码通过 Node.js `scrypt` 加盐哈希，不保存明文。

旧版匿名身份兼容代码已移除：不再读取 `calendar_profile` Cookie，不再提供 `/api/session` 旧入口，也不再把匿名个人空间认领或迁移到注册账号。旧版 Cookie 会被忽略；现有正式账号的 `calendar_auth` 登录会话和数据库会话记录不受影响。升级时可以从本地 `.env` 中删除以前配置的 `SESSION_SECRET`，应用不再读取该变量。

为避免升级时无确认地丢失旧匿名日历数据，本次不自动删除数据库中可能残留的 `email IS NULL` 历史用户记录及其关联数据；这些记录不再能登录、认领或被应用读取。确需清理时，应先备份数据库，再单独审核并执行清理。

账号体系只支持正式注册账户。旧版本中没有绑定邮箱账号的匿名个人空间不再支持认领或自动迁移；为避免未经确认的数据丢失，数据库中可能残留的历史匿名记录不会由本次升级自动删除，但应用不会再读取或使用它们。需要清理时，请先备份数据库并单独审核相关记录。

当前为邮箱+密码账号体系，尚未集成邮箱验证码、密码找回、第三方 OAuth、企业 SSO 或多因素认证。生产部署还应在反向代理/API 网关配置登录、注册和导入接口的速率限制，启用 HTTPS，并定期备份 PostgreSQL。

## 两种国家级 YAML 标准格式

文件位于 `data/holiday-standards/`；管理员页面可下载标准格式说明和示例，静态下载地址位于 `/holiday-standards/`。

### 1. 国家法定节日规则

基础示例：`data/holiday-standards/statutory-rules.cn.yaml`  
2027 年适用版本：`data/holiday-standards/statutory-rules.cn.2027.yaml`（可直接导入管理员后台）。

2027 年版本依据国务院令第795号修订的《全国年节及纪念日放假办法》，法规自2025-01-01起施行。`version: "2027-01-01"` 表示本次导入包的版本标识，不代表2027年发生了新的法规修订。该文件包含7项全体公民法定节日规则和4项部分公民放假规则；2027年具体连休、调休及补班日期仍应使用独立的 `annual-schedule.cn.2027.yaml`。

顶层结构：

```yaml
kind: cn.statutory-holiday-rules
schemaVersion: 1
country: CN
version: "2025-01-01"
title: "全国年节及纪念日放假办法（2024年修订）"
legalBasis:
  authority: "中华人民共和国国务院"
  documentNo: "中华人民共和国国务院令第795号"
  issuedAt: "2024-11-10"
  effectiveFrom: "2025-01-01"
  sourceUrl: "https://app.www.gov.cn/govdata/gov/202411/12/521605/article.html"
rules:
  - id: new-year
    name: "元旦"
    scope: all-citizens
    durationMinutes: 480
    dateRule:
      type: solar-fixed
      month: 1
      day: 1
      offsetDays: 0
      durationDays: 1
```

`dateRule.type` 支持：
- `solar-fixed`：公历固定月日。
- `lunar-fixed`：农历月日，支持 `offsetDays`（例如除夕相对正月初一为 -1）、`durationDays` 和 `includeLeapMonth`。
- `solar-term`：二十四节气标准名称（如清明），可设置日期偏移与连续天数。未知节气名会被拒绝。

公历固定月日会检查日期组合是否真实存在（允许 2 月 29 日）；日期和字符串字段都会执行严格校验，未定义字段不能混入。

`scope`：`all-citizens` 或 `partial-citizens`。部分公民节日必须提供 `beneficiary`。`durationMinutes` 使用 `240`（半天）或 `480`（一天）；全体公民节日必须为 `480`，部分公民节日须填写适用人群。

### 2. 国务院年度放假调休数据

示例：`data/holiday-standards/annual-schedule.cn.2027.yaml`

顶层结构：

```yaml
kind: cn.annual-holiday-schedule
schemaVersion: 1
country: CN
year: 2027
version: "2027.1"
title: "国务院办公厅关于2027年部分节假日安排的通知"
notice:
  authority: "国务院办公厅"
  documentNo: "国办发明电〔2026〕10号"
  issuedAt: "2026-11-05"
  sourceUrl: "https://big5.www.gov.cn/gate/big5/www.gov.cn/zhengce/content/202611/content_7085101.htm"
holidayPeriods:
  - name: "春节"
    startDate: "2027-02-05"
    endDate: "2027-02-13"
makeupWorkdays:
  - "2027-01-31"
  - "2027-02-14"
```

`holidayPeriods` 是国务院通知确定的放假连续区间（包含区间中的周末）；`makeupWorkdays` 是通知明确要求上班的日期。补班日期不得和假期区间重叠。导入时校验所有日期属于声明年份、结束日不早于开始日、补班日期不重复。

两种文件均采用 `schemaVersion: 1`。文件结构升级时应新增版本化 Schema 与迁移逻辑，不能直接改变既有版本字段含义。

## 管理员导入操作

1. 用管理员账号登录，进入 `/admin/holidays`。
2. 下载对应 YAML 示例，在文本编辑器中按政府正式通知修改。
3. 上传 `.yaml` / `.yml` / `.txt` 文件，或直接粘贴 YAML 文本。
4. 点击“校验并导入”。浏览器端和服务端分别使用 YAML parser + Zod 严格校验字段、枚举、日期、区间和重复项；重复键及 YAML 别名会被拒绝。
5. 成功后保存原始 YAML 和结构化 JSON；年度安排按国家+年份切换当前版本，法定规则按生效时间范围维护版本时间线。
6. 管理后台保留历史版本和当前生效标识。

## API 摘要

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/auth/register` | 公开 | 注册普通用户 |
| POST | `/api/auth/login` | 公开 | 登录 |
| POST | `/api/auth/logout` | 登录 | 退出并撤销会话 |
| PATCH | `/api/settings` | USER/ADMIN | 保存当前用户日历设置 |
| GET/POST | `/api/festivals` | USER/ADMIN | USER 查询个人节日+管理员公共节日并创建个人节日；ADMIN 查询公共节日并创建公共节日 |
| PATCH/DELETE | `/api/festivals/[id]` | USER/ADMIN | USER 仅修改/删除自己的 PERSONAL；ADMIN 管理 PUBLIC |
| POST | `/api/admin/holiday-rules/import` | ADMIN | 导入国家法定节日规则 |
| POST | `/api/admin/annual-schedules/import` | ADMIN | 导入年度放假调休安排 |

所有 API 请求体均通过 Zod `safeParse` 校验，路径 ID、查询参数也会校验；数据库输出在返回客户端或用于日历计算前再次解析。

## 目录结构

```text
app/
  api/auth/                  # 注册、登录、退出
  api/admin/                 # 管理员国家节假日导入 API
  admin/holidays/            # 管理员导入与版本历史页面
  login/ register/           # 账号入口
  calendar/[year]/           # 日历及普通用户的自定义节日页面
  admin/festivals/           # 管理员公共自定义节日管理
components/
  auth-form.tsx
  admin-holiday-manager.tsx
  calendar-studio.tsx
  festival-manager.tsx
lib/
  schemas/                   # 日历、认证、导入标准 Zod Schema
  server/holiday-import.ts   # YAML 解析
  session.ts                 # 正式账号随机令牌会话管理
  holiday-data.ts            # 按年份装载生效规则及年度通知
drizzle/
  migrations/                  # Drizzle baseline 与前向 SQL migrations
archive/
  prisma-migrations/           # 只读历史 SQL 与 migration lock metadata
data/holiday-standards/      # 可人工编辑的官方数据标准示例
scripts/seed-admin.ts        # 管理员初始化命令
.gitignore                   # 忽略依赖、构建产物、密钥和本地备份
.gitattributes               # 统一文本换行符及二进制文件识别
.editorconfig                # 统一编辑器缩进与编码规则
```

## 验证说明

项目 CI 对每个提交执行 TypeScript 类型检查、数据库静态策略、PostgreSQL 集成测试和 Next.js 生产构建；测试数据库通过受保护的 `pnpm db:deploy` 应用已提交的 Drizzle migrations，再执行系统数据幂等初始化。历史 Prisma migrations 仅作为只读 SQL 证据保存在 `archive/prisma-migrations/`，不会参与初始化、升级或部署。

## 生产部署状态

项目当前处于研发与技术验证阶段，尚未批准正式生产部署。旧版 Docker Compose 一键部署说明不再作为当前生产部署指令；不得据此在真实生产环境创建数据库、执行 Migration、seed 管理员或发布镜像。

当前正式技术方向是云厂商中立的 OCI/Serverless Container 运行架构，但技术验证阶段的普通 PR/Push CI 不构建或发布应用 OCI 镜像。只有用户明确批准真实生产部署验证/发布时，才启用独立的 OCI 构建、制品证明、Migration Job、备份恢复、密钥和部署验收流程。

生产部署前置条件包括：全局审计完整性门槛、授权/Execution Fence、独立 SSO 与 Calendar 数据库、可验证备份恢复、生产迁移审批、运行时 Secret 与网络配置、回滚方案及目标环境验收。当前均不得因旧脚本存在而视为已完成。

本地开发继续使用本机 PostgreSQL，不依赖 Docker Compose。CI 使用 PostgreSQL 16 Alpine 隔离服务容器。不要通过上传 ZIP 部署；未来部署应使用经审查的 Git commit 和经过批准的制品 digest。

## CI 验收

CI 将 Drizzle 迁移与业务质量门合并在同一个 PostgreSQL 16 service 和一次依赖安装中：执行 runtime/lifecycle 契约、空库 baseline + catalog fingerprint、前向 migration 失败回滚/重试、正式 `pnpm db:deploy` 幂等性、28 个历史 Prisma SQL 文件 SHA-256 归档校验、静态数据库策略、无物理 FK/Trigger、Unit + PostgreSQL integration 和 Next.js production build。独立 Catalog Audit / Dependency Probe 工作流不再重复启动数据库或安装依赖；必要门禁仍保留在主质量门。
