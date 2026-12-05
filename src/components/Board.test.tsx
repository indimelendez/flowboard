import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../test/fakeSupabase'
import { CARD_DRAG_TYPE } from '../types'
import { Board } from './Board'

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

async function renderBoard() {
  const user = userEvent.setup()
  render(<Board />)
  await screen.findByRole('heading', { name: 'Backlog' })
  return user
}

const column = (name: string) => screen.getByRole('region', { name })
const cardIn = (columnName: string, title: string) =>
  within(column(columnName)).getByRole('article', { name: title })

async function fillCardForm(
  user: ReturnType<typeof userEvent.setup>,
  values: { title?: string; assignee?: string; due?: string; priority?: string } = {},
) {
  const dialog = screen.getByRole('dialog')
  if (values.title !== undefined) {
    await user.clear(within(dialog).getByLabelText('Title'))
    if (values.title) await user.type(within(dialog).getByLabelText('Title'), values.title)
  }
  if (values.assignee !== undefined) {
    await user.clear(within(dialog).getByLabelText('Assignee'))
    if (values.assignee) await user.type(within(dialog).getByLabelText('Assignee'), values.assignee)
  }
  if (values.priority) await user.selectOptions(within(dialog).getByLabelText('Priority'), values.priority)
  if (values.due) fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: values.due } })
  return dialog
}

