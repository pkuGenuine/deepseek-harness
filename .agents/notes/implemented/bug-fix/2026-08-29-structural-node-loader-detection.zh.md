# Agent Note: Node loader 的结构化检测

Status: implemented

[English](2026-08-29-structural-node-loader-detection.md) | 中文

## Problem

Vendored Loader 曾根据运行时主版本选择 Node 私有 ESM loader 接口。Node 24.5 仍暴露 Node 22/23 的 `resolveSync(specifier, parentURL, attributes)` 接口，因此把所有 Node 24 运行时标记为后来的反向参数 request 接口，会使客户端包解析拒绝每个 Web 插件并生成空的启动图。

## Decision

`ModuleLoader.fromInternal()` 根据 job 构造方法区分私有 loader：`getOrCreateModuleJob` 标识 request-object 接口，`getModuleJobForImport` 标识位置参数接口。调用方继续根据规范化的 `v1` 或 `v2` 标签分支，不再用版本号代理私有 API。

## Alternatives considered

**提高 Node 24 的补丁版本下限。** 不采用，因为仓库声明支持每个 Node 24 版本，而且补丁版本下限会让应用启动依赖一个未记录的私有 API 切换点。

**解析失败后重试另一个 `resolveSync` 签名。** 不采用，因为普通模块解析失败会变得含糊，并且每个调用方都会重复接口检测。

## Consequences

- 受支持的 Node 版本使用其实际暴露的接口，包括早期 Node 24 版本。
- 如果未来的私有 loader 两种已知 job 方法都不提供，`internal` 会保持不可用，而不会得到错误的兼容性标签。
- 运行时 smoke 通过标签对应的签名解析 builtin，因此错误标签会在 Web 组合静默丢失客户端 row 之前失败。
