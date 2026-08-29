# Agent Note: Exact-message fork provenance

Status: implemented

English | [中文](2026-08-29-exact-message-fork-provenance.zh.md)

## Problem

The Session Controller accepts an event sequence, while the existing Web branch action derives that sequence from a rendered Turn tail. A product feature that needs to mark the exact assistant message selected by a user cannot recover that identity reliably from a child's inherited prefix or `seedLength`: the prefix can include several events for one message and the selected message can be followed by step and Turn closure events. Adding provenance to `SessionHeader` or the Session event log would also expand persistence and both SDK projections for browser-only presentation state.

## Decision

**A separate Host plugin validates and records exact-message forks.** Its `fork({ sessionId, messageId })` operation resolves only an append-origin `assistant/message` in a completed Turn, delegates child creation to the existing Session Controller using the resolved event sequence, flushes the child, and then writes a sidecar record containing the parent message id and child Session id. The parent Session lifecycle identity fences every row.

**The durable child precedes provenance.** Child creation and the sidecar write cannot share an atomic transaction. A failed write after child flush returns `child-created-provenance-failed` with the child id, allowing the caller to retain access to the completed fork without claiming that its marker exists. Failures before child creation reject or return their ordinary business result.

**A Client plugin owns the gesture and marker.** It contributes a tracked action to the existing assistant-action slot, calls the generated Remote namespace with the rendered `MessageId`, opens the child after refreshing the Session catalog, and derives one child-navigation link per durable sidecar record on the parent message. The built-in assistant-message branch control exposes a stable presentation hook, which the provenance plugin hides while mounted, leaving the tracked action as the sole message-level fork control. The lower-level fork API remains available to Session-row and non-Web callers.

The sidecar is deliberately not model-visible. It creates no Session event, prompt contribution, tool, SDK event projection, or provider request field.

## Alternatives considered

**Derive the message from `seedLength`.** Rejected because `seedLength` identifies a retained event prefix, not a message. Turn closure, replacements, chunks, and future event additions make reverse inference ambiguous and coupled to log layout.

**Extend `SessionHeader` or add a Session event.** Rejected because the marker is product presentation metadata, not conversation history. Either option changes on-disk and SDK responsibilities and increases upstream rebase conflict for no model or replay benefit.

**Teach the built-in fork action to record provenance.** Rejected because its request carries only an event sequence. The explicit tracked action carries the exact `MessageId`; a stable presentation hook lets the plugin suppress the old control without modifying Turn-tail behavior or the Session Controller API.

## Consequences

- Only the tracked action creates exact provenance; other fork callers remain valid and unmarked.
- A parent can have several child records for one message, and each numbered marker opens its recorded child.
- One Host process serializes full fork operations per parent; deployments sharing one storage root across processes require stronger storage coordination before concurrent tracked forks are safe.
- Sidecar rows can outlive externally deleted Session logs because Session persistence has no durable deletion transaction shared with storage-domain.

## Verification

Schema tests reject malformed identities, sequences, timestamps, and duplicate child ids. Host tests exercise exact append-origin resolution, child flush before sidecar visibility, handled absence, and Remote declaration. Client tests exercise lazy loading, exact request identity, durable-child navigation, partial failure, localized rendering, pending state, controller sharing, and slot disposal. The API assembly test proves the generated `forkProvenance` namespace mounts both operations.
