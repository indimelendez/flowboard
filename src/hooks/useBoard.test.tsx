import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { db } from '../test/fakeSupabase'
import type { CardFields } from '../types'
import { useBoard } from './useBoard'

const fields: CardFields = {
  title: 'New card',
  assignee: 'Ada',
  priority: 'Low',
  dueDate: '2026-05-05',
  categoryId: null,
}

async function loadedBoard() {
  const hook = renderHook(() => useBoard())
  await waitFor(() => expect(hook.result.current.hasLoaded).toBe(true))
  return hook
}

describe('loading', () => {
  it('loads cards and categories from the database', async () => {
    db.seedCategory('Ops')
    db.seedCard({ title: 'One' })
    const { result } = await loadedBoard()
    expect(result.current.cards.map((card) => card.title)).toEqual(['One'])
    expect(result.current.categories.map((category) => category.name)).toEqual(['Ops'])
    expect(result.current.loadFailed).toBe(false)
  })

  it('flags a failed load and recovers on refresh', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    db.failNext('cards.select')
    const { result } = renderHook(() => useBoard())
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
    expect(result.current.hasLoaded).toBe(false)

    await act(() => result.current.refresh())

    expect(result.current.loadFailed).toBe(false)
    expect(result.current.hasLoaded).toBe(true)
  })

  it('reloads when another user changes the board', async () => {
    const { result } = await loadedBoard()
    db.seedCard({ title: 'From someone else' })

    act(() => db.emitChange())

    await waitFor(() => expect(result.current.cards).toHaveLength(1))
  })

  it('reports live status from the subscription', async () => {
    const { result } = await loadedBoard()
    act(() => db.emitSystem({ extension: 'postgres_changes', status: 'ok' }))
    expect(result.current.isLive).toBe(true)
    act(() => db.emitSystem({ extension: 'postgres_changes', status: 'error' }))
    expect(result.current.isLive).toBe(false)
  })

  it('unsubscribes when unmounted', async () => {
    const { unmount } = await loadedBoard()
    unmount()
    expect(db.removedChannels).toBe(1)
  })

  // Regression: an older, slower response must not overwrite newer data.
  it('ignores a load that finished after a newer one started', async () => {
    const { result } = await loadedBoard()
    let release!: () => void
    db.gate = new Promise<void>((resolve) => (release = resolve))
    const slow = result.current.refresh() // sees zero cards, resolves last
    db.gate = null
    db.seedCard({ title: 'Fresh' })
    await act(() => result.current.refresh()) // newer request resolves first
    expect(result.current.cards.map((card) => card.title)).toEqual(['Fresh'])

    db.tables.cards = [] // data the stale request would have returned
    await act(async () => {
      release()
      await slow
    })

    expect(result.current.cards.map((card) => card.title)).toEqual(['Fresh'])
  })
})

describe('creating', () => {
  it('adds the card to Backlog', async () => {
    const { result } = await loadedBoard()
    await act(() => result.current.addCard(fields))
    expect(result.current.cards).toHaveLength(1)
    expect(result.current.cards[0]).toMatchObject({ title: 'New card', columnId: 'backlog' })
    expect(db.tables.cards).toHaveLength(1)
  })

  it('throws on failure so the form can stay open, and adds nothing', async () => {
    const { result } = await loadedBoard()
    db.failNext('cards.insert')
    await expect(act(() => result.current.addCard(fields))).rejects.toThrow('network down')
    expect(result.current.cards).toHaveLength(0)
  })

  it('reuses a known category without a request, ignoring case', async () => {
    const category = db.seedCategory('Billing')
    const { result } = await loadedBoard()
    db.calls = []

    let id = ''
    await act(async () => {
      id = await result.current.addCategory('BILLING')
    })

    expect(id).toBe(category.id)
    expect(db.calls).toHaveLength(0)
  })

  it('creates a new category and returns its id', async () => {
    const { result } = await loadedBoard()
    let id = ''
    await act(async () => {
      id = await result.current.addCategory('Support')
    })
    expect(result.current.categories).toEqual([{ id, name: 'Support' }])
  })
})

describe('editing', () => {
  it('replaces the card in place', async () => {
    const row = db.seedCard({ title: 'Before' })
    const { result } = await loadedBoard()

    await act(() => result.current.updateCard(row.id as string, { ...fields, title: 'After' }))

    expect(result.current.cards.map((card) => card.title)).toEqual(['After'])
  })

  it('keeps the card in its column when someone else moved it', async () => {
    const row = db.seedCard()
    const { result } = await loadedBoard()
    db.tables.cards[0].column_id = 'done'

    await act(() => result.current.updateCard(row.id as string, fields))

    expect(result.current.cards[0].columnId).toBe('done')
  })

  it('throws when the card was deleted meanwhile', async () => {
    const row = db.seedCard()
    const { result } = await loadedBoard()
    db.tables.cards = []
    await expect(act(() => result.current.updateCard(row.id as string, fields))).rejects.toThrow(
      /no longer exists/,
    )
  })
})

