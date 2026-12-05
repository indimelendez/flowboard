import { useState, type DragEvent } from 'react'
import { CARD_DRAG_TYPE, type CardData, type Category, type ColumnId } from '../types'
import { Card } from './Card'

interface ColumnProps {
  id: ColumnId
  label: string
  cards: CardData[]
  categories: Category[]
  onMoveCard: (cardId: string, columnId: ColumnId) => void
  onEditCard: (card: CardData) => void
  onDeleteCard: (card: CardData) => void
}

export function Column({
  id,
  label,
  cards,
  categories,
  onMoveCard,
  onEditCard,
  onDeleteCard,
}: ColumnProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const headingId = `column-${id}`

  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes(CARD_DRAG_TYPE)) return
    event.preventDefault() // Required to allow a drop.
    event.dataTransfer.dropEffect = 'move'
    setIsDragOver(true)
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    // dragleave also fires when moving between children; ignore those.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setIsDragOver(false)
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    const cardId = event.dataTransfer.getData(CARD_DRAG_TYPE)
    setIsDragOver(false)
    if (!cardId) return
    event.preventDefault()
    onMoveCard(cardId, id)
  }

  return (
    <section
      className={isDragOver ? 'column drag-over' : 'column'}
      aria-labelledby={headingId}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <header className="column-header">
        <h2 id={headingId}>{label}</h2>
        <span className="count">{cards.length}</span>
      </header>
      <div className="column-body">
        {cards.map((card) => (
          <Card
            key={card.id}
            card={card}
            categories={categories}
            onEdit={onEditCard}
            onDelete={onDeleteCard}
            onMove={(moved, columnId) => onMoveCard(moved.id, columnId)}
          />
        ))}
        {cards.length === 0 && <p className="empty">No cards yet</p>}
      </div>
    </section>
  )
}
