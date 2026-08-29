# Agent Note：精确消息 fork 来源记录

状态：已实现

[English](2026-08-29-exact-message-fork-provenance.md) | 中文

## 问题

Session Controller 接受事件序号，而现有 Web 分支操作从渲染的 Turn 尾部推导该序号。需要标记用户所选精确 assistant 消息的产品功能无法从子 Session 继承的前缀或 `seedLength` 可靠恢复该身份：前缀可能包含同一消息的多个事件，所选消息后也可能存在 step 与 Turn 关闭事件。把来源记录加入 `SessionHeader` 或 Session 事件日志，还会为了仅供浏览器呈现的状态扩展持久化与两套 SDK 投影。

## 决策

**独立 Host 插件验证并记录精确消息 fork。** 其 `fork({ sessionId, messageId })` 操作仅解析已完成 Turn 中源自 append 的 `assistant/message`，以解析出的事件序号委托现有 Session Controller 创建子 Session，flush 子 Session，再写入包含父消息 id 与子 Session id 的伴随记录。父 Session 生命周期身份隔离每一行。

**先持久化子 Session，再写来源记录。** 子 Session 创建与伴随数据写入无法共享原子事务。子 Session flush 后写入失败会返回带有子 Session id 的 `child-created-provenance-failed`，使调用方仍可访问已完成的 fork，同时不会声称其标记存在。创建子 Session 前的失败会拒绝调用或返回普通业务结果。

**Client 插件拥有操作与标记。** 它向现有 assistant 操作 slot 贡献追踪操作，以渲染的 `MessageId` 调用生成的 Remote 命名空间，刷新 Session 目录后打开子 Session，并根据每条持久伴随记录在父消息上派生一条子 Session 导航链接。内置 assistant 消息分支控件提供稳定的呈现 hook，来源记录插件挂载时会将其隐藏，使追踪操作成为唯一的消息级 fork 控件。底层 fork API 仍可供 Session 列表行与非 Web 调用方使用。

伴随数据有意保持模型不可见。它不创建 Session 事件、提示词贡献、工具、SDK 事件投影或 provider 请求字段。

## 考虑过的替代方案

**从 `seedLength` 推导消息。** 拒绝，因为 `seedLength` 标识保留的事件前缀，而非消息。Turn 关闭、替换、分片与未来新增事件会使反向推导含糊，并耦合日志布局。

**扩展 `SessionHeader` 或添加 Session 事件。** 拒绝，因为标记是产品呈现元数据，而非对话历史。两种方案都会改变磁盘与 SDK 职责，并增加上游 rebase 冲突，却不带来模型或回放收益。

**让内置 fork 操作记录来源。** 拒绝，因为其请求只携带事件序号。显式追踪操作携带精确 `MessageId`；稳定的呈现 hook 使插件可以隐藏旧控件，无需修改 Turn tail 行为或 Session Controller API。

## 后果

- 仅追踪操作创建精确来源记录；其他 fork 调用方仍然有效且没有标记。
- 一个父 Session 的同一消息可拥有多条子 Session 记录，每个编号标记都会打开它所记录的子 Session。
- 单个 Host 进程会按父 Session 串行执行完整 fork 操作；多个进程共用一个 storage root 的部署需要更强存储协调，才能安全并发创建追踪 fork。
- Session 持久化没有与 storage-domain 共享的持久删除事务，因此伴随数据行可能比外部删除的 Session 日志存活更久。

## 验证

Schema 测试拒绝格式错误的身份、序号、时间戳与重复子 Session id。Host 测试覆盖精确 append 来源解析、伴随数据可见前先 flush 子 Session、已处理缺失与 Remote 声明。Client 测试覆盖延迟加载、精确请求身份、持久子 Session 导航、部分失败、本地化渲染、待处理状态、controller 共享与 slot 释放。API 组合测试证明生成的 `forkProvenance` 命名空间挂载两个操作。