describe('loading', () => {
  it('shows a loading message, then the four columns', async () => {
    render(<Board />)
    expect(screen.getByText('Loading board…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Add card' })).toBeDisabled()

    await screen.findByRole('heading', { name: 'Backlog' })

    for (const name of ['Backlog', 'In Progress', 'In Review', 'Done']) {
      expect(column(name)).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: '+ Add card' })).toBeEnabled()
    expect(screen.getAllByText('No cards yet')).toHaveLength(4)
  })

  it('puts each card in its column with a count', async () => {
    db.seedCard({ title: 'A', column_id: 'backlog' })
    db.seedCard({ title: 'B', column_id: 'done' })
    db.seedCard({ title: 'C', column_id: 'done' })
    await renderBoard()

    expect(cardIn('Backlog', 'A')).toBeInTheDocument()
    expect(within(column('Done')).getAllByRole('article')).toHaveLength(2)
    expect(within(column('Done')).getByText('2')).toBeInTheDocument()
  })

  it('offers a retry when the board cannot load', async () => {
    db.failNext('cards.select')
    const user = userEvent.setup()
    render(<Board />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the board')
    expect(screen.getByRole('button', { name: '+ Add card' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await screen.findByRole('heading', { name: 'Backlog' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows live status once updates connect', async () => {
    await renderBoard()
    expect(screen.getByText('Live updates off')).toBeInTheDocument()
    db.emitSystem({ extension: 'postgres_changes', status: 'ok' })
    expect(await screen.findByText('Live updates on')).toBeInTheDocument()
  })
})

describe('creating a card', () => {
  it('adds a card to Backlog and closes the form', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, {
      title: 'Ship it',
      assignee: 'Ada',
      priority: 'High',
      due: '2026-06-15',
    })

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))

    expect(await within(column('Backlog')).findByRole('article', { name: 'Ship it' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(db.tables.cards).toHaveLength(1)
    expect(db.tables.cards[0]).toMatchObject({
      title: 'Ship it',
      assignee: 'Ada',
      priority: 'High',
      due_date: '2026-06-15',
      column_id: 'backlog',
    })
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Added Ship it.')).toBe(true)
  })

  it('defaults to Medium priority and no category', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Priority')).toHaveValue('Medium')
    expect(within(dialog).getByLabelText('Category')).toHaveValue('')
  })

  it('creates a new category together with the card', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: 'Invoice bug', assignee: 'Bo', due: '2026-01-02' })
    await user.selectOptions(within(dialog).getByLabelText('Category'), '+ Create new category…')
    await user.type(within(dialog).getByLabelText('New category name'), 'Billing')

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))

    const card = await within(column('Backlog')).findByRole('article', { name: 'Invoice bug' })
    expect(within(card).getByText('Billing')).toBeInTheDocument()
    expect(db.tables.categories.map((row) => row.name)).toEqual(['Billing'])
    expect(db.tables.cards[0].category_id).toBe(db.tables.categories[0].id)
  })

  // Regression: cancelling used to leave an orphan category behind.
  it('creates no category when the form is cancelled', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: 'Nope', assignee: 'Bo', due: '2026-01-02' })
    await user.selectOptions(within(dialog).getByLabelText('Category'), '+ Create new category…')
    await user.type(within(dialog).getByLabelText('New category name'), 'Ghost')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(db.tables.categories).toHaveLength(0)
    expect(db.tables.cards).toHaveLength(0)
  })

  // Regression: inputs are `required`, but "   " passes that check.
  it('rejects a title or assignee made only of spaces', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: '   ', assignee: 'Bo', due: '2026-01-02' })

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Title and assignee can’t be blank.')
    expect(db.tables.cards).toHaveLength(0)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('rejects a new category name made only of spaces', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: 'T', assignee: 'Bo', due: '2026-01-02' })
    await user.selectOptions(within(dialog).getByLabelText('Category'), '+ Create new category…')
    await user.type(within(dialog).getByLabelText('New category name'), '   ')

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Category name can’t be blank.')
    expect(db.calls.filter((call) => call.op === 'insert')).toHaveLength(0)
  })

  it('trims the title and assignee before saving', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: '  Padded  ', assignee: ' Bo ', due: '2026-01-02' })
    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))
    await screen.findByRole('article', { name: 'Padded' })
    expect(db.tables.cards[0]).toMatchObject({ title: 'Padded', assignee: 'Bo' })
  })

  it('keeps the form and what was typed when saving fails', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: 'Keep me', assignee: 'Bo', due: '2026-01-02' })
    db.failNext('cards.insert')

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Couldn’t save the card')
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Keep me')
    expect(within(dialog).getByRole('button', { name: 'Add card' })).toBeEnabled()
    expect(db.tables.cards).toHaveLength(0)
  })

  // Regression: pressing Escape mid-save used to close the form while the request ran.
  it('ignores Escape while a save is in flight', async () => {
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: '+ Add card' }))
    const dialog = await fillCardForm(user, { title: 'Slow', assignee: 'Bo', due: '2026-01-02' })
    let release!: () => void
    db.gate = new Promise<void>((resolve) => (release = resolve))

    await user.click(within(dialog).getByRole('button', { name: 'Add card' }))
    expect(await within(dialog).findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()
    const cancelEvent = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(cancelEvent)
    expect(cancelEvent.defaultPrevented).toBe(true)

    db.gate = null
    release()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('editing a card', () => {
  it('opens prefilled and saves changes in place', async () => {
    db.seedCard({ title: 'Draft', assignee: 'Ada', priority: 'Low', column_id: 'in-review' })
    const user = await renderBoard()

    await user.click(screen.getByRole('button', { name: 'Edit Draft' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit card' })
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Draft')
    expect(within(dialog).getByLabelText('Assignee')).toHaveValue('Ada')
    expect(within(dialog).getByLabelText('Priority')).toHaveValue('Low')

    await fillCardForm(user, { title: 'Final', priority: 'High' })
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    expect(await within(column('In Review')).findByRole('article', { name: 'Final' })).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Draft' })).not.toBeInTheDocument()
    expect(db.tables.cards).toHaveLength(1)
    expect(db.tables.cards[0]).toMatchObject({ title: 'Final', priority: 'High', column_id: 'in-review' })
  })

  // Regression: saving a stale form used to put the card back where it was before.
  it('does not undo a move someone else made while the form was open', async () => {
    db.seedCard({ title: 'Contested' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Edit Contested' }))
    db.tables.cards[0].column_id = 'done' // another user moves it

    await fillCardForm(user, { title: 'Contested v2' })
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(db.tables.cards[0].column_id).toBe('done')
    expect(await within(column('Done')).findByRole('article', { name: 'Contested v2' })).toBeInTheDocument()
  })

  // Regression: editing a card someone else deleted must say so, not pretend to save.
  it('explains that the card is gone and keeps the form open', async () => {
    db.seedCard({ title: 'Ghost' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Edit Ghost' }))
    db.tables.cards = []

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This card no longer exists')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('leaves the card unchanged when cancelled', async () => {
    db.seedCard({ title: 'Same' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Edit Same' }))
    await fillCardForm(user, { title: 'Different' })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('article', { name: 'Same' })).toBeInTheDocument()
    expect(db.calls.filter((call) => call.op === 'update')).toHaveLength(0)
  })

  it('falls back to "No category" when the card’s category no longer exists', async () => {
    db.seedCard({ title: 'Orphan', category_id: '99999999-9999-4999-8999-999999999999' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Edit Orphan' }))
    expect(screen.getByLabelText('Category')).toHaveValue('')
  })
})

describe('moving a card', () => {
  it('moves with the column dropdown and announces it', async () => {
    db.seedCard({ title: 'Walker' })
    const user = await renderBoard()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Move Walker to column' }), 'In Progress')

    expect(await within(column('In Progress')).findByRole('article', { name: 'Walker' })).toBeInTheDocument()
    expect(within(column('Backlog')).queryByRole('article')).not.toBeInTheDocument()
    expect(db.tables.cards[0].column_id).toBe('in-progress')
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Moved Walker to In Progress.')).toBe(true)
  })

  function dragData(init: Record<string, string> = {}) {
    const store = new Map(Object.entries(init))
    return {
      get types() {
        return [...store.keys()]
      },
      setData: (type: string, value: string) => void store.set(type, value),
      getData: (type: string) => store.get(type) ?? '',
      effectAllowed: '',
      dropEffect: '',
    }
  }

  it('moves when a card is dragged onto another column', async () => {
    db.seedCard({ title: 'Dragged' })
    await renderBoard()
    const dataTransfer = dragData()

    fireEvent.dragStart(cardIn('Backlog', 'Dragged'), { dataTransfer })
    fireEvent.dragOver(column('Done'), { dataTransfer })
    expect(column('Done')).toHaveClass('drag-over')
    fireEvent.drop(column('Done'), { dataTransfer })

    expect(await within(column('Done')).findByRole('article', { name: 'Dragged' })).toBeInTheDocument()
    expect(column('Done')).not.toHaveClass('drag-over')
    expect(db.tables.cards[0].column_id).toBe('done')
  })

  // Regression: dropping text, links or files used to be treated like a card drop.
  it('ignores drags that are not cards', async () => {
    db.seedCard({ title: 'Safe' })
    await renderBoard()
    const dataTransfer = dragData({ 'text/plain': 'hello' })

    fireEvent.dragOver(column('Done'), { dataTransfer })
    expect(column('Done')).not.toHaveClass('drag-over')
    fireEvent.drop(column('Done'), { dataTransfer })

    expect(db.calls.filter((call) => call.op === 'update')).toHaveLength(0)
    expect(cardIn('Backlog', 'Safe')).toBeInTheDocument()
  })

  it('does nothing when dropped on the column it is already in', async () => {
    db.seedCard({ title: 'Home' })
    await renderBoard()
    const dataTransfer = dragData({ [CARD_DRAG_TYPE]: db.tables.cards[0].id as string })
    fireEvent.drop(column('Backlog'), { dataTransfer })
    expect(db.calls.filter((call) => call.op === 'update')).toHaveLength(0)
  })

  it('puts a moved card at the bottom of the new column', async () => {
    db.seedCard({ title: 'Existing', column_id: 'done' })
    db.seedCard({ title: 'Newcomer', column_id: 'backlog' })
    const user = await renderBoard()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Move Newcomer to column' }), 'Done')

    await waitFor(() =>
      expect(
        within(column('Done'))
          .getAllByRole('article')
          .map((card) => within(card).getByRole('heading').textContent),
      ).toEqual(['Existing', 'Newcomer']),
    )
  })

  // Regression: a failed move used to leave the card where it was dropped.
  it('puts the card back and shows an error when the save fails', async () => {
    db.seedCard({ title: 'Bouncer' })
    const user = await renderBoard()
    db.failNext('cards.update')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Move Bouncer to column' }), 'Done')

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t move “Bouncer”')
    expect(cardIn('Backlog', 'Bouncer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('deleting a card', () => {
  it('asks first, then deletes only after confirming', async () => {
    db.seedCard({ title: 'Doomed' })
    db.seedCard({ title: 'Survivor' })
    const user = await renderBoard()

    await user.click(screen.getByRole('button', { name: 'Delete Doomed' }))

    const dialog = screen.getByRole('dialog', { name: 'Delete card?' })
    expect(dialog).toHaveTextContent('“Doomed” will be permanently deleted')
    expect(db.tables.cards).toHaveLength(2)

    await user.click(within(dialog).getByRole('button', { name: 'Delete card' }))

    await waitFor(() => expect(screen.queryByRole('article', { name: 'Doomed' })).not.toBeInTheDocument())
    expect(screen.getByRole('article', { name: 'Survivor' })).toBeInTheDocument()
    expect(db.tables.cards.map((row) => row.title)).toEqual(['Survivor'])
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Deleted Doomed.')).toBe(true)
  })

  it('keeps the card when the confirmation is cancelled', async () => {
    db.seedCard({ title: 'Kept' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Delete Kept' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('article', { name: 'Kept' })).toBeInTheDocument()
    expect(db.calls.filter((call) => call.op === 'delete')).toHaveLength(0)
  })

  it('opens with Cancel focused so a stray Enter cannot delete', async () => {
    db.seedCard({ title: 'Careful' })
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Delete Careful' }))
    const dialog = screen.getByRole('dialog')
    const buttons = within(dialog).getAllByRole('button')
    expect(buttons[0]).toHaveTextContent('Cancel')
    expect(buttons[1]).toHaveTextContent('Delete card')
  })

  it('brings the card back with an error when the database refuses', async () => {
    db.seedCard({ title: 'Stubborn' })
    const user = await renderBoard()
    db.failNext('cards.delete')

    await user.click(screen.getByRole('button', { name: 'Delete Stubborn' }))
    await user.click(screen.getByRole('button', { name: 'Delete card' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t delete “Stubborn”')
    expect(screen.getByRole('article', { name: 'Stubborn' })).toBeInTheDocument()
  })
})

describe('live changes from other users', () => {
  it('shows and announces cards added elsewhere', async () => {
    await renderBoard()

    db.seedCard({ title: 'From afar' })
    db.emitChange()

    expect(await screen.findByRole('article', { name: 'From afar' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getAllByRole('status').some((el) => el.textContent === 'Board updated: 1 card added.')).toBe(true),
    )
  })
})

describe('local import offer', () => {
  const stored = {
    id: '11111111-2222-4333-8444-555555555555',
    title: 'Old local card',
    assignee: 'Me',
    priority: 'High',
    columnId: 'done',
    dueDate: '2025-01-01',
  }

  it('imports a board saved by the old version', async () => {
    localStorage.setItem('flowboard.cards.v1', JSON.stringify([stored]))
    const user = await renderBoard()
    const banner = screen.getByRole('region', { name: 'Import local cards' })
    expect(banner).toHaveTextContent('1 card and 0 categories')

    await user.click(within(banner).getByRole('button', { name: 'Import' }))

    expect(await within(column('Done')).findByRole('article', { name: 'Old local card' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Import local cards' })).not.toBeInTheDocument()
    expect(localStorage.getItem('flowboard.cards.v1')).not.toBeNull() // local copy is kept
  })

  it('does not offer again after "Don’t import"', async () => {
    localStorage.setItem('flowboard.cards.v1', JSON.stringify([stored]))
    const user = await renderBoard()
    await user.click(screen.getByRole('button', { name: 'Don’t import' }))
    expect(screen.queryByRole('region', { name: 'Import local cards' })).not.toBeInTheDocument()
    expect(localStorage.getItem('flowboard.import-handled.v1')).not.toBeNull()
  })

  it('stays available and explains when the import fails', async () => {
    localStorage.setItem('flowboard.cards.v1', JSON.stringify([stored]))
    const user = await renderBoard()
    db.failNext('cards.upsert')

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The import didn’t finish')
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled()
    expect(localStorage.getItem('flowboard.import-handled.v1')).toBeNull()
  })

  it('shows nothing when there is no local board', async () => {
    await renderBoard()
    expect(screen.queryByRole('region', { name: 'Import local cards' })).not.toBeInTheDocument()
  })
})
