---
description: "Exact assistant-message fork provenance for products that need a durable parent-message marker without changing the Session log."
kind: "package-reference"
---

# @deepseek-ai/dsh-fork-provenance

English | [中文](README.zh.md)

## Summary

`dsh-fork-provenance` creates a child Session through the existing Session Controller and records which finalized assistant message the user selected. The record lives in a storage-domain sidecar, not the Session log, so this plugin does not change Session formats, SDK projections, model history, or the built-in fork operation. The shipped Web profile composes this service with [`dsh-client-ui-fork-provenance`](../../client/ui-fork-provenance/README.md).

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

## Use this package

Call `fork({ sessionId, messageId })` only for an append-origin assistant message in a completed Turn. The Host resolves the message from the authoritative Session events, delegates child creation with that event sequence, flushes the child, and then writes one provenance record. `list({ sessionId })` returns the current parent lifecycle's records.

Handled failures are `session-not-found`, `target-not-found`, and `fork-unavailable`. If the child is durable but the sidecar write fails, `child-created-provenance-failed` includes `childSessionId`; callers can still refresh and open the child. Infrastructure failures before child creation reject the call.

The sidecar row is fenced by the parent's `createdAt` and `cwd`, so records from a reused Session id remain invisible. Each record stores only the selected parent message id and created child Session id. One Host process serializes complete fork operations per parent.

## Related documentation

- [Exact fork provenance decision](../../../.agents/notes/implemented/architecture/2026-08-29-exact-message-fork-provenance.md)
- [Session persistence subsystem](../../../docs/subsystems/persistence.md)
- [Browser action package](../../client/ui-fork-provenance/README.md)

## Dev Note

None.

## Model Experience

### Exact fork provenance

#### What the model sees

Nothing. `ctx.forkProvenance` registers no tool, prompt section, model-visible context, or Session event.

#### Token effect

Zero.

#### KV Cache effect

Independent. Reading or writing provenance does not change a model request.

## Known Limitations and Deferred Work

- Child creation and sidecar persistence are not one atomic transaction; the partial-failure result preserves access to an already durable child.
- Per-parent serialization covers one Host process. Storage-domain does not provide a cross-process conditional write.
- Header identity is not a content fingerprint; a cloned log retaining both identity fields is indistinguishable.
- The built-in fork button does not create provenance. Products must invoke this plugin's `fork` operation.
