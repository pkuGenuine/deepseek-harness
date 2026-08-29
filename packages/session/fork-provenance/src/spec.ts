/** Durable storage-domain declaration for exact message forks. */

import { z } from 'zod'
import type { MessageId } from '@deepseek-ai/dsh-llm/brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { ForkProvenanceRecord } from './types.ts'

const nonNegativeSafeInteger = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const sessionIdSchema = z.string().min(1).transform(value => value as SessionId)
const messageIdSchema = z.string().min(1).transform(value => value as MessageId)

/** Runtime schema for one exact message-to-child relationship. */
export const forkProvenanceRecordSchema = z.object({
  parentSessionId: sessionIdSchema,
  parentMessageId: messageIdSchema,
  parentEventSeq: nonNegativeSafeInteger,
  parentTurnEndSeq: nonNegativeSafeInteger,
  childSessionId: sessionIdSchema,
  createdAt: nonNegativeSafeInteger,
}).refine(record => record.parentTurnEndSeq >= record.parentEventSeq, {
  path: ['parentTurnEndSeq'],
  message: 'fork provenance Turn boundary must not precede its message event',
}) satisfies z.ZodType<ForkProvenanceRecord>

/** Persisted fields that fence a sidecar row to one parent lifecycle. */
export const forkProvenanceSessionIdentitySchema = z.object({
  createdAt: nonNegativeSafeInteger,
  cwd: z.string().optional(),
})

/** Parent lifecycle identity inferred from its durable schema. */
export type ForkProvenanceSessionIdentity = z.infer<typeof forkProvenanceSessionIdentitySchema>

/** One parent Session sidecar with child identities unique inside the row. */
export const forkProvenanceRowSchema = z.object({
  session: forkProvenanceSessionIdentitySchema,
  records: z.array(forkProvenanceRecordSchema),
}).superRefine((row, ctx) => {
  const childIds = new Set<string>()
  row.records.forEach((record, index) => {
    if (childIds.has(record.childSessionId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['records', index, 'childSessionId'],
        message: `duplicate fork provenance child '${record.childSessionId}'`,
      })
    }
    childIds.add(record.childSessionId)
  })
})

/** Durable sidecar row inferred from {@link forkProvenanceRowSchema}. */
export type ForkProvenanceRow = z.infer<typeof forkProvenanceRowSchema>

/** One lifecycle-fenced provenance record set per parent Session id. */
export const forkProvenanceDomainSpec = defineDomain({
  name: 'fork_provenance',
  version: 0,
  tables: {
    sessions: domainTable<SessionId, ForkProvenanceRow>(forkProvenanceRowSchema),
  },
})
