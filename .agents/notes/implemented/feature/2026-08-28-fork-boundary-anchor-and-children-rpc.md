# Agent Note: Fork boundary anchor and the session.children RPC

Status: implemented

English | [中文](2026-08-28-fork-boundary-anchor-and-children-rpc.zh.md)

## Problem

A fork child's header already recorded `parentSession` and `seedLength`, so a UI could tell that a session was forked and how much history it inherited — but not *which* parent message the branch left from. `seedLength` counts events, and the host extends the fork cut through trailing out-of-band appends, so it does not name a message. Without an exact anchor the parent conversation cannot mark the divergence point, and a user scrolling a long parent session cannot find where a branch left it.

## Decision

`SessionHeader` carries an optional `forkBoundarySeq`, a new `session.children` RPC lists a session's direct fork children, and the web UI renders a "forked here" link on the exact parent message.

### The anchor is the `turn/end`, not the last seed event

`forkBoundarySeq` is the seq of the source `turn/end` closing the last message the seed inherited. `SessionStore.fork` records the seed's last `turn/end`; `session.fork` in `dsh-host-apiproxy` records `boundary.seq`, the `turn/end` the cut is taken at. Neither is `seedLength - 1`: the host extends `cut` through trailing out-of-band appends (`session/title`, injections) so the child inherits a title generated right after the boundary turn, and a title is not a message.

It is absent for root sessions, resumptions (whose seed is the full stored log, not a between-turn cut), and forks of a source with no completed turn.

### Carried through every durable surface

`validateSessionHeader` accepts only a non-negative safe integer. The JSONL header line and the SQLite `sessions.fork_boundary_seq` column round-trip the field, and both decoders reject a malformed value rather than silently dropping it. `SESSION_FORMAT_VERSION` stays `0`: the field is additive and absent means "not a fork".

### `session.children`

The RPC lists sessions whose `parentSession` is the requested id and whose `origin` is not `'subagent'` — subagent delegates keep the dedicated subagent domain. It reuses `listVisibleSessionSummaries`, so cold persisted children appear alongside live ones. `session.fork` also returns the anchor it recorded, so a caller that just forked needs no second round trip.

### Client indexing and the on-message marker

`SessionManager.refreshForkChildren` indexes entries under the parent, reusing the in-flight pull. It refreshes on selection, on reconnect, and when the host announces a child whose parent is the selected session: a fork child is not a subagent delegate, so no catalog tracks its arrival and nothing else would pull it. `SessionListState.forkChildrenByParent` carries the entries to the UI. `ForkLineageMarker` renders one link per child whose `forkBoundarySeq` equals `TurnTailChatData.seq`; the tail must pass that field and not `closing.finalNode.seq`, which is the closing *assistant message*'s last event and sits several events before `turn/end`. Clicking the link calls `sessions.open`, ordinary navigation rather than the subagent transport.

## Alternatives considered

**Derive the boundary from `seedLength`.** Rejected: the host extends the cut past `turn/end` through out-of-band appends, so `seedLength - 1` names a title as often as a message, and it says nothing about which turns the seed contains.

**Anchor on `cut - 1`, the last seed event.** Rejected for the same reason, and this is what the first cut did — the marker disappeared whenever a title was generated after the boundary turn, which is the common case.

**A session-header lineage line in addition to the on-message marker.** Rejected as duplicate surface: the marker already names the exact message and links to the child, and a header line would repeat it without adding a destination.

**Extend `session.list` with the anchor and filter client-side.** Rejected: `session.list` already paginates and merges cold sessions for a different purpose. A dedicated method keeps the fork-children query one explicit request the client issues per selected session.

**Mirror the RPC in the Python SDK.** Not done: the Python SDK exposes only `session/prompt` plus notification subscription and has no session-header or session-listing surface to mirror into. Its generic `request(method, payload)` reaches `session.children` unchanged.

## Consequences

Costs one optional header field on every durable session (three persistence surfaces and two generated catalogs), one RPC, and one indexed map in the client list snapshot. A child forked before this change carries no anchor, so its parent shows no marker until it is forked again — acceptable at `SESSION_FORMAT_VERSION` `0`, which promises no migration.

Buys a parent conversation that can point at the exact message a branch left from and navigate straight to it, without loading either session. The anchor is also a join key any later lineage view (a branch tree, "N branches from here") can key on, which nothing previously provided.
