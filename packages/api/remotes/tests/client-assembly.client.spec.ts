import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { apply } from '../src/client/index.ts'

describe('Client Remote assembly', () => {
  it('mounts the exact fork provenance namespace', async () => {
    const ctx = new Context()
    const mounted: Array<{ descriptors?: readonly { namespace: string; method: string }[] }> = []
    ctx.provide('remote', {
      async $mount(contribution: { descriptors?: readonly { namespace: string; method: string }[] }) {
        mounted.push(contribution)
        return async () => {}
      },
    })

    const dispose = await apply(ctx)
    const contribution = mounted.find(item =>
      item.descriptors?.some(descriptor => descriptor.namespace === 'forkProvenance'))

    expect(contribution?.descriptors
      ?.filter(descriptor => descriptor.namespace === 'forkProvenance')
      .map(descriptor => descriptor.method).sort())
      .toEqual(['fork', 'list'])
    await dispose()
  })
})
