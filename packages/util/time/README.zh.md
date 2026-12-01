---
description: "严格的 RFC 3339 时刻与 IANA 时区解析、Duration 毫秒时间跨度以及受界的 Cron 与 RRULE 周期算术。"
kind: "package-library"
---

# @game-agent/util-time

[English](README.md) | 中文

## 概述

`@game-agent/util-time` 为 **game-agent** 的定时调度（schedule）、会话迁移、时间上下文与 API 控制器提供共享时间词汇。解析非可信的时刻、日历、时区、Cron 与 RFC 5545 `RRULE` 字符串时均返回可辨识的接受/拒绝结果（`InstantResult`、`LocalCalendarResult`、`TimeZoneResult`、`RecurrenceResult`）而非直接抛错，由调用方映射各自领域错误码。`Duration` 表示不可变毫秒跨度并支持精确整部拆解 `decompose()`，而 `Cron` 与 `RRule` 基于 `@js-temporal/polyfill` 与 `rrule` 在四位数年份（`0001`–`9999`）内执行受界的时区感知 `next()` 与 `resolve()` 计算。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 适用场景

当需要严格解析 RFC 3339 时刻、规范化 IANA `Area/Location` 时区、拆解毫秒耗时或在不读取进程默认时区的前提下求值受界 `Cron` / `RRule` 规则时（由 `@game-agent/schedule`、`@game-agent/time-context`、`@game-agent/api-session-controller`、`@game-agent/sdk-jsonrpc-server`、`@game-agent/session-format-v0-to-v1` 与 `@game-agent/subagent` 消费），选用 `@game-agent/util-time`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

调用 `parseOffsetInstant`、`fourDigitYearEpoch` 与 `canonicalClientTimeZone` 解析时刻或时区，使用 `Duration.fromMilliseconds(ms).decompose()` 拆解耗时，或通过 `Cron.parse` 与 `RRule.parse` 解析并推进周期规则。全部导出函数与类型见 [`src/index.ts`](src/index.ts)。

```ts
import { Cron, Duration, canonicalClientTimeZone, parseOffsetInstant } from '@game-agent/util-time'

const zone = canonicalClientTimeZone('Asia/Shanghai') // 'Asia/Shanghai'
const instant = parseOffsetInstant('2026-05-01T09:00:00+08:00')
const parts = Duration.fromMilliseconds(90_061_500).decompose() // { days: 1, hours: 1, minutes: 1, seconds: 1, milliseconds: 500 }
const cron = Cron.parse('0 9 * * 1-5', zone ?? 'UTC')
if (cron.kind === 'accepted' && instant.kind === 'accepted') {
  const nextUtc = cron.rule.next(instant.epoch)
}
```

解析函数遇到格式错误或不支持的输入时不抛异常，而是返回 `{ kind: 'rejected', reason, ... }`；负值 `Duration.decompose()` 以及超出范围或早于已承诺目标的 `Cron`/`RRule` `next()`/`resolve()` 调用会抛出 `RangeError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明日历解析、夏令时处理与周期检索边界；公共约定见[使用本包](#use-this-package)。

### 设计概念

`instant.ts` 限定四位数年份 UTC 时刻（`0001-01-01T00:00:00.000Z` 至 `9999-12-31T23:59:59.999Z`），拒绝闰秒与 `-00:00` 偏移，借助 `Intl.DateTimeFormat` 规范化 IANA 时区，并通过 `@js-temporal/polyfill` 解析本地挂钟时间（`disambiguation: 'earlier'`，落入夏令时跳变空隙时返回 `undefined`）。`Duration` 存储 `±Number.MAX_SAFE_INTEGER` 范围内的毫秒数并冻结实例。`Cron` 严格解析五字段数字表达式（遵循 Vixie 日/星期语义）并将前后搜索窗口限制在 `CRON_SEARCH_HORIZON_YEARS = 400`（一个格里高利历循环周期）以内。`RRule` 解析双行 `DTSTART`/`RRULE` 规则（`MIN_RRULE_YEAR = 100`），限制密度上限（`MAX_RRULE_COUNT = 1000`、`MAX_PERIOD_CANDIDATES = 10080`、`MAX_SET_POSITIONS = 31`），并在受界窗口内推算触发点，同时在时区数据更新时保留已承诺的 `scheduledAt` 下界。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，导出时刻、时区、`Duration`、`Cron`、`RRule` 与 `canonicalClientTimeZone` |
| [`src/instant.ts`](src/instant.ts) | 严格 RFC 3339、本地日历与 IANA 时区校验及 `resolveLocalInstant` |
| [`src/duration.ts`](src/duration.ts) | 冻结的毫秒级 `Duration` 类与整部 `DurationParts` 拆解 |
| [`src/cron.ts`](src/cron.ts) | 严格五字段 `Cron` 解析器及 400 年受界时区感知 `next()` / `resolve()` |
| [`src/rrule.ts`](src/rrule.ts) | 基于 `rrule` 的双行 `DTSTART`/`RRULE` 校验器与受界出现算术 |
| [`src/recurrence.ts`](src/recurrence.ts) | 共享 `RecurrenceResult`、`RecurrenceOccurrence`、`RecurrenceRejection` 与 `recurrenceDecision` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/schedule`](../../schedule/schedule/README.zh.md) — 消费 `Cron`、`RRule` 与时刻解析器的定时调度服务。
- [`@game-agent/time-context`](../../context/time-context/README.zh.md) — 格式化本地挂钟时间的上下文提供方。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-time` 仅提供确定性的日期、时区、时长与周期解析功能，不生成面向模型的提示词段落或工具 schema。

#### KV Cache 影响

无。`@game-agent/util-time` 不产生任何提示词内容或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于严格序列化规范与受界周期计算防护：

- **四位数年份 UTC 规范（`0001`–`9999`）**：`fourDigitYearEpoch` 与 `formatFourDigitYearInstant` 仅接受带 `Z` 且含三位毫秒数的 `0001`–`9999` 年份；`RRule` 进一步将 `DTSTART` 与 `UNTIL` 年份限定为 `>= 100`（`MIN_RRULE_YEAR`），以防底层 `rrule` 库将两位数年份转为 1900 年代。
- **严格的时区与规则方言子集**：`canonicalizeTimeZone` 仅接受 `'UTC'` 或 `Area/Location` 形式 IANA 名称（拒绝缩写与数字偏移）；`Cron` 仅支持五字段数字表达式（不含 `@daily` 宏或英文月份/星期名）；`RRule` 限制 `COUNT <= 1000`、`BYSETPOS <= 31` 且单周期候选 `<= 10080`。
- **负数 `Duration` 不可拆解**：`Duration.fromMilliseconds` 允许保存负时钟差值，但 `decompose()` 会抛出 `RangeError`，要求调用方显式决定截零或符号策略。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
