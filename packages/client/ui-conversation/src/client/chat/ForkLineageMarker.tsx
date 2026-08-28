import { memo } from 'react'
import { IconBranchOutline16, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId, SessionListState } from '@deepseek-ai/dsh-client-runtime/client'
import type { ChatViewSlotProps } from '../contract/slots.ts'
import css from './ForkLineageMarker.module.css'

interface ForkLineageMarkerProps {
  /** The anchor seq of the current message turn tail. */
  seq: number
  /** List snapshot selector (yields forkChildrenByParent + current). */
  useSessions: SnapshotSelectorHook<SessionListState>
  /** Open an existing session by id (ordinary navigation to the fork child). */
  openSession: (sessionId: SessionId) => void
  /** The owning view's locale seat. */
  t: ChatViewSlotProps['t']
}

/**
 * Render a "forked here" link for every fork child whose boundary is this
 * message. Clicking opens the child session through ordinary navigation
 * (not the subagent transport).
 * @param props - anchor seq, list selector, open callback, locale seat.
 * @returns the marker row, or null when no fork cut at this message.
 */
export const ForkLineageMarker = memo(function ForkLineageMarker({
  seq, useSessions, openSession, t,
}: ForkLineageMarkerProps) {
  // Select stable references and derive outside the selector: a selector that
  // builds a fresh array would compare unequal on every store notification.
  const forkChildrenByParent = useSessions(state => state.forkChildrenByParent)
  const current = useSessions(state => state.current)
  const children = current === undefined
    ? []
    : (forkChildrenByParent[current] ?? []).filter(entry => entry.forkBoundarySeq === seq)
  if (children.length === 0) return null
  return (
    <div className={css.root} data-fork-lineage>
      {children.map(child => (
        <Tooltip key={child.id} label={t('message.openFork')} side="bottom">
          <button
            type="button"
            className={css.action}
            aria-label={t('message.openFork')}
            onClick={() => { openSession(child.id) }}
          >
            <IconBranchOutline16 />
            <span className={css.label}>{t('message.forkedHere')}</span>
            {child.running && <span className={css.running} aria-hidden />}
          </button>
        </Tooltip>
      ))}
    </div>
  )
})
