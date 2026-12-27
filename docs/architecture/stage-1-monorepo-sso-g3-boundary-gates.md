# 阶段 1 G3：Monorepo 边界静态门禁与变更影响验证

> 状态：**DESIGN BASELINE COMPLETE / IMPLEMENTATION IN_PROGRESS**
> 适用范围：仅阶段 1 G0 冻结的 Monorepo / SSO 总体架构边界。本文定义 G3 可自动验证的边界与门禁，不创建 workspace、不移动业务代码、不建立真实 SSO/Calendar package，也不授权阶段 1 G4 运行实现。
> 前置：阶段 1 G0、G1、G2 均已完成；G2 收口提交 1854c61539a98e8eb757070a200ca0caf8af892e 的 PR Shared CI Run 52073511071 / Job 161013491253 success。

## 1. G3 目标与非目标
G3 将 G2 已追踪的七项 G0 边界要求转化为可重复、可负向验证的静态门禁，并接入既有 .github/workflows/ci-checks.yml。每一条规则必须有明确输入与允许规则、合法 fixture、违规 fixture、真实仓库扫描结果及 Shared CI 强制执行步骤。
**本阶段允许：** 新增只读扫描脚本、纯策略模块、fixture、单元测试、现有 Shared CI step、G3 规范和中央追踪证据。
**本阶段禁止：** 创建 apps/* / packages/*、移动或重命名业务源码、拆分 package/数据库/部署、引入 SSO runtime/PEP/PDP 实现、建立 per-app 独立构建/发布流水线，或提前完成阶段 6/7/8/10 的工作。

## 2. 门禁范围
### 2.1 Package manifest 与依赖图
- 解析 pnpm workspace 清单及每个 package 的 package.json；当前仓库仍是单根 package，因此扫描器必须显式支持 root-only pre-monorepo 模式，不得因目标 workspace 尚未在 G4 创建而误报。
- package name 必须唯一；workspace dependency 必须解析到真实 package；不允许未知 workspace package、循环依赖或依赖方向违规。
- 目标允许依赖方向沿用 G0：apps → contracts/SDK；SDK → contracts；contracts 仅依赖纯类型/schema 能力；任何 package 不得依赖另一个 app。
- 不允许通过根 package 的隐式 alias 或相对路径跨越未来 app/package 边界。
- 对已声明 `exports` 的 workspace package，禁止通配符导出、混合 subpath/condition 层级和无目标导出；`./browser` / `./client` 不得指向 server/DB/secret 目标，`./server` 不得指向 browser/client 目标。
- 对可解析到仓库源码的 package export target，browser/server import graph 必须沿导出映射继续扫描传递依赖；JS specifier 映射到 TS/TSX 源文件时也必须追踪。
- 跨 package bare import 必须同时满足源 package manifest 声明 `workspace:` dependency、目标 package 显式 exports 对应 subpath；browser/client 入口不得导入 `./server`，server 入口不得导入 `./browser` / `./client`。client 根导入仅在目标 root export 明确提供 browser/client condition 时允许。

### 2.2 Source import 与领域边界
- 扫描 TS/TSX/JS/JSX 的静态 import、export-from、动态 import 和 require 字面量。
- 对未来 apps/sso 与 apps/calendar，拒绝任意跨 app 源码导入；拒绝 app 对 app 的 package dependency；仅允许通过已批准的 contracts/SDK package name 建立跨应用契约。
- 拒绝 contracts/SDK 反向导入 app 源码；拒绝循环依赖。
- 对当前 root-only 仓库，保留既有 @/* 解析语义，不将普通根内相对引用误判为跨 app 导入。

### 2.3 Browser / server 边界
- browser/client 入口不得导入 server-only 模块、数据库驱动/ORM、Node-only 内建模块、服务端密钥/环境配置或 SSO server implementation。
- server entry 可使用 server-only 模块；browser entry 必须通过 package exports 的 browser/client 子路径解析。
- 对 use client 文件及 browser/client exports 做传递依赖扫描，不能只检查直接 import。
- 扫描器不得把字符串、注释、类型文本或测试 fixture 中的普通示例误判为运行时代码；应使用 TypeScript AST，而非简单正则。
- 本门禁只验证 import/打包边界，不代替阶段 2/8 的 PEP/PDP 运行时授权和审计语义测试。

### 2.4 Change-impact / required-job coverage
- 由一个纯函数将 Git changed paths 映射到受影响 package/app 及其依赖消费者；根级共享配置、锁文件、CI workflow、全局规范变更必须触发全局 Shared CI。
- 每个被影响 package 必须出现在 workflow 计算出的 required package/job 集合中；漏选、未知 package、无 job owner 或仅因路径未识别而跳过必须失败。
- root-only 模式下当前 root package 必须始终被选中；G4 创建 workspace 后，同一策略自动按 manifest 解析，不另建第二套状态系统。
- G3 只验证影响计算和 job coverage contract；真正的 per-app job 执行、独立数据库与部署隔离留在 G4/阶段 6/7/10。

### 2.5 CI integration
- 只扩展 .github/workflows/ci-checks.yml 现有 reusable workflow，不新增平行质量门禁 workflow。
- CI 在 typecheck / unit / integration / build 之前执行边界静态检查与 fixture tests；任一扫描失败或 required-job coverage 不完整即 fail closed。
- 继续沿用现有 PR/Push workflow 的 reusable workflow 复用方式；不引入自动提交、不改变 OCI 策略、不改变 PR 生命周期。

## 3. 失败语义与例外
- 无法解析 workspace manifest、package metadata、import specifier 或 changed-path 映射时，受影响目标不得被静默跳过；对不支持的语法明确失败并报告文件与位置。
- 未知 package、循环依赖、跨 app 源码 import、contracts 反向导入 app、browser 引入 server-only/DB/secret、漏选 required job 均为硬失败。
- 不允许通过忽略目录、路径白名单或注释绕过规则。确有必要的例外必须先按全局例外治理登记批准人、理由、补偿控制、期限与复核；G3 初始实现不预设通用豁免。
- G3 不判断业务授权正确性、不扫描运行时数据库引用完整性、不执行跨库操作，也不将媒体专项或 Calendar 领域规则推广为平台门禁。

## 4. 测试设计与验收
| 门禁 | 正向断言 | 负向断言 |
|---|---|---|
| Manifest / package graph | root-only 模式与合法 workspace package graph 被接受 | 重复 package name、未知 workspace dependency、循环依赖、app-to-app dependency 被拒绝 |
| Source import | 合法 app → contracts/SDK、SDK → contracts 通过 | 跨 app 相对路径、contracts → app、SDK → app、跨 app alias 被拒绝 |
| Browser/server | browser 入口只依赖 browser-safe 模块；server 入口可依赖 server-only 模块 | use client 传递依赖 DB/Node secret/server-only 被拒绝 |
| Change impact | 根-only 与 workspace fixture 正确选出受影响 package 和消费者 | 未知路径/包、漏选 required job、全局配置变更未触发 Shared CI 被拒绝 |
| CI contract | 现有 Shared CI 执行 G3 gate 且保留 PR/Push workflow 复用 | gate 缺失、失败后继续、job coverage 少于 required set 被拒绝 |

G3 完成条件：
1. 所有门禁有独立纯策略模块和 fixture tests，正/负向断言齐备。
2. TypeScript AST import 扫描覆盖静态、导出、动态和 CommonJS 字面量导入。
3. Browser/server 传递依赖检查可发现间接违规依赖。
4. Change-impact 结果与 required job 集合逐项一致，未知路径/漏跑 job fail closed。
5. 真实当前仓库扫描通过，root-only 模式有明确证据。
6. 所有 G3 tests 与检查接入现有 Shared CI，精确 SHA 的 PR CI 全部通过。
7. 中央矩阵和执行台账记录实现、测试、CI 证据；G3 通过前 G4 保持 NOT_STARTED。

## 5. 依赖与责任边界
- G0/G1/G2 的冻结架构、权威文档和双向追踪为唯一输入；本文件不重开 G0/G1/G2。
- G4 负责真实 workspace/package 结构、源码移动、package exports/commands 与实际构建。
- 阶段 2/6/8 负责身份、审计、SSO 服务及 PDP/PEP 运行语义。
- 阶段 3/5 负责数据库策略与 Drizzle 权威验收。
- 阶段 6/7/10 负责独立数据库、per-app 完整 CI/deploy、跨应用 E2E 与生产验收。
- 当前 root-only 兼容模式仅是 G3 门禁实施时对现状的识别，不是最终目标架构，也不授权将 root app 结构保留为 G4 完成状态。