describe('moving', () => {
  it('moves the card right away and saves it', async () => {
    const row = db.seedCard({ title: 'Mover' })
    db.seedCard({ title: 'Stays' })
    const { result } = await loadedBoard()

    await act(() => result.current.moveCard(row.id as string, 'in-progress'))

    const moved = result.current.cards.find((card) => card.id === row.id)
    expect(moved?.columnId).toBe('in-progress')
    expect(db.tables.cards.find((r) => r.id === row.id)?.column_id).toBe('in-progress')
    expect(result.current.actionError).toBe('')
  })

  it('shows the move before the save finishes', async () => {
    const row = db.seedCard()
    const { result } = await loadedBoard()
    let release!: () => void
    db.gate = new Promise<void>((resolve) => (release = resolve))

    let pending!: Promise<void>
    act(() => {
      pending = result.current.moveCard(row.id as string, 'done')
    })

    expect(result.current.cards[0].columnId).toBe('done')
    await act(async () => {
      db.gate = null
      release()
      await pending
    })
  })

  it('does nothing when dropped on its own column', async () => {
    const row = db.seedCard()
    const { result } = await loadedBoard()
    db.calls = []
    await act(() => result.current.moveCard(row.id as string, 'backlog'))
    expect(db.calls).toHaveLength(0)
  })

  it('puts the moved card at the end of the list', async () => {
    const first = db.seedCard({ title: 'first' })
    db.seedCard({ title: 'second' })
    const { result } = await loadedBoard()
    await act(() => result.current.moveCard(first.id as string, 'done'))
    expect(result.current.cards.map((card) => card.title)).toEqual(['second', 'first'])
  })

  // Regression: a failed save used to leave the card in the wrong column with no message.
  it('moves the card back and explains when saving fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const row = db.seedCard({ title: 'Stuck' })
    const { result } = await loadedBoard()
    db.failNext('cards.update')

    await act(() => result.current.moveCard(row.id as string, 'done'))

    expect(result.current.cards[0].columnId).toBe('backlog')
    expect(result.current.actionError).toMatch(/Couldn’t move “Stuck”/)
  })

  it('explains when the card was deleted by someone else', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const row = db.seedCard()
    const { result } = await loadedBoard()
    db.tables.cards = []

    await act(() => result.current.moveCard(row.id as string, 'done'))

    expect(result.current.actionError).toMatch(/no longer exists/)
  })

  it('clears the error when dismissed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const row = db.seedCard()
    const { result } = await loadedBoard()
    db.failNext('cards.update')
    await act(() => result.current.moveCard(row.id as string, 'done'))
    act(() => result.current.dismissActionError())
    expect(result.current.actionError).toBe('')
  })
})

describe('deleting', () => {
  it('removes the card from the board and the database', async () => {
    const row = db.seedCard({ title: 'Bye' })
    db.seedCard({ title: 'Stay' })
    const { result } = await loadedBoard()

    await act(() => result.current.deleteCard(result.current.cards.find((c) => c.id === row.id)!))

    expect(result.current.cards.map((card) => card.title)).toEqual(['Stay'])
    expect(db.tables.cards.map((r) => r.title)).toEqual(['Stay'])
  })

  // Regression: a refused delete must put the card back and tell the user.
  it('restores the card and explains when the delete fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    db.seedCard({ title: 'Survivor' })
    const { result } = await loadedBoard()
    db.failNext('cards.delete')

    await act(() => result.current.deleteCard(result.current.cards[0]))

    expect(result.current.cards.map((card) => card.title)).toEqual(['Survivor'])
    expect(result.current.actionError).toMatch(/Couldn’t delete “Survivor”/)
  })

  it('hides the card immediately, before the database answers', async () => {
    db.seedCard()
    const { result } = await loadedBoard()
    let release!: () => void
    db.gate = new Promise<void>((resolve) => (release = resolve))

    let pending!: Promise<void>
    act(() => {
      pending = result.current.deleteCard(result.current.cards[0])
    })
    expect(result.current.cards).toHaveLength(0)

    await act(async () => {
      db.gate = null
      release()
      await pending
    })
  })
})

describe('importing', () => {
  it('uploads local cards and shows them', async () => {
    const { result } = await loadedBoard()
    await act(() =>
      result.current.importLocalBoard(
        [{ ...fields, id: '11111111-2222-4333-8444-555555555555', columnId: 'done' }],
        [],
      ),
    )
    await waitFor(() => expect(result.current.cards).toHaveLength(1))
    expect(result.current.cards[0].columnId).toBe('done')
  })
})
