// @vitest-environment jsdom
import { useSyncExternalStore } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MessageId } from '@deepseek-ai/dsh-client-connection/client'
import { ForkProvenanceAction } from '../src/client/ForkProvenanceAction.tsx'
import type { ForkProvenanceView } from '../src/client/controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)
const messageId = 'message-1' as MessageId

function mount(count = 0, pending = false) {
  const records = Array.from({ length: count }, (_, index) => ({ childSessionId: `child-${index}` }))
  const view = { status: 'ready', records: new Map([[messageId, records]]), pending: new Set(pending ? [messageId] : []), error: null } as unknown as ForkProvenanceView
  const useForkProvenance = (<T,>(select: (current: ForkProvenanceView) => T): T =>
    useSyncExternalStore(() => () => {}, () => select(view))) as never
  const ensure = vi.fn(async () => ({ ok: true as const }))
  const fork = vi.fn(async () => ({ ok: true as const }))
  const t = ((key: keyof typeof en) => en[key]) as never
  const props = { messageId, useForkProvenance, ensure, fork, t } as unknown as
    Parameters<typeof ForkProvenanceAction>[0]
  return { ...render(<ForkProvenanceAction {...props} />), ensure, fork }
}

describe('ForkProvenanceAction', () => {
  it('renders the tracked action and exact marker count', () => {
    const ui = mount(2)
    expect(ui.getByLabelText(en['action.fork'])).toBeTruthy()
    expect(ui.getByText('Forked here · 2')).toBeTruthy()
  })

  it('loads on interaction and forks the owning message', async () => {
    const ui = mount()
    const button = ui.getByLabelText(en['action.fork'])
    fireEvent.pointerEnter(button)
    fireEvent.click(button)
    expect(ui.ensure).toHaveBeenCalledOnce()
    await waitFor(() => { expect(ui.fork).toHaveBeenCalledWith(messageId) })
  })

  it('disables the action while that message is pending', () => {
    expect((mount(0, true).getByLabelText(en['action.pending']) as HTMLButtonElement).disabled).toBe(true)
  })
})
