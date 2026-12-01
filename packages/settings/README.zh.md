---
description: "settings 包分组：位于 packages/settings/ 下的基于 schema 派生的实时配置表单、密钥脱敏与 profile 补丁编辑服务。"
kind: "package-group"
---

# `settings/` — 分层运行时设置

[English](README.md) | 中文

## 概述

`settings` 包分组将活跃插件的 `Config` schema 投影为实时可编辑的配置表单，并以 profile 下的 `game-agent.patch.yml` 补丁层作为持久化真源（source of truth）。该服务会筛选出带 `volatile` 标记的字段、区分组合基础值与用户覆写值、在跨越线协议边界前剥离 `role('secret')` 密钥字段，并在写入时强制校验乐观并发版本号。非易变配置的修改与 YAML 序列化仍由 `@game-agent/config-editor` 与 `@game-agent/kernel-include` 负责。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含单个服务包，注册为 `ctx.settings`（`SettingsForms`）。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`settings/`](settings/README.zh.md) | `package-reference` | `SettingsForms`（`ctx.settings`）、`volatileForm` 投影、`redactSecrets`、路径编辑与 `settings/document-updated` 事件 |

<a id="related-documentation"></a>
## 相关文档

- [API、SDK、Host、Boot 与 Bundles](../../docs/subsystems/api-and-sdk.zh.md) — 配置表单如何配合 `@game-agent/config-editor` 与 BFF 控制器工作。
- [`@game-agent/config-editor`](../boot/config-editor/README.zh.md) — `SettingsForms` 依赖的底层补丁持久化服务。
- [`@game-agent/schema`](../kernel/schema/README.zh.md) — 设置投影所消费的 `.volatile()` 与 `.role('secret')` schema 元数据。

<a id="dev-note"></a>
## 开发备注

无。
