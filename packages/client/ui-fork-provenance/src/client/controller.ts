/** Browser-local state for exact-message fork provenance. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { MessageId } from '@deepseek-ai/dsh-client-connection/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  ForkProvenanceForkRequest, ForkProvenanceForkResult, ForkProvenanceListRequest,
  ForkProvenanceListResult, ForkProvenanceRecord,
} from '@deepseek-ai/dsh-fork-provenance/types'

/** Remote methods used by one provenance controller. */
export interface ForkProvenanceRemote {
  list: (request: ForkProvenanceListRequest) => Promise<RemoteResult<ForkProvenanceListResult>>
  fork: (request: ForkProvenanceForkRequest) => Promise<RemoteResult<ForkProvenanceForkResult>>
}

/** Session navigation performed after a child is durably created. */
export interface ForkProvenanceSessions {
  refresh: () => void | Promise<void>
  open: (sessionId: SessionId) => void | Promise<void>
}

/** Immutable state shared by every assistant action in one Session. */
export interface ForkProvenanceView {
  status: 'cold' | 'loading' | 'ready' | 'error'
  records: ReadonlyMap<MessageId, readonly ForkProvenanceRecord[]>
  pending: ReadonlySet<MessageId>
  error: string | null
}

/** Settled user action result. */
export type ForkProvenanceActionResult = { ok: true } | { ok: false; error: { code: string } }

const INITIAL: ForkProvenanceView = {
  status: 'cold',
  records: new Map<MessageId, readonly ForkProvenanceRecord[]>(),
  pending: new Set<MessageId>(),
  error: null,
}

/** Per-Session object layer for exact-message fork provenance. */
export class ForkProvenanceController implements HostObservable<ForkProvenanceView> {
  private view = INITIAL
  private readonly listeners = new Set<() => void>()
  private load: Promise<ForkProvenanceActionResult> | null = null
  private readonly operations = new Map<MessageId, Promise<ForkProvenanceActionResult>>()

  /** @param remote - generated Host namespace. @param sessions - navigation service. @param sessionId - parent Session. */
  constructor(
    private readonly remote: ForkProvenanceRemote,
    private readonly sessions: ForkProvenanceSessions,
    private readonly sessionId: SessionId,
  ) {}

  /** Return the current immutable view. */
  getSnapshot = (): ForkProvenanceView => this.view

  /** Subscribe to view replacement. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Load provenance once, sharing an in-flight read.
   * @returns the settled load result.
   */
  ensure(): Promise<ForkProvenanceActionResult> {
    if (this.view.status === 'ready') return Promise.resolve({ ok: true })
    if (this.load !== null) return this.load
    this.publish({ ...this.view, status: 'loading', error: null })
    const pending = this.read()
    this.load = pending
    return pending.finally(() => { this.load = null })
  }

  /** Invalidate loaded state after reconnect; the next interaction reloads it. */
  invalidate(): void {
    if (this.view.status !== 'cold') this.publish({ ...this.view, status: 'cold', error: null })
  }

  /**
   * Fork from one exact assistant message. Concurrent clicks share one call.
   * @param messageId - finalized assistant message selected by the user.
   * @returns the settled fork and navigation result.
   */
  fork(messageId: MessageId): Promise<ForkProvenanceActionResult> {
    const active = this.operations.get(messageId)
    if (active !== undefined) return active
    const operation = this.commit(messageId)
    this.operations.set(messageId, operation)
    return operation.finally(() => { this.operations.delete(messageId) })
  }

  /**
   * Open one child named by a durable provenance record.
   * @param sessionId - child Session to open.
   */
  async openChild(sessionId: SessionId): Promise<void> {
    await this.sessions.open(sessionId)
  }

  /** Release browser-local subscriptions. */
  dispose(): void { this.listeners.clear() }

  private async read(): Promise<ForkProvenanceActionResult> {
    const response = await this.remote.list({ sessionId: this.sessionId })
    if (!response.ok) return this.failLoad(response.error.code)
    if (!response.value.ok) return this.failLoad(response.value.error.code)
    const records = new Map<MessageId, ForkProvenanceRecord[]>()
    for (const record of response.value.value.records) {
      const current = records.get(record.parentMessageId) ?? []
      records.set(record.parentMessageId, [...current, record])
    }
    this.publish({ status: 'ready', records, pending: this.view.pending, error: null })
    return { ok: true }
  }

  private async commit(messageId: MessageId): Promise<ForkProvenanceActionResult> {
    await this.ensure()
    this.publish({ ...this.view, pending: new Set([...this.view.pending, messageId]), error: null })
    const response = await this.remote.fork({ sessionId: this.sessionId, messageId })
    let childId: SessionId | undefined
    let result: ForkProvenanceActionResult
    if (!response.ok) {
      result = { ok: false, error: { code: response.error.code } }
    } else if (!response.value.ok) {
      const failure = response.value.error
      childId = failure.code === 'child-created-provenance-failed' ? failure.childSessionId : undefined
      result = { ok: false, error: { code: failure.code } }
    } else {
      const record = response.value.value.record
      childId = record.childSessionId
      const records = new Map(this.view.records)
      records.set(messageId, [...(records.get(messageId) ?? []), record])
      this.publish({ ...this.view, records })
      result = { ok: true }
    }
    const pending = new Set(this.view.pending)
    pending.delete(messageId)
    this.publish({ ...this.view, pending, error: result.ok ? null : result.error.code })
    if (childId !== undefined) {
      await this.sessions.refresh()
      try {
        await this.sessions.open(childId)
      } catch {
        // The first refresh may reuse a list pull that began before Host child creation.
        await this.sessions.refresh()
        await this.sessions.open(childId)
      }
    }
    return result
  }

  private failLoad(code: string): ForkProvenanceActionResult {
    this.publish({ ...this.view, status: 'error', error: code })
    return { ok: false, error: { code } }
  }

  private publish(view: ForkProvenanceView): void {
    this.view = view
    for (const listener of this.listeners) listener()
  }
}
