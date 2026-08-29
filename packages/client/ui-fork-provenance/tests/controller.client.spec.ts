import { describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { MessageId } from '@deepseek-ai/dsh-client-connection/client'
import { ForkProvenanceController } from '../src/client/controller.ts'

const record = {
  parentSessionId: SessionId('parent'), parentMessageId: 'message-1' as MessageId,
  parentEventSeq: 4, parentTurnEndSeq: 5, childSessionId: SessionId('child'), createdAt: 10,
}

describe('ForkProvenanceController', () => {
  it('loads once and groups records by exact message id', async () => {
    const remote = { list: vi.fn().mockResolvedValue({ ok: true, value: { ok: true, value: { records: [record] } } }), fork: vi.fn() }
    const controller = new ForkProvenanceController(remote, { refresh: vi.fn(), open: vi.fn() }, SessionId('parent'))
    await Promise.all([controller.ensure(), controller.ensure()])
    expect(remote.list).toHaveBeenCalledOnce()
    expect(controller.getSnapshot().records.get('message-1' as MessageId)).toEqual([record])
  })

  it('forks the addressed message and opens the durable child after refresh', async () => {
    const order: string[] = []
    const remote = {
      list: vi.fn().mockResolvedValue({ ok: true, value: { ok: true, value: { records: [] } } }),
      fork: vi.fn().mockResolvedValue({ ok: true, value: { ok: true, value: { record } } }),
    }
    const controller = new ForkProvenanceController(remote, {
      refresh: vi.fn(async () => { order.push('refresh') }),
      open: vi.fn(async (id) => { order.push(`open:${id}`) }),
    }, SessionId('parent'))
    await controller.fork('message-1' as MessageId)
    expect(remote.fork).toHaveBeenCalledWith({ sessionId: SessionId('parent'), messageId: 'message-1' })
    expect(order).toEqual(['refresh', 'open:child'])
    expect(controller.getSnapshot().records.get('message-1' as MessageId)).toHaveLength(1)
  })

  it('opens a child returned by the partial-failure result', async () => {
    const open = vi.fn()
    const remote = {
      list: vi.fn().mockResolvedValue({ ok: true, value: { ok: true, value: { records: [] } } }),
      fork: vi.fn().mockResolvedValue({ ok: true, value: { ok: false, error: { code: 'child-created-provenance-failed', childSessionId: SessionId('child') } } }),
    }
    const controller = new ForkProvenanceController(remote, { refresh: vi.fn(), open }, SessionId('parent'))
    const result = await controller.fork('message-1' as MessageId)
    expect(result).toEqual({ ok: false, error: { code: 'child-created-provenance-failed' } })
    expect(open).toHaveBeenCalledWith(SessionId('child'))
  })

  it('opens a child selected from a provenance marker', async () => {
    const open = vi.fn()
    const controller = new ForkProvenanceController({ list: vi.fn(), fork: vi.fn() }, {
      refresh: vi.fn(), open,
    }, SessionId('parent'))

    await controller.openChild(SessionId('child'))

    expect(open).toHaveBeenCalledWith(SessionId('child'))
  })
})
