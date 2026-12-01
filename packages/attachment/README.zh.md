---
description: game-agent 的抽象附件存储契约与本地内容寻址媒体持久化实现。
kind: package-group
---

# attachment

[English](README.md) | 中文

## 概述

`attachment` 包组将附件准入、校验与存储契约同具体磁盘持久化实现解耦。`@game-agent/attachment` 定义了 `ctx.attachments` 服务接口、严格的图像与原样文件校验辅助函数，以及面向 agent（智能体）会话和提供方的强类型错误契约。`@game-agent/attachment-local` 则基于内容寻址二进制存储和延迟加载的 `sharp` 图像标准化，在本地文件系统上提供该服务的具体实现。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>

## 包列表

| 包名 | 职责 | 入口 |
|---|---|---|
| [`@game-agent/attachment`](attachment/README.zh.md) | 抽象 `AttachmentStore` 服务契约、图像准入校验器与 `AttachmentError` 错误码 | [attachment](attachment/README.zh.md) |
| [`@game-agent/attachment-local`](attachment-local/README.zh.md) | 基于内容寻址的本地磁盘存储，提供延迟 `sharp` 标准化与请求图像缓存 | [attachment-local](attachment-local/README.zh.md) |

-----

<a id="related-documentation"></a>

## 相关文档

- [包组总览](../README.zh.md)
- [会话子系统](../../docs/subsystems/session.zh.md)
- [核心子系统](../../docs/subsystems/core.zh.md)

-----

<a id="dev-note"></a>

## 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
