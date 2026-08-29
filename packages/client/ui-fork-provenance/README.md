---
description: "Web assistant-message action for exact tracked forks and durable Forked here markers."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-fork-provenance

English | [中文](README.zh.md)

## Summary

This browser plugin contributes `tracked-fork` at order 20 to `conversation.chat.assistant-actions`. A user can choose **Fork here (tracked)** beside any finalized assistant message; the plugin invokes the Host provenance Remote, refreshes the Session catalog, and opens the durable child. The parent action displays one underlined **Forked here · N** link per persisted child after reload; selecting a link opens that child Session.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

## Use this package

One controller per Session lazily loads all markers on first hover or focus. Concurrent clicks for one message share one request. A reconnect invalidates loaded controllers so their next interaction reads current Host state. The existing branch action remains visible and unchanged; it does not create a marker.

If the Host reports `child-created-provenance-failed`, the client refreshes and opens the child, then shows a localized warning because the marker was not stored. Other business or transport failures leave the parent open and expose a warning.

## Related documentation

- [Host provenance service](../../session/fork-provenance/README.md)
- [Conversation UI](../ui-conversation/README.md)
- [Exact fork provenance decision](../../../.agents/notes/implemented/architecture/2026-08-29-exact-message-fork-provenance.md)

## Dev Note

None.

## Model Experience

### Tracked fork action

#### What the model sees

Nothing. The `tracked-fork` action and marker are browser presentation over Host sidecar state.

#### Token effect

Zero.

#### KV Cache effect

Independent.

## Known Limitations and Deferred Work

- Only forks initiated by this action produce markers; the built-in branch action and non-Web clients remain untracked.
- Marker state updates after the Host response rather than optimistically.
- Marker wording reports the count of children created from the message; it does not list or navigate those children.
