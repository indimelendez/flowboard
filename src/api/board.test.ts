import { describe, expect, it } from 'vitest'
import { db } from '../test/fakeSupabase'
import {
  CardGoneError,
  fetchBoard,
  findOrCreateCategory,
  importBoard,
  insertCard,
  removeCard,
  saveCardColumn,
  saveCardFields,
  subscribeToBoard,
} from './board'
import type { CardFields } from '../types'

const fields: CardFields = {
  title: 'Write docs',
  assignee: 'Ada',
  priority: 'High',
  dueDate: '2026-04-02',
  categoryId: null,
}

describe('creating cards', () => {
  it('inserts a card into Backlog and returns it in app shape', async () => {
    const card = await insertCard(fields)

    expect(card).toMatchObject({ ...fields, columnId: 'backlog' })
    expect(card.id).toBeTruthy()
    expect(db.tables.cards).toHaveLength(1)
    expect(db.tables.cards[0]).toMatchObject({
      title: 'Write docs',
      due_date: '2026-04-02',
      column_id: 'backlog',
    })
  })

  it('throws when the database refuses', async () => {
    db.failNext('cards.insert', { message: 'boom' })
    await expect(insertCard(fields)).rejects.toMatchObject({ message: 'boom' })
    expect(db.tables.cards).toHaveLength(0)
  })
})

describe('editing cards', () => {
  it('updates the fields of the matching card only', async () => {
    const target = db.seedCard({ title: 'Old' })
    const other = db.seedCard({ title: 'Untouched' })

    const saved = await saveCardFields(target.id as string, { ...fields, title: 'New' })

    expect(saved.title).toBe('New')
    expect(db.tables.cards.find((row) => row.id === other.id)?.title).toBe('Untouched')
  })

  // Regression: an edit used to send the whole card, which could undo someone else's move.
  it('never sends column_id, so an edit cannot undo a move made elsewhere', async () => {
    const row = db.seedCard({ column_id: 'backlog' })
    // Someone else moves the card after this user opened the edit form.
    db.tables.cards[0].column_id = 'done'

    const saved = await saveCardFields(row.id as string, { ...fields, title: 'Edited' })

    const update = db.calls.find((call) => call.op === 'update')
    expect(update?.payload).not.toHaveProperty('column_id')
    expect(saved.columnId).toBe('done')
    expect(db.tables.cards[0].column_id).toBe('done')
  })

  // Regression: updating a deleted row used to look like a success.
  it('throws CardGoneError when the card was deleted by someone else', async () => {
    await expect(saveCardFields('missing-id', fields)).rejects.toBeInstanceOf(CardGoneError)
    await expect(saveCardColumn('missing-id', 'done')).rejects.toBeInstanceOf(CardGoneError)
  })

  it('surfaces database errors', async () => {
    const row = db.seedCard()
    db.failNext('cards.update', { message: 'offline' })
    await expect(saveCardFields(row.id as string, fields)).rejects.toMatchObject({ message: 'offline' })
  })
})

describe('moving cards', () => {
  it('changes only the column', async () => {
    const row = db.seedCard({ title: 'Keep me' })

    const moved = await saveCardColumn(row.id as string, 'in-review')

    expect(moved.columnId).toBe('in-review')
    expect(moved.title).toBe('Keep me')
    expect(db.calls.find((call) => call.op === 'update')?.payload).toEqual({ column_id: 'in-review' })
  })

  it('puts a moved card at the bottom of the board order', async () => {
    const first = db.seedCard({ title: 'first' })
    db.seedCard({ title: 'second' })

    await saveCardColumn(first.id as string, 'done')
    const { cards } = await fetchBoard()

    expect(cards.map((card) => card.title)).toEqual(['second', 'first'])
  })
})

describe('deleting cards', () => {
  it('removes only the chosen card', async () => {
    const doomed = db.seedCard({ title: 'Doomed' })
    db.seedCard({ title: 'Survivor' })

    await removeCard(doomed.id as string)

    expect(db.tables.cards.map((row) => row.title)).toEqual(['Survivor'])
  })

  it('throws when the database refuses', async () => {
    const row = db.seedCard()
    db.failNext('cards.delete')
    await expect(removeCard(row.id as string)).rejects.toThrow('network down')
    expect(db.tables.cards).toHaveLength(1)
  })
})

