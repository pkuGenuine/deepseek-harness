/**
 * Public request, value, and failure vocabulary for exact message forks.
 * @module @deepseek-ai/dsh-fork-provenance/types
 */

import type { MessageId } from '@deepseek-ai/dsh-llm/brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Durable relationship created by one tracked message fork. */
export interface ForkProvenanceRecord {
  /** Source Session selected by the user. */
  readonly parentSessionId: SessionId
  /** Finalized assistant message selected by the user. */
  readonly parentMessageId: MessageId
  /** Source `assistant/message` event sequence. */
  readonly parentEventSeq: number
  /** Completed Turn boundary used by the existing fork service. */
  readonly parentTurnEndSeq: number
  /** Child Session created from the selected Turn. */
  readonly childSessionId: SessionId
  /** Host-assigned creation time in Unix epoch milliseconds. */
  readonly createdAt: number
}

/** Read tracked children belonging to one parent Session lifecycle. */
export interface ForkProvenanceListRequest {
  /** Parent Session whose tracked children should be returned. */
  readonly sessionId: SessionId
}

/** Tracked children in creation order. */
export interface ForkProvenanceListValue {
  /** Fresh immutable provenance snapshots. */
  readonly records: readonly ForkProvenanceRecord[]
}

/** Create a tracked child from one finalized assistant message. */
export interface ForkProvenanceForkRequest {
  /** Source Session that owns the message. */
  readonly sessionId: SessionId
  /** Finalized append-origin assistant message selected by the user. */
  readonly messageId: MessageId
}

/** Successful tracked-fork value. */
export interface ForkProvenanceForkValue {
  /** Persisted relationship between the selected message and child. */
  readonly record: ForkProvenanceRecord
}

/** No persisted Session header exists for the requested id. */
export interface ForkProvenanceSessionNotFound {
  readonly code: 'session-not-found'
  readonly sessionId: SessionId
}

/** The id does not name a finalized append-origin assistant message. */
export interface ForkProvenanceTargetNotFound {
  readonly code: 'target-not-found'
  readonly sessionId: SessionId
  readonly messageId: MessageId
}

/** The selected message does not belong to a completed Turn. */
export interface ForkProvenanceForkUnavailable {
  readonly code: 'fork-unavailable'
  readonly sessionId: SessionId
  readonly messageId: MessageId
}

/** Child creation succeeded but its provenance sidecar could not be saved. */
export interface ForkProvenanceChildCreatedFailure {
  readonly code: 'child-created-provenance-failed'
  readonly childSessionId: SessionId
}

/** Handled failures returned by exact fork operations. */
export type ForkProvenanceFailure =
  | ForkProvenanceSessionNotFound
  | ForkProvenanceTargetNotFound
  | ForkProvenanceForkUnavailable
  | ForkProvenanceChildCreatedFailure

/** Successful public operation result. */
export interface ForkProvenanceSuccess<T> {
  readonly ok: true
  readonly value: T
}

/** Rejected public operation result. */
export interface ForkProvenanceRejected<E extends ForkProvenanceFailure> {
  readonly ok: false
  readonly error: E
}

/** Result returned by the provenance list operation. */
export type ForkProvenanceListResult =
  | ForkProvenanceSuccess<ForkProvenanceListValue>
  | ForkProvenanceRejected<ForkProvenanceSessionNotFound>

/** Result returned by the tracked fork operation. */
export type ForkProvenanceForkResult =
  | ForkProvenanceSuccess<ForkProvenanceForkValue>
  | ForkProvenanceRejected<ForkProvenanceFailure>
