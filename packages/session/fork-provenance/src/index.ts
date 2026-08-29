/** Exact assistant-message fork provenance stored outside the Session log. */

import { Context, Service } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import { deriveEventMessage, isAppendSurfaceEvent } from '@deepseek-ai/dsh-session/surface'
import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionInspection } from '@deepseek-ai/dsh-session-persistence'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { forkProvenanceDomainSpec } from './spec.ts'
import type { ForkProvenanceRow, ForkProvenanceSessionIdentity } from './spec.ts'
import type {
  ForkProvenanceFailure,
  ForkProvenanceForkRequest,
  ForkProvenanceForkResult,
  ForkProvenanceListRequest,
  ForkProvenanceListResult,
  ForkProvenanceListValue,
  ForkProvenanceRecord,
  ForkProvenanceRejected,
  ForkProvenanceSessionNotFound,
  ForkProvenanceSuccess,
} from './types.ts'

export type * from './types.ts'
export {
  forkProvenanceDomainSpec,
  forkProvenanceRecordSchema,
  forkProvenanceRowSchema,
  forkProvenanceSessionIdentitySchema,
} from './spec.ts'
export type { ForkProvenanceRow, ForkProvenanceSessionIdentity } from './spec.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Exact message-to-child fork provenance service. */
    forkProvenance: ForkProvenanceService
  }
}

const EMPTY_RECORDS: readonly ForkProvenanceRecord[] = Object.freeze([])

/** Copy and freeze one record before it crosses a service boundary. */
function snapshotRecord(record: ForkProvenanceRecord): ForkProvenanceRecord {
  return Object.freeze({ ...record })
}

/** Copy and freeze one list response. */
function snapshotList(records: readonly ForkProvenanceRecord[]): ForkProvenanceListValue {
  return Object.freeze({ records: Object.freeze(records.map(snapshotRecord)) })
}

/** Build a frozen success result. */
function success<T>(value: T): ForkProvenanceSuccess<T> {
  return Object.freeze({ ok: true, value })
}

/** Build a frozen handled failure. */
function rejected<E extends ForkProvenanceFailure>(error: E): ForkProvenanceRejected<E> {
  return Object.freeze({ ok: false, error: Object.freeze(error) })
}

/** Project fields that distinguish one persisted parent lifecycle. */
function identityOf(header: SessionHeader): ForkProvenanceSessionIdentity {
  return Object.freeze({
    createdAt: header.createdAt,
    ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
  })
}

/** Whether a sidecar row belongs to the inspected parent lifecycle. */
function sameIdentity(row: ForkProvenanceRow, header: SessionHeader): boolean {
  return row.session.createdAt === header.createdAt && row.session.cwd === header.cwd
}

/** Freeze a complete replacement row before storage receives it. */
function rowSnapshot(
  session: ForkProvenanceSessionIdentity,
  records: readonly ForkProvenanceRecord[],
): ForkProvenanceRow {
  const copied = records.map(snapshotRecord)
  Object.freeze(copied)
  return Object.freeze({
    session,
    records: copied,
  })
}

/** Definite Session lookup that preserves catalog corruption as an exception. */
type KnownSession =
  | ForkProvenanceSuccess<SessionInspection>
  | ForkProvenanceRejected<ForkProvenanceSessionNotFound>

/** Resolved append-origin assistant event and its completed Turn boundary. */
interface ResolvedTarget {
  readonly message: SessionEvent<'assistant/message'>
  readonly turnEnd: SessionEvent<'turn/end'>
}

/** Host service that owns exact fork creation and its durable sidecar. */
export class ForkProvenanceService extends TypertRemoteService {
  static inject = ['storageDomain', 'sessionPersistence', 'sessions', 'sessionController']

  private table?: KvTable<SessionId, ForkProvenanceRow>
  private readonly operationTails = new Map<SessionId, Promise<void>>()
  private mutationAdmissionOpen = true

  /** @param ctx - Host context carrying Session, fork, and storage services. */
  constructor(ctx: Context) {
    super(ctx, 'forkProvenance')
  }

