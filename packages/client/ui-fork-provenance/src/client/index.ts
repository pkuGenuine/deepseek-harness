/** Client plugin contributing exact-message fork provenance controls. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { ForkProvenanceController } from './controller.ts'
import { ForkProvenanceAction } from './ForkProvenanceAction.tsx'
import type { ForkProvenanceInjected } from './slots.ts'
import { en, zh } from './locales.ts'

export * from './controller.ts'
export type * from './slots.ts'
export type { ForkProvenanceKey } from './locales.ts'

/** Required browser services. */
export const inject = ['slots', 'remote', 'remote.forkProvenance', 'locale', 'sessions']

/** Register the tracked-fork action and its per-Session controller cache. */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('forkProvenance', { zh, en }), 'ui-fork-provenance: dictionaries')
  const controllers = new Map<SessionId, ForkProvenanceController>()
  const controllerFor = (sessionId: SessionId): ForkProvenanceController => {
    let controller = controllers.get(sessionId)
    if (controller === undefined) {
      controller = new ForkProvenanceController(ctx.remote.forkProvenance, ctx.sessions, sessionId)
      controllers.set(sessionId, controller)
    }
    return controller
  }
  ctx.on('connection/reset', () => {
    for (const controller of controllers.values()) controller.invalidate()
  })
  ctx.slots.inject('conversation.chat.assistant-actions', () => {
    const dispose = ctx.slots.register({
      name: 'conversation.chat.assistant-actions',
      id: 'tracked-fork',
      order: 20,
      locale: 'forkProvenance',
      inject: (sessionId): ForkProvenanceInjected => {
        const controller = controllerFor(sessionId)
        return {
          hooks: { forkProvenance: controller },
          ensure: () => controller.ensure(),
          fork: messageId => controller.fork(messageId),
          openChild: sessionId => controller.openChild(sessionId),
        }
      },
    }, ForkProvenanceAction)
    return () => {
      dispose()
      for (const controller of controllers.values()) controller.dispose()
      controllers.clear()
    }
  })
}
