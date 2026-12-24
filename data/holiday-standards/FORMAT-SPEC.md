# 中国国家节假日 YAML 导入格式规范

两个配置文件都是 UTF-8 YAML 文本，面向人工阅读和编辑。日期一律使用带引号的 ISO 8601 `YYYY-MM-DD` 字符串，不使用星期几或中文日期描述作为机器字段。每个文件都必须包含 `kind`、`schemaVersion` 和 `country`。

## A. 法定节日规则

- `kind`: 固定为 `cn.statutory-holiday-rules`。
- `schemaVersion`: 当前为整数 `1`。
- `country`: 固定为 `CN`。
- `version`: 规则集版本标识，同一国家内必须唯一；推荐使用生效日期或法规版本号。
- `title`: 法规标题。
- `legalBasis`: `authority` 发布机关、`documentNo` 文号、`issuedAt` 公布日期、`effectiveFrom` 生效日期、可选 `effectiveTo` 失效日期、`sourceUrl` 官方来源 URL。
- `rules`: 1–100 条规则，`id` 在本规则集中唯一。

每条规则：

- `id`: 小写英文、数字和连字符组成的稳定标识。
- `name`: 日历显示名称。
- `scope`: `all-citizens` 或 `partial-citizens`。
- `beneficiary`: 部分公民假日必填，说明适用群体。
- `durationMinutes`: `240` 表示半天，`480` 表示一天；全体公民放假规则必须为 `480`，部分公民假日可为半天或全天。
- `dateRule`: 日期表达式，支持三种形式：
  - `solar-fixed`: `month`、`day`、`offsetDays`、`durationDays`。
  - `lunar-fixed`: `month`、`day`、`offsetDays`、`durationDays`、可选 `includeLeapMonth`。
  - `solar-term`: `term`、`offsetDays`、`durationDays`。`term` 必须是二十四节气之一：小寒、大寒、立春、雨水、惊蛰、春分、清明、谷雨、立夏、小满、芒种、夏至、小暑、大暑、立秋、处暑、白露、秋分、寒露、霜降、立冬、小雪、大雪、冬至。

公历固定日期必须是有效月日组合（允许 2 月 29 日，以便规则覆盖闰年）；日期区间不得使用不存在的日期。节日名称和标题会去除首尾空格；未知字段会被拒绝，避免拼写错误被静默忽略。

日期偏移语义：先求规则指定的“锚点日期”，再将 `offsetDays` 作为连续日期区间相对锚点的起点偏移。`durationDays` 是区间总天数。例如春节锚点为农历正月初一，`offsetDays: -1`、`durationDays: 4` 表示除夕到正月初三。

## B. 年度放假调休

- `kind`: 固定为 `cn.annual-holiday-schedule`。
- `schemaVersion`: 当前为整数 `1`。
- `country`: 固定为 `CN`。
- `year`: 当前通知覆盖的公历年份，1900–2100。
- `version`: 该年份通知版本；同一国家同一年内必须唯一。
- `title`: 通知标题。
- `notice`: `authority`、`documentNo`、`issuedAt`、`sourceUrl`。
- `holidayPeriods`: 连续放假区间数组，每项含 `name`、`startDate`、`endDate`。区间含首尾日期，也包括其中的周末。
- `makeupWorkdays`: 明确要求上班的日期数组。

校验规则：放假区间必须属于 `year`，结束日不得早于开始日，区间彼此不能重叠；补班日期必须属于 `year`，不可重复，也不得与任何放假区间重叠。

## 版本更新约定

法规修订时，生成新的法定规则文件并更新 `version`、法规文号、公布/生效日期和规则清单；不要直接修改数据库中的历史记录。年度通知发布时，为新年份生成一个年度安排文件；若同年通知存在正式更正，则提升该年的 `version` 后再次导入。`schemaVersion` 代表数据结构版本，不代表法规版本或年度。

导入成功后，数据库保存原始 YAML 与解析后的结构化 JSON，并记录导入管理员和导入时间。国家节假日日期必须依据国务院或中国政府网正式文件核实，应用不会自动推导尚未公布的调休和补班安排。
