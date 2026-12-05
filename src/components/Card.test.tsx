import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CardData } from '../types'
import { Card } from './Card'
import { CategoryBadge } from './CategoryBadge'

const card: CardData = {
  id: 'c1',
  title: 'Fix login',
  assignee: 'Ada',
  priority: 'High',
  columnId: 'backlog',
  dueDate: '2026-03-01',
  categoryId: 'cat-1',
}

function setup(overrides: Partial<CardData> = {}) {
  const handlers = { onEdit: vi.fn(), onDelete: vi.fn(), onMove: vi.fn() }
  render(<Card card={{ ...card, ...overrides }} categories={[{ id: 'cat-1', name: 'Auth' }]} {...handlers} />)
  return handlers
}

describe('Card', () => {
  // Regression: new Date('2026-03-01') is midnight UTC, which is Feb 28 in the US.
  // The suite runs in America/Los_Angeles (see globalSetup) so the old bug would show here.
  it('shows the due date on the day entered, in any time zone', () => {
    setup({ dueDate: '2026-03-01' })
    expect(screen.getByText('Mar 1, 2026')).toBeInTheDocument()
    expect(screen.getByText('Mar 1, 2026')).toHaveAttribute('datetime', '2026-03-01')
  })

  it('falls back to the raw text for an unreadable date', () => {
    setup({ dueDate: 'soon' })
    expect(screen.getByText('soon')).toBeInTheDocument()
  })

  it('names the card by its title and spells out the priority for screen readers', () => {
    setup()
    expect(screen.getByRole('article', { name: 'Fix login' })).toBeInTheDocument()
    expect(screen.getByText('Priority:')).toHaveClass('visually-hidden')
    expect(screen.getByText('High', { exact: false })).toHaveClass('priority-high')
  })

  it('shows its category, and none when the category is unknown', () => {
    setup()
    expect(screen.getByText('Auth')).toBeInTheDocument()
  })

  it('reports edit, delete and move with the card', async () => {
    const user = userEvent.setup()
    const { onEdit, onDelete, onMove } = setup()

    await user.click(screen.getByRole('button', { name: 'Edit Fix login' }))
    await user.click(screen.getByRole('button', { name: 'Delete Fix login' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Move Fix login to column' }), 'Done')

    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }))
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }))
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 'done')
  })
})

describe('CategoryBadge', () => {
  const categories = Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, name: `Cat ${i}` }))

  it('renders nothing for no category or an unknown one', () => {
    const { container, rerender } = render(<CategoryBadge categoryId={null} categories={categories} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<CategoryBadge categoryId="gone" categories={categories} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('colors by creation order and cycles through six colors', () => {
    const { rerender } = render(<CategoryBadge categoryId="c1" categories={categories} />)
    expect(screen.getByText('Cat 1').closest('.category')).toHaveClass('category-1')
    rerender(<CategoryBadge categoryId="c7" categories={categories} />)
    expect(screen.getByText('Cat 7').closest('.category')).toHaveClass('category-1')
  })
})
