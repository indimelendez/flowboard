import { useState, type DragEvent } from 'react'
import { CARD_DRAG_TYPE, COLUMNS, type CardData, type Category, type ColumnId } from '../types'
import { CategoryBadge } from './CategoryBadge'

interface CardProps {
  card: CardData
  categories: Category[]
  onEdit: (card: CardData) => void
  onDelete: (card: CardData) => void
  onMove: (card: CardData, columnId: ColumnId) => void
}

/** Builds a local date; new Date('YYYY-MM-DD') would parse as UTC and can show the previous day. */
function formatDueDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function Card({ card, categories, onEdit, onDelete, onMove }: CardProps) {
  const [isDragging, setIsDragging] = useState(false)
  const titleId = `card-title-${card.id}`

  function handleDragStart(event: DragEvent<HTMLElement>) {
    event.dataTransfer.setData(CARD_DRAG_TYPE, card.id)
    event.dataTransfer.effectAllowed = 'move'
    setIsDragging(true)
  }

  return (
    <article
      className={isDragging ? 'card dragging' : 'card'}
      aria-labelledby={titleId}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={() => setIsDragging(false)}
    >
      <span className={`priority priority-${card.priority.toLowerCase()}`}>
        <span className="visually-hidden">Priority: </span>
        {card.priority}
      </span>
      <h3 id={titleId}>{card.title}</h3>
      <CategoryBadge categoryId={card.categoryId} categories={categories} />
      <dl>
        <div>
          <dt>Assignee</dt>
          <dd>{card.assignee}</dd>
        </div>
        <div>
          <dt>Due</dt>
          <dd>
            <time dateTime={card.dueDate}>{formatDueDate(card.dueDate)}</time>
          </dd>
        </div>
      </dl>
      <div className="card-actions">
        <label className="move-control">
          <span className="visually-hidden">Move {card.title} to</span>
          <select
            value={card.columnId}
            onChange={(event) => onMove(card, event.target.value as ColumnId)}
            aria-label={`Move ${card.title} to column`}
          >
            {COLUMNS.map((column) => (
              <option key={column.id} value={column.id}>
                {column.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="button" onClick={() => onEdit(card)} aria-label={`Edit ${card.title}`}>
          Edit
        </button>
        <button type="button" className="button danger" onClick={() => onDelete(card)} aria-label={`Delete ${card.title}`}>
          Delete
        </button>
      </div>
    </article>
  )
}
