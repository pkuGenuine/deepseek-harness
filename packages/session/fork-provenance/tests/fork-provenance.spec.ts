import { afterEach, describe, expect, it } from 'vitest'
import { MessageId } from '@deepseek-ai/dsh-llm'
import { createAssistantMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { parentFixture, setupHarness, type TestHarness } from './helpers.ts'

const harnesses: TestHarness[] = []

async function harness(): Promise<TestHarness> {
  const value = await setupHarness()
  harnesses.push(value)
  return value
}

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map(value => value.dispose()))
})

describe('ForkProvenanceService', () => {
  it('publishes list and fork on the forkProvenance Remote namespace', async () => {
    const { ctx } = await harness()
    expect(ctx.forkProvenance.typertRemote.serviceKey).toBe('forkProvenance')
    expect(remoteMethods(ctx.forkProvenance)).toEqual([
      { method: 'list', invocation: { kind: 'direct' } },
      { method: 'fork', invocation: { kind: 'direct' } },
    ])
  })

  it('forks from and records the exact append-origin assistant message', async () => {
    const { ctx, persistence } = await harness()
    const parent = parentFixture({ ctx, persistence, dispose: async () => {} }, 'parent')

    const result = await ctx.forkProvenance.fork({
      sessionId: parent.session.id,
      messageId: parent.assistantMessageId,
    })

    expect(result).toMatchObject({ ok: true, value: { record: {
      parentSessionId: parent.session.id,
      parentMessageId: parent.assistantMessageId,
      parentEventSeq: parent.assistantEventSeq,
      parentTurnEndSeq: parent.turnEndSeq,
      childSessionId: SessionId('child-1'),
    } } })
    expect(persistence.flushes).toEqual([SessionId('child-1')])
    await expect(ctx.forkProvenance.list({ sessionId: parent.session.id })).resolves.toMatchObject({
      ok: true,
      value: { records: [{ childSessionId: SessionId('child-1') }] },
    })
  })

  it('rejects unknown Sessions and messages before creating a child', async () => {
    const { ctx, persistence } = await harness()
    const parent = parentFixture({ ctx, persistence, dispose: async () => {} }, 'parent')
    await expect(ctx.forkProvenance.list({ sessionId: SessionId('missing') })).resolves.toEqual({
      ok: false,
      error: { code: 'session-not-found', sessionId: SessionId('missing') },
    })
    await expect(ctx.forkProvenance.fork({
      sessionId: parent.session.id,
      messageId: MessageId('missing-message'),
    })).resolves.toEqual({
      ok: false,
      error: {
        code: 'target-not-found',
        sessionId: parent.session.id,
        messageId: MessageId('missing-message'),
      },
    })
    expect(ctx.sessions.list().map(session => session.id)).toEqual([parent.session.id])
  })

  it('rejects replacement-origin and incomplete-Turn targets before child creation', async () => {
    const { ctx, persistence } = await harness()
    const replacement = ctx.sessions.create(SessionId('replacement'), { meta: { createdAt: 1 } })
    replacement.append('turn/start', { turn: 1 })
    replacement.append('step/start', { turn: 1, step: 1 })
    const originalMessage = createAssistantMessage({
      content: [{ type: 'text', text: 'original' }],
      source: { provider: 'test', model: 'test' },
    })
    const originalEvent = replacement.append('assistant/message', {
      turn: 1, step: 1, message: originalMessage,
    }, { surfaceOp: 'append' })
    const replacedMessage = createAssistantMessage({
      content: [{ type: 'text', text: 'replacement' }],
      source: { provider: 'test', model: 'test' },
    })
    replacement.append('assistant/message', {
      turn: 1, step: 1, message: replacedMessage,
    }, {
      surfaceOp: { op: 'replace', start: originalEvent.seq, end: originalEvent.seq },
      sourceEventSeqs: [originalEvent.seq],
    })
    replacement.append('step/end', { turn: 1, step: 1 })
    replacement.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    persistence.persist(replacement)

    await expect(ctx.forkProvenance.fork({
      sessionId: replacement.id,
      messageId: replacedMessage.id,
    })).resolves.toMatchObject({ ok: false, error: { code: 'target-not-found' } })

    const incomplete = ctx.sessions.create(SessionId('incomplete'), { meta: { createdAt: 2 } })
    incomplete.append('turn/start', { turn: 1 })
    incomplete.append('step/start', { turn: 1, step: 1 })
    const unfinishedMessage = createAssistantMessage({
      content: [{ type: 'text', text: 'unfinished' }],
      source: { provider: 'test', model: 'test' },
    })
    incomplete.append('assistant/message', {
      turn: 1, step: 1, message: unfinishedMessage,
    }, { surfaceOp: 'append' })
    persistence.persist(incomplete)

    await expect(ctx.forkProvenance.fork({
      sessionId: incomplete.id,
      messageId: unfinishedMessage.id,
    })).resolves.toMatchObject({ ok: false, error: { code: 'fork-unavailable' } })
    expect(ctx.sessions.list()).toHaveLength(2)
  })

  it('serializes concurrent forks so both provenance records survive', async () => {
    const { ctx, persistence } = await harness()
    const parent = parentFixture({ ctx, persistence, dispose: async () => {} }, 'parent')

    const [first, second] = await Promise.all([
      ctx.forkProvenance.fork({ sessionId: parent.session.id, messageId: parent.assistantMessageId }),
      ctx.forkProvenance.fork({ sessionId: parent.session.id, messageId: parent.assistantMessageId }),
    ])

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    await expect(ctx.forkProvenance.list({ sessionId: parent.session.id })).resolves.toMatchObject({
      ok: true,
      value: { records: [
        { childSessionId: SessionId('child-1') },
        { childSessionId: SessionId('child-2') },
      ] },
    })
  })
})
