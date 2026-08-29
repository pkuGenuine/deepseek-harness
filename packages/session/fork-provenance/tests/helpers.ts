import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { createAssistantMessage, createUserMessage } from '@deepseek-ai/dsh-llm'
import type { MessageId } from '@deepseek-ai/dsh-llm/brand'
import SessionStore, {
  SESSION_FORMAT_VERSION,
  Session,
  SessionId,
  type SessionEvent,
  type SessionHeader,
} from '@deepseek-ai/dsh-session'
import SessionPersistence, {
  SessionPersistenceRevision,
  type SessionInspection,
  type SessionLocation,
  type SessionPersistenceSnapshot,
} from '@deepseek-ai/dsh-session-persistence'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import ForkProvenanceService from '../src/index.ts'

/** Controllable persistence provider for provenance service tests. */
class TestPersistence extends SessionPersistence {
  override readonly supportsRawArtifacts = false
  static inject = ['sessions']
  readonly durable = new Map<SessionId, SessionInspection>()
  flushes: SessionId[] = []

  locate(_meta: SessionHeader): SessionLocation | undefined { return undefined }
  create(_meta: SessionHeader): Promise<void> { return Promise.resolve() }
  append(_id: SessionId, _events: readonly SessionEvent[]): Promise<void> { return Promise.resolve() }
  borrowSession(_id: SessionId): ReturnType<SessionPersistence['borrowSession']> {
    return Promise.reject(new Error('not used'))
  }
  load(id: SessionId): Promise<SessionInspection> { return this.readFrom(id, 0) }
  inspect(id: SessionId): Promise<SessionInspection> {
    const live = this.ctx.sessions.get(id)
    if (live !== undefined) return Promise.resolve({ meta: live.header, events: live.events })
    const stored = this.durable.get(id)
    return stored === undefined
      ? Promise.reject(new Error(`test persistence: session '${id}' not found`))
      : Promise.resolve(stored)
  }
  readFrom(
    id: SessionId,
    fromSeq: number,
    _signal?: AbortSignal,
  ): Promise<{ meta: SessionHeader; events: SessionEvent[] }> {
    const stored = this.durable.get(id)
    return stored === undefined
      ? Promise.reject(new Error(`test persistence: session '${id}' not found`))
      : Promise.resolve({ meta: stored.meta, events: stored.events.filter(event => event.seq >= fromSeq) })
  }
  list(): Promise<SessionHeader[]> {
    return Promise.resolve([...this.durable.values()].map(value => value.meta))
  }
  listSnapshots(): Promise<SessionPersistenceSnapshot[]> {
    return Promise.resolve([...this.durable.values()].map((value, index) => ({
      header: value.meta,
      revision: SessionPersistenceRevision(`test:${index}:${value.events.length}`),
    })))
  }
  persist(session: Session): void {
    this.durable.set(session.id, { meta: session.header, events: [...session.events] })
  }
}

export interface ForkFixture {
  readonly session: Session
  readonly assistantMessageId: MessageId
  readonly assistantEventSeq: number
  readonly turnEndSeq: number
}

/** Append one completed Turn with one finalized assistant message. */
export function appendForkFixture(session: Session): Omit<ForkFixture, 'session'> {
  session.append('turn/start', { turn: 1 })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'Question' }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  const assistant = createAssistantMessage({
    content: [{ type: 'text', text: 'Answer' }],
    source: { provider: 'test', model: 'test' },
  })
  const assistantEvent = session.append('assistant/message', {
    turn: 1, step: 1, message: assistant,
  }, { surfaceOp: 'append' })
  session.append('step/end', { turn: 1, step: 1 })
  const turnEnd = session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  return {
    assistantMessageId: assistant.id,
    assistantEventSeq: assistantEvent.seq,
    turnEndSeq: turnEnd.seq,
  }
}

export interface TestHarness {
  readonly ctx: Context
  readonly persistence: TestPersistence
  dispose(): Promise<void>
}

/** Compose provenance over real Session and storage-domain services. */
export async function setupHarness(): Promise<TestHarness> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-fork-provenance-test-'))
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(TestPersistence)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  let childCounter = 0
  ctx.provide('sessionController', {
    fork: async ({ sessionId, atSeq }: { sessionId: SessionId; atSeq?: number }) => {
      const source = ctx.sessions.get(sessionId)
      if (source === undefined) throw new Error(`missing source '${sessionId}'`)
      const boundary = source.events.find(event => event.type === 'turn/end' && event.seq >= (atSeq ?? 0))
      if (boundary === undefined) throw new Error('missing completed Turn')
      const childId = SessionId(`child-${++childCounter}`)
      ctx.sessions.fork(source, boundary.seq, childId)
      return { sessionId: childId }
    },
  } as never)
  ctx.on('session/flush', (session) => {
    const persistence = ctx.sessionPersistence as unknown as TestPersistence
    persistence.flushes.push(session.id)
    persistence.persist(session)
  })
  await ctx.plugin(ForkProvenanceService)
  return {
    ctx,
    persistence: ctx.sessionPersistence as unknown as TestPersistence,
    async dispose() {
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    },
  }
}

/** Create and persist one parent fixture. */
export function parentFixture(harness: TestHarness, rawId: string): ForkFixture {
  const session = harness.ctx.sessions.create(SessionId(rawId), {
    meta: { createdAt: 1_700_000_000_000, cwd: '/workspace' },
  })
  const fixture = { session, ...appendForkFixture(session) }
  harness.persistence.persist(session)
  return fixture
}

/** Create one detached cold fixture. */
export function coldFixture(rawId: string): ForkFixture {
  const id = SessionId(rawId)
  const session = Session.create(id, [], {
    version: SESSION_FORMAT_VERSION,
    id,
    createdAt: 1_700_000_000_000,
    cwd: '/workspace',
  })
  return { session, ...appendForkFixture(session) }
}
