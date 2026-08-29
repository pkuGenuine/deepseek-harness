/** Exact-message fork action and durable marker. */
import { useRef, useState } from 'react'
import { IconBranchOutline16, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ForkProvenanceActionProps } from './slots.ts'
import css from './ForkProvenanceAction.module.css'

/** Render the tracked fork button for one finalized assistant message. */
export function ForkProvenanceAction({ messageId, ensure, fork, openChild, useForkProvenance, t }: ForkProvenanceActionProps) {
  const records = useForkProvenance(view => view.records.get(messageId) ?? [])
  const pending = useForkProvenance(view => view.pending.has(messageId))
  const [warning, setWarning] = useState<string | null>(null)
  const seeded = useRef(false)
  const seed = () => {
    if (seeded.current) return
    seeded.current = true
    void ensure()
  }
  const label = pending ? t('action.pending') : t('action.fork')
  return (
    <span className={css.root}>
      <Tooltip label={label} side="bottom">
        <button
          type="button"
          className={css.action}
          aria-label={label}
          disabled={pending}
          onFocus={seed}
          onPointerEnter={seed}
          onClick={() => { void fork(messageId).then((result) => {
            setWarning(result.ok ? null : result.error.code)
          }) }}
        >
          <IconBranchOutline16 />
        </button>
      </Tooltip>
      {records.map((record, index) => {
        const childLabel = `${t('marker')} · ${String(index + 1)}`
        return <button
          key={record.childSessionId}
          type="button"
          className={css.marker}
          aria-label={childLabel}
          onClick={() => { void openChild(record.childSessionId) }}
        >{childLabel}</button>
      })}
      {warning !== null && <span className={css.warning} role="status">
        {t(warning === 'child-created-provenance-failed' ? 'error.partial' : 'error.generic')}
      </span>}
    </span>
  )
}
