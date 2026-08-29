import { describe, expect, it } from 'vitest'
import { MessageId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { forkProvenanceRowSchema } from '../src/spec.ts'

const valid = {
  session: { createdAt: 10, cwd: '/workspace' },
  records: [{
    parentMessageId: MessageId('message-1'),
    childSessionId: SessionId('child'),
  }],
}

describe('forkProvenanceRowSchema', () => {
  it('accepts one lifecycle-fenced exact fork record', () => {
    expect(forkProvenanceRowSchema.parse(valid)).toEqual(valid)
  })

  it('rejects duplicate child identities', () => {
    expect(() => forkProvenanceRowSchema.parse({
      ...valid,
      records: [valid.records[0], valid.records[0]],
    })).toThrow(/duplicate fork provenance child/i)
  })

  it.each([
    ['blank message id', { ...valid.records[0], parentMessageId: '' }],
    ['blank child id', { ...valid.records[0], childSessionId: '' }],
  ])('rejects %s', (_label, record) => {
    expect(() => forkProvenanceRowSchema.parse({ ...valid, records: [record] })).toThrow()
  })

  it('rejects an invalid parent lifecycle timestamp', () => {
    expect(() => forkProvenanceRowSchema.parse({
      ...valid,
      session: { ...valid.session, createdAt: -1 },
    })).toThrow()
  })
})
