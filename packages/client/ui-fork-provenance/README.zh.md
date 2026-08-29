---
description: "提供精确追踪 fork 操作与持久“已从此处分支”标记的 Web assistant 消息操作。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-fork-provenance

[English](README.md) | 中文

## 概述

此浏览器插件向 `conversation.chat.assistant-actions` 贡献顺序为 20 的 `tracked-fork`。用户可在任意已定稿 assistant 消息旁选择 **从这里创建带标记的分支**；插件调用 Host 来源记录 Remote，刷新 Session 目录并打开已持久化的子 Session。重新加载后，父消息操作为每个已持久化的子 Session 显示一条带下划线的 **已从此处分支 · N** 链接；选择链接会打开对应的子 Session。

## 目录

- [使用此包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用此包

每个 Session 共用一个 controller，在首次 hover 或 focus 时延迟加载全部标记。同一消息的并发点击共用一个请求。重新连接会使已加载 controller 失效，使其在下一次交互时读取最新 Host 状态。Web 组合不显示内置 assistant 消息分支操作，因此此追踪操作是唯一的消息级 fork 控件。

若 Host 返回 `child-created-provenance-failed`，客户端会刷新并打开子 Session，然后显示本地化警告，因为标记未保存。其他业务或传输失败会保留父 Session，并显示警告。

<a id="related-documentation"></a>
## 相关文档

- [Host 来源记录服务](../../session/fork-provenance/README.zh.md)
- [对话 UI](../ui-conversation/README.zh.md)
- [精确 fork 来源记录决策](../../../.agents/notes/implemented/architecture/2026-08-29-exact-message-fork-provenance.zh.md)

<a id="dev-note"></a>
## 开发备注

无。

<a id="model-experience"></a>
## 模型体验

### 带标记的 fork 操作

#### 模型会看到什么

什么也看不到。`tracked-fork` 操作与标记只是基于 Host 伴随数据的浏览器呈现。

#### Token 影响

零。

#### KV Cache 影响

相互独立。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

- 仅由此操作启动的 fork 会产生标记；Session 列表行 fork 与非 Web 客户端仍不受追踪。
- 标记状态在 Host 响应后更新，而非乐观更新。
- 标记文字报告从该消息创建的子 Session 数量，但不列出或导航这些子 Session。
