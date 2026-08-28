# Agent Note: 分叉边界锚点与 session.children RPC

Status: implemented

[English](2026-08-28-fork-boundary-anchor-and-children-rpc.md) | 中文

## Problem

分叉子会话的头部已经记录了 `parentSession` 和 `seedLength`，界面因此能判断一个会话是被分叉出来的、继承了多少历史 —— 但无法判断分支是从父会话的**哪一条消息**分出去的。`seedLength` 统计的是事件数量，而宿主会把分叉切点向后延伸到随后的带外追加事件，因此它并不指向一条消息。缺少精确锚点，父会话就无法标出分叉点，用户在长会话里滚动时也找不到分支是从哪里离开的。

## Decision

`SessionHeader` 增加可选的 `forkBoundarySeq`；新增 `session.children` RPC 列出一个会话的直接分叉子会话；Web 界面在对应的父消息上渲染"在此分支"链接。

### 锚点是 `turn/end`，不是种子最后一个事件

`forkBoundarySeq` 是种子所继承的最后一条消息对应的源 `turn/end` 的 seq。`SessionStore.fork` 记录种子里最后一个 `turn/end`；`dsh-host-apiproxy` 的 `session.fork` 记录 `boundary.seq`，即切点所在的 `turn/end`。两者都不是 `seedLength - 1`：宿主会把 `cut` 向后延伸穿过随后的带外追加事件（`session/title`、注入），好让子会话继承边界轮次刚生成的标题，而标题不是一条消息。

根会话、恢复的会话（其种子是完整存储日志，不是轮次之间的切点），以及源尚无已完成轮次的分叉，都没有这个字段。

### 贯穿每个持久化表层

`validateSessionHeader` 只接受非负安全整数。JSONL 头行与 SQLite 的 `sessions.fork_boundary_seq` 列都会往返保留该字段，两个解码器遇到非法值都会报错，而不是静默丢弃。`SESSION_FORMAT_VERSION` 保持为 `0`：该字段是增量字段，缺失即表示"不是分叉"。

### `session.children`

该 RPC 列出 `parentSession` 等于请求 id、且 `origin` 不是 `'subagent'` 的会话 —— 子智能体委托继续走专用的 subagent 域。它复用 `listVisibleSessionSummaries`，因此冷（已持久化、未打开）子会话会和在线子会话一起出现。`session.fork` 同时返回它记录的锚点，刚完成分叉的调用方不需要再往返一次。

### 客户端索引与消息上的标记

`SessionManager.refreshForkChildren` 把条目索引到父会话下，并复用进行中的请求。它在选中会话时、重连时，以及宿主播报某个子会话且其父会话正处于选中状态时刷新：分叉子会话不是 subagent 委托，没有 catalog 跟踪它的到达，不做这一次拉取就没有任何东西会去取。`SessionListState.forkChildrenByParent` 把它们带到界面。`ForkLineageMarker` 为每个 `forkBoundarySeq` 等于 `TurnTailChatData.seq` 的子会话渲染一个链接；轮次尾部必须传这个字段，不能传 `closing.finalNode.seq` —— 后者是收尾**助手消息**的最后一个事件，比 `turn/end` 早好几个事件。点击后调用 `sessions.open`，走普通导航而非 subagent 传输。

## Alternatives considered

**从 `seedLength` 推导边界。** 否决：宿主会把切点延伸穿过 `turn/end` 之后的带外追加事件，因此 `seedLength - 1` 指向标题和指向消息的概率相当，而且它完全没有说明种子包含哪些轮次。

**锚定 `cut - 1`，即种子最后一个事件。** 否决理由相同；第一版正是这样做的，结果只要标题在边界轮次之后生成 —— 而这正是常见情况，因为标题就在轮次完成后生成 —— 标记就会消失。

**除消息上的标记外，再增加一条会话头部的血缘行。** 否决，属于重复表层：标记已经指明了确切消息并可跳转到子会话，头部那一行只会重复它而不增加新的去处。

**扩展 `session.list` 带上锚点，由客户端过滤。** 否决：`session.list` 已经为另一个目的做了分页和冷会话合并。专用方法让"查分叉子会话"成为客户端可按选中会话发出的一个显式请求。

**在 Python SDK 中镜像该 RPC。** 未做：Python SDK 只暴露 `session/prompt` 和通知订阅，没有可镜像的会话头或会话列表表层。它通用的 `request(method, payload)` 可以直接调用 `session.children`。

## Consequences

代价是：每个持久化会话多一个可选头部字段（三个持久化表层和两份生成的目录）、一个 RPC，以及客户端列表快照里多一个索引映射。本次改动之前创建的子会话没有锚点，因此其父会话不会显示标记，直到再次被分叉 —— 在 `SESSION_FORMAT_VERSION` 为 `0`、不承诺迁移的前提下可以接受。

收益是：父会话能够指出分支离开的确切消息并直接跳转过去，且无需加载任一端会话。这个锚点同时是后续任何血缘视图（分支树、"此处有 N 个分支"）的连接键，而此前没有任何东西可供连接。
