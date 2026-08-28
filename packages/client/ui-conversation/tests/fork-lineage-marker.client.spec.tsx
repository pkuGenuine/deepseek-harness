// @vitest-environment jsdom
// ForkLineageMarker: the "forked here" link rendered on the exact parent
// message a child session branched from, and nowhere else. The last case
// drives it through TurnTailNodeView, which owns the anchor seq it receives.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type {
  AssistantBlock, ChatConversationViewNode, SessionId, SessionListState,
} from '@deepseek-ai/dsh-client-runtime/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { MessageId } from '@deepseek-ai/dsh-client-connection/client'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import type { ChatNodeViewProps } from '../src/client/contract/slots.ts'
import type { TurnTailChatData } from '../src/client/contract/chat-nodes.ts'
import { ForkLineageMarker } from '../src/client/chat/ForkLineageMarker.tsx'
import { TurnTailNodeView } from '../src/client/chat/TurnTailNodeView.tsx'
import { zh, en } from '../src/client/locales.ts'

afterEach(cleanup)

const PARENT = 's-parent' as SessionId
const CHILD_A = 's-child-a' as SessionId
const CHILD_B = 's-child-b' as SessionId

const t = makeTranslate(zh, commonZh) as ChatNodeViewProps['t']
const tEn = makeTranslate(en, commonEn) as ChatNodeViewProps['t']

interface Bench {
  readonly useSessions: ReturnType<typeof bindSnapshotSelector<SessionListState>>
  readonly setForkChildren: (entries: SessionListState['forkChildrenByParent']) => void
}

function bench(init?: Partial<SessionListState>): Bench {
  const store = createSnapshotStore<SessionListState>({
    ids: [PARENT],
    byId: {},
    current: PARENT,
    phase: 'ready',
    subagentsByParent: {},
    jobsBySession: {},
    currentAddress: undefined,
    forkChildrenByParent: {},
    ...init,
  })
  return {
    useSessions: bindSnapshotSelector(store),
    // SnapshotStore.set replaces the whole state, so merge before writing.
    setForkChildren: (entries) => { store.set({ ...store.getSnapshot(), forkChildrenByParent: entries }) },
  }
}

function markerAt(seq: number, b: Bench, openSession = vi.fn<(id: SessionId) => void>()) {
  return {
    openSession,
    ...render(
      <ForkLineageMarker seq={seq} useSessions={b.useSessions} openSession={openSession} t={t} />,
    ),
  }
}

describe('ForkLineageMarker', () => {
  it('renders one link per child cut at this message', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [
          { id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false },
          { id: CHILD_B, forkBoundarySeq: 5, updatedAt: 200, running: false },
        ],
      },
    })

    markerAt(5, b)

    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.getAllByText('在此分支')).toHaveLength(2)
  })

  it('renders nothing on a message no fork was cut at', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      },
    })

    const { container } = markerAt(4, b)

    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when no session is open', () => {
    const b = bench({ current: undefined })

    const { container } = markerAt(5, b)

    expect(container.innerHTML).toBe('')
  })

  it('renders nothing for a child with no recorded boundary', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, updatedAt: 100, running: false }],
      },
    })

    const { container } = markerAt(5, b)

    expect(container.innerHTML).toBe('')
  })

  it('ignores children of another session', () => {
    const b = bench({
      forkChildrenByParent: {
        ['s-other' as SessionId]: [
          { id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false },
        ],
      },
    })

    const { container } = markerAt(5, b)

    expect(container.innerHTML).toBe('')
  })

  it('opens the child session through ordinary navigation', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      },
    })
    const openSession = vi.fn<(id: SessionId) => void>()

    markerAt(5, b, openSession)
    fireEvent.click(screen.getByRole('button'))

    expect(openSession).toHaveBeenCalledWith(CHILD_A)
  })

  it('marks a running child and labels the action for assistive tech', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: true }],
      },
    })

    const { container } = markerAt(5, b)

    expect(screen.getByRole('button', { name: '打开分支会话' })).toBeDefined()
    expect(container.querySelector('[data-fork-lineage] [aria-hidden]')).not.toBeNull()
  })

  it('follows the seat locale', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      },
    })

    render(
      <ForkLineageMarker seq={5} useSessions={b.useSessions} openSession={() => {}} t={tEn} />,
    )

    expect(screen.getByText('Forked here')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Open forked conversation' })).toBeDefined()
  })

  it('re-renders when the indexed children change', () => {
    const b = bench()

    const { container } = markerAt(5, b)
    expect(container.innerHTML).toBe('')

    act(() => {
      b.setForkChildren({
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      })
    })

    expect(screen.getByText('在此分支')).toBeDefined()
  })
})

describe('TurnTailNodeView fork anchor', () => {
  /**
   * A realistic turn tail: `turn/end` sits after the closing assistant
   * message's last event, so the two seqs are NOT equal. A fork child records
   * the `turn/end` seq, and only that seq may anchor the marker.
   */
  function tailNode(seq: number, closingSeq: number): ChatConversationViewNode {
    const data: TurnTailChatData = {
      turn: 1,
      seq,
      time: 0,
      closing: {
        status: 'settled',
        turn: 1,
        step: 1,
        blocks: [{ kind: 'text', text: 'answer' }],
        time: 0,
        finalNode: {
          kind: 'assistant',
          seq: closingSeq,
          messageId: 'message-1' as MessageId,
          time: 0,
          turn: 1,
          step: 1,
          blocks: [{ kind: 'text', text: 'answer' }] as readonly AssistantBlock[],
        },
      },
      branchUnavailable: false,
    }
    return {
      key: 'turn-tail:1',
      kind: 'turn-tail',
      id: 'turn-tail:1',
      target: 'chat',
      anchorSeq: seq,
      location: { kind: 'turn', turn: { start: undefined, end: undefined } },
      visibility: 'visible',
      data,
    } as unknown as ChatConversationViewNode
  }

  function renderTail(node: ChatConversationViewNode, b: Bench, openSession = vi.fn<(id: SessionId) => void>()) {
    const snapshot = { chat: { locations: { getTurn: () => [node.key] } } }
    const props = {
      node,
      openFile: () => {},
      forkAt: () => {},
      openSession,
      t,
      useSession: ((select: (value: unknown) => unknown) => select(snapshot)) as ChatNodeViewProps<'turn-tail'>['useSession'],
      useSessions: b.useSessions,
      renderSlot: () => null,
      renderSlotChain: () => null,
    } as unknown as React.ComponentProps<typeof TurnTailNodeView>
    return { openSession, ...render(<TurnTailNodeView {...props} />) }
  }

  it('anchors the marker on the turn/end seq, not the closing message seq', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      },
    })

    // turn/end at seq 5; the closing assistant message ended at seq 3.
    renderTail(tailNode(5, 3), b)

    expect(screen.getByText('在此分支')).toBeDefined()
  })

  it('renders no marker when only the closing message seq matches the anchor', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 3, updatedAt: 100, running: false }],
      },
    })

    const { container } = renderTail(tailNode(5, 3), b)

    expect(container.querySelector('[data-fork-lineage]')).toBeNull()
  })

  it('opens the forked child from the turn tail', () => {
    const b = bench({
      forkChildrenByParent: {
        [PARENT]: [{ id: CHILD_A, forkBoundarySeq: 5, updatedAt: 100, running: false }],
      },
    })
    const openSession = vi.fn<(id: SessionId) => void>()

    renderTail(tailNode(5, 3), b, openSession)
    fireEvent.click(screen.getByRole('button', { name: '打开分支会话' }))

    expect(openSession).toHaveBeenCalledWith(CHILD_A)
  })
})
