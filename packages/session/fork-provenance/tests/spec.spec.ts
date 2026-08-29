import { describe, expect, it } from 'vitest'
import { MessageId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { forkProvenanceRowSchema } from '../src/spec.ts'

const valid = {
  session: { createdAt: 10, cwd: '/workspace' },
  records: [{
    parentSessionId: SessionId('parent'),
    parentMessageId: MessageId('message-1'),
    parentEventSeq: 4,
    parentTurnEndSeq: 7,
    childSessionId: SessionId('child'),
    createdAt: 20,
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
    ['blank parent id', { ...valid.records[0], parentSessionId: '' }],
    ['blank message id', { ...valid.records[0], parentMessageId: '' }],
    ['blank child id', { ...valid.records[0], childSessionId: '' }],
    ['unsafe event sequence', { ...valid.records[0], parentEventSeq: Number.MAX_SAFE_INTEGER + 1 }],
    ['negative turn boundary', { ...valid.records[0], parentTurnEndSeq: -1 }],
    ['turn boundary before message', { ...valid.records[0], parentEventSeq: 8 }],
    ['negative creation time', { ...valid.records[0], createdAt: -1 }],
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
