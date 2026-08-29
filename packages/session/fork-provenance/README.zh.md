---
description: "为需要持久父消息标记、且不改变 Session 日志的产品提供精确 assistant 消息 fork 来源记录。"
kind: "package-reference"
---

# @deepseek-ai/dsh-fork-provenance

[English](README.md) | 中文

## 概述

`dsh-fork-provenance` 通过现有 Session Controller 创建子 Session，并记录用户选择的已定稿 assistant 消息。记录位于 storage-domain 伴随数据中，而非 Session 日志，因此本插件不改变 Session 格式、SDK 投影、模型历史或内置 fork 操作。发布的 Web profile 将此服务与 [`dsh-client-ui-fork-provenance`](../../client/ui-fork-provenance/README.zh.md) 组合。

## 目录

- [使用此包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用此包

仅对已完成 Turn 中源自 append 的 assistant 消息调用 `fork({ sessionId, messageId })`。Host 从权威 Session 事件解析该消息，以其事件序号委托创建子 Session，flush 子 Session，再写入一条来源记录。`list({ sessionId })` 返回当前父 Session 生命周期的记录。

已处理的失败包括 `session-not-found`、`target-not-found` 与 `fork-unavailable`。若子 Session 已持久化但伴随数据写入失败，`child-created-provenance-failed` 会包含 `childSessionId`；调用方仍可刷新并打开子 Session。创建子 Session 前的基础设施失败会拒绝调用。

伴随数据行由父 Session 的 `createdAt` 与 `cwd` 隔离，因此复用 Session id 时旧生命周期的记录不可见。每条记录仅存储选中的父消息 id 与创建的子 Session id。一个 Host 进程会按父 Session 串行执行完整 fork 操作。

<a id="related-documentation"></a>
## 相关文档

- [精确 fork 来源记录决策](../../../.agents/notes/implemented/architecture/2026-08-29-exact-message-fork-provenance.zh.md)
- [Session 持久化子系统](../../../docs/subsystems/persistence.zh.md)
- [浏览器操作包](../../client/ui-fork-provenance/README.zh.md)

<a id="dev-note"></a>
## 开发备注

无。

<a id="model-experience"></a>
## 模型体验

### 精确 fork 来源记录

#### 模型会看到什么

什么也看不到。`ctx.forkProvenance` 不注册工具、提示词段落、模型可见上下文或 Session 事件。

#### Token 影响

零。

#### KV Cache 影响

相互独立。读取或写入来源记录不会改变模型请求。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- 创建子 Session 与持久化伴随数据不是同一原子事务；部分失败结果保留已持久化子 Session 的访问方式。
- 按父 Session 串行仅覆盖单个 Host 进程；storage-domain 不提供跨进程条件写入。
- Header 身份不是内容指纹；同时保留两个身份字段的克隆日志无法区分。
- 内置 fork 按钮不创建来源记录；产品必须调用本插件的 `fork` 操作。