  /** Open and own the provenance sidecar domain. */
  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(forkProvenanceDomainSpec)
    this.ctx.effect(() => async () => {
      this.mutationAdmissionOpen = false
      await Promise.all(this.operationTails.values())
      await domain.close()
    }, 'fork-provenance.domainClose')
    this.table = domain.table('sessions')
  }

  /**
   * Read exact forks belonging to one current parent lifecycle.
   * @param request - parent Session identity.
   * @returns immutable records or a definite not-found failure.
   */
  @Remote('list')
  async list(request: ForkProvenanceListRequest): Promise<ForkProvenanceListResult> {
    const known = await this.inspectSession(request.sessionId)
    if (!known.ok) return known
    const row = this.requireTable().get(request.sessionId)
    return success(snapshotList(
      row !== undefined && sameIdentity(row, known.value.meta) ? row.records : EMPTY_RECORDS,
    ))
  }

  /**
   * Create and record a child from one exact finalized assistant message.
   * @param request - parent Session and durable message identity.
   * @returns the stored relationship or one handled failure.
   */
  @Remote('fork')
  fork(request: ForkProvenanceForkRequest): Promise<ForkProvenanceForkResult> {
    return this.enqueue(request.sessionId, async () => {
      const known = await this.inspectSession(request.sessionId)
      if (!known.ok) return known
      const target = this.resolveTarget(known.value, request.messageId)
      if (target === undefined) {
        return rejected({
          code: 'target-not-found',
          sessionId: request.sessionId,
          messageId: request.messageId,
        })
      }
      if (target.turnEnd === undefined) {
        return rejected({
          code: 'fork-unavailable',
          sessionId: request.sessionId,
          messageId: request.messageId,
        })
      }

      const child = await this.ctx.sessionController.fork({
        sessionId: request.sessionId,
        atSeq: target.message.seq,
      })
      try {
        const liveChild = this.ctx.sessions.get(child.sessionId)
        if (liveChild === undefined) {
          throw new Error(`fork-provenance: child '${child.sessionId}' is not live after creation`)
        }
        if (!(await this.ctx.sessions.flush(liveChild))) {
          throw new Error(`fork-provenance: no durability listener participated for child '${child.sessionId}'`)
        }
        const record = snapshotRecord({
          parentSessionId: request.sessionId,
          parentMessageId: request.messageId,
          parentEventSeq: target.message.seq,
          parentTurnEndSeq: target.turnEnd.seq,
          childSessionId: child.sessionId,
          createdAt: Date.now(),
        })
        const table = this.requireTable()
        const stored = table.get(request.sessionId)
        const records = stored !== undefined && sameIdentity(stored, known.value.meta)
          ? stored.records
          : EMPTY_RECORDS
        await table.put(
          request.sessionId,
          rowSnapshot(identityOf(known.value.meta), [...records, record]),
        )
        return success(Object.freeze({ record: snapshotRecord(record) }))
      } catch {
        return rejected({
          code: 'child-created-provenance-failed',
          childSessionId: child.sessionId,
        })
      }
    })
  }

  /** Resolve an exact append-origin message and its same-Turn close. */
  private resolveTarget(
    inspection: SessionInspection,
    messageId: ForkProvenanceForkRequest['messageId'],
  ): (Omit<ResolvedTarget, 'turnEnd'> & { readonly turnEnd: SessionEvent<'turn/end'> | undefined }) | undefined {
    const message = inspection.events.find((event): event is SessionEvent<'assistant/message'> => {
      if (event.type !== 'assistant/message' || !isAppendSurfaceEvent(event)) return false
      const derived = deriveEventMessage(event)
      return derived?.role === 'assistant' && derived.id === messageId
    })
    if (message === undefined) return undefined
    return {
      message,
      turnEnd: inspection.events.find((event): event is SessionEvent<'turn/end'> =>
        event.type === 'turn/end'
        && event.data.turn === message.data.turn
        && event.seq >= message.seq),
    }
  }

  /** Resolve a live owner or a definite persisted catalog entry. */
  private async inspectSession(sessionId: SessionId): Promise<KnownSession> {
    if (this.ctx.sessions.get(sessionId) === undefined) {
      const snapshots = await this.ctx.sessionPersistence.listSnapshots()
      if (!snapshots.some(snapshot => snapshot.header.id === sessionId)
        && this.ctx.sessions.get(sessionId) === undefined) {
        return rejected({ code: 'session-not-found', sessionId })
      }
    }
    return success(await this.ctx.sessionPersistence.inspect(sessionId))
  }

  /** Queue a complete fork and sidecar mutation behind earlier parent work. */
  private enqueue<T>(sessionId: SessionId, operation: () => Promise<T>): Promise<T> {
    if (!this.mutationAdmissionOpen) {
      return Promise.reject(new Error('fork-provenance: service is disposing'))
    }
    const previous = this.operationTails.get(sessionId) ?? Promise.resolve()
    const result = previous.then(operation)
    const tail = result.then(() => undefined, () => undefined)
    this.operationTails.set(sessionId, tail)
    return result.finally(() => {
      if (this.operationTails.get(sessionId) === tail) this.operationTails.delete(sessionId)
    })
  }

  /** Resolve the initialized durable table or fail a broken lifecycle. */
  private requireTable(): KvTable<SessionId, ForkProvenanceRow> {
    if (this.table === undefined) throw new Error('fork-provenance: durable domain is not initialized')
    return this.table
  }
}

export default ForkProvenanceService
