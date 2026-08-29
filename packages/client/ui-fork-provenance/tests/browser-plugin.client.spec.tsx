// @vitest-environment jsdom
import { Context, Service } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { apply, inject } from '../src/client/index.ts'
import * as hostPlugin from '../src/index.ts'
import type { ForkProvenanceInjected } from '../src/client/slots.ts'

describe('fork provenance browser plugin', () => {
  it('keeps browser dependencies off the Host plugin', () => {
    expect(hostPlugin).not.toHaveProperty('inject')
  })

  it('registers one per-session tracked-fork action and disposes it', async () => {
    const ctx = new Context()
    class RemoteService extends Service { constructor(root: Context) { super(root, 'remote') } }
    new RemoteService(ctx)
    ctx.provide('remote.forkProvenance', {
      list: vi.fn().mockResolvedValue({ ok: true, value: { ok: true, value: { records: [] } } }),
      fork: vi.fn(),
    })
    ctx.provide('sessions', { refresh: vi.fn(), open: vi.fn() })
    ctx.provide('locale', new LocaleRuntime(ctx))
    await ctx.plugin(SlotRegistry).await()
    ctx.slots.register({ name: 'root', children: { 'conversation.chat.assistant-actions': { kind: 'list', scope: 'session' } } } as never, (() => null) as never)

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const entry = ctx.slots.entries('conversation.chat.assistant-actions')[0]!
    expect(entry.options).toMatchObject({ id: 'tracked-fork', order: 20 })
    const injectFace = entry.inject as unknown as (sessionId: SessionId) => ForkProvenanceInjected
    expect(injectFace('parent' as SessionId).hooks.forkProvenance)
      .toBe(injectFace('parent' as SessionId).hooks.forkProvenance)

    await fiber.dispose()
    expect(ctx.slots.entries('conversation.chat.assistant-actions')).toHaveLength(0)
  })
})
