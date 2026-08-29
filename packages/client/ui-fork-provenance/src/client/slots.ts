/** Injected face for the tracked fork assistant action. */
import type { InjectFace, PropsLocale, PropsRuntime, HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MessageId } from '@deepseek-ai/dsh-client-connection/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ForkProvenanceActionResult, ForkProvenanceView } from './controller.ts'
import type {} from './locales.ts'

/** Business operations injected for one Session. */
export interface ForkProvenanceInjected {
  hooks: { forkProvenance: HostObservable<ForkProvenanceView> }
  ensure: () => Promise<ForkProvenanceActionResult>
  fork: (messageId: MessageId) => Promise<ForkProvenanceActionResult>
  openChild: (sessionId: SessionId) => Promise<void>
}

/** Complete props for one tracked fork action. */
export type ForkProvenanceActionProps = PropsRuntime<'conversation.chat.assistant-actions'>
  & InjectFace<ForkProvenanceInjected>
  & PropsLocale<'forkProvenance'>
