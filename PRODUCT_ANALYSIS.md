> **历史产品/技术分析快照（HISTORICAL / SUPERSEDED）**：本文保留早期 Calendar 产品和权限需求证据。涉及 Prisma 枚举、Prisma Migration、旧身份/授权实现的描述均不再是当前技术实施依据。当前架构、数据库、授权、审计和工程规则以 docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md 及其链接规范为准；Calendar 产品决策以 product-decision-register.md 和 Calendar 专项规范为准。

# 产品与权限设计说明

## 角色边界

- `USER`：登录后维护个人日历配置和个人自定义节日；只能读取/修改自己的 `CalendarSettings`、`CustomFestival`。
- `ADMIN`：管理全站共享的国家法定节日规则、国务院年度假期调休数据；只能由部署管理员初始化命令授予。
- 注册 API 不允许提交 role 字段，服务端无条件创建 `USER`；管理员导入 API 独立执行数据库角色校验。

## 账号流程

1. 邮箱+密码注册；密码采用 scrypt 加盐哈希。
2. 登录生成 256-bit 随机会话令牌，Cookie 为 HttpOnly/SameSite=Lax；数据库仅存 token 的 SHA-256 摘要。
3. 用户登出时撤销服务器会话并删除 Cookie。
5. 注册不提供管理员角色，不接受前端角色字段。

## 国家节假日数据的两类标准

### A. 法定节日规则文件

`kind: cn.statutory-holiday-rules`，`schemaVersion: 1`。记录国家/地区、规则版本、法规标题、发布机关、文号、发布日期、生效时间范围、来源 URL 和规则数组。

每条规则具有稳定 id、名称、适用范围、适用对象、法定休假时长和日期表达式。日期表达式有：
- `solar-fixed`：公历固定日；
- `lunar-fixed`：农历固定日，支持 offsetDays / durationDays / includeLeapMonth；
- `solar-term`：节气日期。

规则集按生效时间范围选择，支持法规修订后导入新版本而不覆盖审计历史。

### B. 年度放假调休文件

`kind: cn.annual-holiday-schedule`，`schemaVersion: 1`。记录年份、国务院通知标题、发布机关、文号、发布日期、来源 URL、连续放假区间和补班日期。国家+年份可保存多个版本，同一时刻只有一个当前发布版本。

日历日期优先级：调休补班 > 法定节日 > 年度放假区间 > 普通周末/工作日。年度通知的连续放假区间含其中周末，补班日期则覆盖周末和假期状态。

## 导入与发布机制

- 后台页面仅 ADMIN 可进入；两个导入 API 独立校验角色。
- 管理员可上传 YAML 文件，也可直接粘贴编辑文本。
- 浏览器端与服务端均由 YAML parser 解析并使用同一套 Zod Schema 严格校验；重复键和 YAML 别名会被拒绝。
- 检查 schemaVersion、国家代码、日期、区间合法性、重复节日 ID、重复补班日期、放假与补班重叠。
- 校验成功后使用数据库事务写入原始 YAML、结构化 JSON、导入人、导入时间和版本元数据。
- 年度安排切换当前版本时，历史版本保留且置为非当前。
- 法定规则按生效日期关闭前一版本区间，保留新旧版本时间线。

## 持久化模型

- `User`：邮箱、密码哈希、角色、账号审计时间。
- `AuthSession`：token hash、userId、过期时间。
- `CalendarSettings`：用户日历设置一对一。
- `CustomFestival`：用户自定义节日一对多。
- `StatutoryRuleSet`：国家法定规则版本历史。
- `AnnualHolidaySchedule`：每年的国务院放假调休通知版本历史。

## 可信来源与数据维护

内置现行法规规则以国务院令第795号（2024-11-10公布，2025-01-01施行）为依据。2027 年年度安排示例引用国办发明电〔2026〕10号（2026-11-05）。管理员更新文件时应逐项核对官方原始通知并保留 sourceUrl；应用不自动推测尚未发布的补班日期。

## 尚未包含的能力

- 邮箱验证码与邮箱验证、密码重置、MFA、第三方 OAuth/SSO。
- 地区/少数民族地方性节日数据管理。
- 导入前的只读差异预览、审批/双人复核、版本回滚按钮。
- 登录/注册接口的分布式速率限制；生产部署应由 API 网关/反向代理配置。


## 自定义节日的个人与公共可见范围（新增）

自定义节日由 `CustomFestival.scope` 明确区分：

- `PERSONAL`：普通用户个人节日，必须绑定 `userId`，仅该用户可见、编辑和删除。
- `PUBLIC`：系统管理员发布的公共节日，仍绑定创建管理员的 `userId` 以保留归属和审计信息，所有普通用户均可查看；普通用户不可编辑或删除。

服务器强制根据登录用户角色决定创建范围，忽略客户端提交的 scope，防止普通用户伪造公共节日。管理员在 `/admin/festivals` 管理全站公共节日；普通用户在 `/calendar/[year]/festivals` 管理个人节日并只读查看管理员公共节日。日历主页面通过同一数据查询合并“本人个人节日 + 管理员公共节日”，且继续受个人“显示自定义节日”开关控制。

新增 Prisma 枚举 `CustomFestivalScope` 和迁移 `20261203020000_custom_festival_visibility`。迁移将历史 ADMIN 用户名下的节日转为 PUBLIC，其他用户节日保持 PERSONAL。