describe('loading the board', () => {
  it('returns cards in order with their categories', async () => {
    const category = db.seedCategory('Billing')
    db.seedCard({ title: 'A', category_id: category.id })
    db.seedCard({ title: 'B' })

    const board = await fetchBoard()

    expect(board.cards.map((card) => card.title)).toEqual(['A', 'B'])
    expect(board.cards[0].categoryId).toBe(category.id)
    expect(board.categories).toEqual([{ id: category.id, name: 'Billing' }])
  })

  // Regression: the API returns at most 1,000 rows per request, which silently hid cards.
  it('loads every page when there are more than 1,000 cards', async () => {
    for (let i = 0; i < 2300; i += 1) db.seedCard({ title: `Card ${i}` })

    const { cards } = await fetchBoard()

    expect(cards).toHaveLength(2300)
    expect(new Set(cards.map((card) => card.id)).size).toBe(2300)
    expect(cards[0].title).toBe('Card 0')
    expect(cards[2299].title).toBe('Card 2299')
  })

  it('fails the whole load if either request fails', async () => {
    db.failNext('categories.select')
    await expect(fetchBoard()).rejects.toThrow('network down')
  })
})

describe('categories', () => {
  it('creates a new category', async () => {
    const category = await findOrCreateCategory('Billing')
    expect(category.name).toBe('Billing')
    expect(db.tables.categories).toHaveLength(1)
  })

  // Regression: two people adding "Billing" and "billing" must end up with one category.
  it('reuses an existing category regardless of letter case', async () => {
    const existing = db.seedCategory('Billing')

    const result = await findOrCreateCategory('bILLING')

    expect(result).toEqual({ id: existing.id, name: 'Billing' })
    expect(db.tables.categories).toHaveLength(1)
  })

  it('rethrows other database errors', async () => {
    db.failNext('categories.insert', { code: '42501', message: 'permission denied' })
    await expect(findOrCreateCategory('Nope')).rejects.toMatchObject({ code: '42501' })
  })
})

describe('importing a local board', () => {
  const uuid = '11111111-2222-4333-8444-555555555555'

  it('keeps valid UUIDs, replaces other IDs, and maps categories', async () => {
    await importBoard(
      [
        { ...fields, id: uuid, columnId: 'done', categoryId: 'local-cat' },
        { ...fields, id: 'old-local-id', columnId: 'in-progress', categoryId: 'missing-cat' },
      ],
      [{ id: 'local-cat', name: ' Billing ' }],
    )

    const [kept, replaced] = db.tables.cards
    const category = db.tables.categories[0]
    expect(category.name).toBe('Billing')
    expect(kept).toMatchObject({ id: uuid, column_id: 'done', category_id: category.id })
    expect(replaced.id).not.toBe('old-local-id')
    expect(replaced).toMatchObject({ column_id: 'in-progress', category_id: null })
  })

  it('is safe to retry: cards already uploaded are skipped', async () => {
    const card = { ...fields, id: uuid, columnId: 'backlog' as const, categoryId: null }
    await importBoard([card], [])
    db.tables.cards[0].title = 'Edited on the board since' // must not be overwritten by a retry
    await importBoard([card], [])
    expect(db.tables.cards).toHaveLength(1)
    expect(db.tables.cards[0].title).toBe('Edited on the board since')
  })

  it('skips blank category names and uploads categories even without cards', async () => {
    await importBoard([], [
      { id: 'a', name: '   ' },
      { id: 'b', name: 'Ops' },
    ])
    expect(db.tables.categories.map((row) => row.name)).toEqual(['Ops'])
    expect(db.calls.some((call) => call.table === 'cards')).toBe(false)
  })

  it('throws if the card upload fails so the caller can offer a retry', async () => {
    db.failNext('cards.upsert')
    await expect(
      importBoard([{ ...fields, id: uuid, columnId: 'backlog', categoryId: null }], []),
    ).rejects.toThrow('network down')
  })
})

describe('live updates', () => {
  it('reports changes and reloads when the stream connects', () => {
    let changes = 0
    const statuses: boolean[] = []
    subscribeToBoard(
      () => (changes += 1),
      (isLive) => statuses.push(isLive),
    )

    db.emitChange()
    db.emitSystem({ extension: 'postgres_changes', status: 'ok' })
    db.emitSystem({ extension: 'other', status: 'ok' })

    expect(changes).toBe(3) // two table listeners on the change, plus one catch-up reload
    expect(statuses).toEqual([true])
  })

  it('reports not-live when the stream drops or errors', () => {
    const statuses: boolean[] = []
    subscribeToBoard(() => {}, (isLive) => statuses.push(isLive))

    db.emitChannelStatus('SUBSCRIBED')
    db.emitChannelStatus('CHANNEL_ERROR')
    db.emitSystem({ extension: 'postgres_changes', status: 'error' })

    expect(statuses).toEqual([false, false])
  })

  it('stops reporting after unsubscribe and removes the channel', () => {
    const statuses: boolean[] = []
    const unsubscribe = subscribeToBoard(() => {}, (isLive) => statuses.push(isLive))

    unsubscribe()
    db.emitSystem({ extension: 'postgres_changes', status: 'ok' })
    db.emitChannelStatus('CLOSED')

    expect(statuses).toEqual([])
    expect(db.removedChannels).toBe(1)
  })
})
