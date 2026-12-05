import { useEffect, useRef, useState } from 'react'
import { useBoard } from '../hooks/useBoard'
import { COLUMNS, type CardData, type CardFields, type ColumnId } from '../types'
import { CardModal } from './CardModal'
import { Column } from './Column'
import { ConfirmDeleteModal } from './ConfirmDeleteModal'
import { ImportBanner } from './ImportBanner'

type ModalState = { mode: 'create' } | { mode: 'edit'; card: CardData } | null

export function Board() {
  const {
    cards,
    categories,
    hasLoaded,
    loadFailed,
    actionError,
    isLive,
    refresh,
    dismissActionError,
    addCategory,
    addCard,
    updateCard,
    deleteCard,
    moveCard,
    importLocalBoard,
  } = useBoard()
  const [modal, setModal] = useState<ModalState>(null)
  const [cardToDelete, setCardToDelete] = useState<CardData | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const lastLocalAction = useRef(0)
  const previousCards = useRef<CardData[] | null>(null)

  // Announce changes made elsewhere (realtime). Local actions announce themselves.
  useEffect(() => {
    const before = previousCards.current
    previousCards.current = cards
    if (!before || !hasLoaded || Date.now() - lastLocalAction.current < 3000) return
    const beforeById = new Map(before.map((card) => [card.id, card]))
    const added = cards.filter((card) => !beforeById.has(card.id)).length
    const removed = before.filter((card) => !cards.some((card2) => card2.id === card.id)).length
    const moved = cards.filter((card) => {
      const old = beforeById.get(card.id)
      return old && old.columnId !== card.columnId
    }).length
    const parts = [
      added && `${added} card${added > 1 ? 's' : ''} added`,
      removed && `${removed} card${removed > 1 ? 's' : ''} removed`,
      moved && `${moved} card${moved > 1 ? 's' : ''} moved`,
    ].filter(Boolean)
    if (parts.length) announce(`Board updated: ${parts.join(', ')}.`, false)
  }, [cards, hasLoaded])

  /** Re-announce identical messages by toggling a trailing space. */
  function announce(message: string, local = true) {
    if (local) lastLocalAction.current = Date.now()
    setAnnouncement((previous) => (previous === message ? `${message}\u00a0` : message))
  }

  function handleMoveCard(cardId: string, columnId: ColumnId) {
    const card = cards.find((item) => item.id === cardId)
    if (!card || card.columnId === columnId) return
    const label = COLUMNS.find((column) => column.id === columnId)?.label ?? columnId
    void moveCard(cardId, columnId)
    announce(`Moved ${card.title} to ${label}.`)
  }

  /** Throws if saving fails, so the form stays open with what the user typed. */
  async function handleSave(values: CardFields, newCategoryName: string | null) {
    const openModal = modal
    // A new category is only created once its card is saved, so Cancel leaves nothing behind.
    const fields = newCategoryName
      ? { ...values, categoryId: await addCategory(newCategoryName) }
      : values
    if (openModal?.mode === 'edit') await updateCard(openModal.card.id, fields)
    else await addCard(fields)
    announce(openModal?.mode === 'edit' ? `Updated ${values.title}.` : `Added ${values.title}.`)
    setModal((current) => (current === openModal ? null : current))
  }

  function handleConfirmDelete() {
    if (cardToDelete) {
      void deleteCard(cardToDelete)
      announce(`Deleted ${cardToDelete.title}.`)
    }
    setCardToDelete(null)
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to board
      </a>
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <header className="app-header">
        <h1>FlowBoard</h1>
        <div className="header-actions">
          <span className={hasLoaded && isLive ? 'live-status is-live' : 'live-status'} role="status">
            {hasLoaded ? (isLive ? 'Live updates on' : 'Live updates off') : ''}
          </span>
          <button
            type="button"
            className="button primary"
            onClick={() => setModal({ mode: 'create' })}
            disabled={!hasLoaded}
          >
            + Add card
          </button>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
      {loadFailed && (
        <div className="banner warning" role="alert">
          <p>
            {hasLoaded
              ? 'Couldn’t refresh the board. What you see may be out of date.'
              : 'Couldn’t load the board. Check your connection.'}
          </p>
          <button type="button" className="button" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className="banner warning" role="alert">
          <p>{actionError}</p>
          <button type="button" className="button" onClick={dismissActionError}>
            Dismiss
          </button>
        </div>
      )}

      {hasLoaded && <ImportBanner onImport={importLocalBoard} />}

      {!hasLoaded && !loadFailed && <p role="status">Loading board…</p>}

      {hasLoaded && (
        <div className="board">
          {COLUMNS.map((column) => (
            <Column
              key={column.id}
              id={column.id}
              label={column.label}
              cards={cards.filter((card) => card.columnId === column.id)}
              categories={categories}
              onMoveCard={handleMoveCard}
              onEditCard={(card) => setModal({ mode: 'edit', card })}
              onDeleteCard={setCardToDelete}
            />
          ))}
        </div>
      )}
      </main>

      {modal && (
        <CardModal
          card={modal.mode === 'edit' ? modal.card : undefined}
          categories={categories}
          onSave={handleSave}
          onClose={() => setModal(null)}
        />
      )}

      {cardToDelete && (
        <ConfirmDeleteModal
          card={cardToDelete}
          onConfirm={handleConfirmDelete}
          onClose={() => setCardToDelete(null)}
        />
      )}
    </div>
  )
}
