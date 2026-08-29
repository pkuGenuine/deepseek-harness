# Agent Note: Structural Node loader detection

Status: implemented

English | [中文](2026-08-29-structural-node-loader-detection.zh.md)

## Problem

The vendored Loader selected its private Node ESM loader interface from the runtime major version. Node 24.5 still exposes the Node 22/23 `resolveSync(specifier, parentURL, attributes)` interface, so labeling every Node 24 runtime as the later reversed-argument request interface caused client-package resolution to reject every Web plugin and emit an empty boot graph.

## Decision

`ModuleLoader.fromInternal()` classifies the private loader by its job-construction method: `getOrCreateModuleJob` identifies the request-object interface and `getModuleJobForImport` identifies the positional interface. Callers continue switching on the normalized `v1` or `v2` tag and do not depend on a release-number proxy for a private API.

## Alternatives considered

**Raise the Node 24 patch floor.** Rejected because the repository declares every Node 24 release supported, and a patch floor would make application startup depend on an undocumented private-API transition.

**Retry the other `resolveSync` signature after failure.** Rejected because ordinary module-resolution failures would become ambiguous and each caller would duplicate interface detection.

## Consequences

- Supported Node releases use the interface they actually expose, including early Node 24 releases.
- A future private loader exposing neither known job method leaves `internal` unavailable instead of receiving a false compatibility tag.
- The runtime smoke resolves a builtin through the tagged signature, so an incorrect tag fails before Web composition silently loses its client rows.
