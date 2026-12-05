import { useState } from 'react'
import { useBoard } from '../hooks/useBoard'
import { COLUMNS, type CardData, type CardFields } from '../types'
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

  /** Throws if saving fails, so the form stays open with what the user typed. */
  async function handleSave(values: CardFields, newCategoryName: string | null) {
    const openModal = modal
    // A new category is only created once its card is saved, so Cancel leaves nothing behind.
    const fields = newCategoryName
      ? { ...values, categoryId: await addCategory(newCategoryName) }
      : values
    if (openModal?.mode === 'edit') await updateCard(openModal.card.id, fields)
    else await addCard(fields)
    setModal((current) => (current === openModal ? null : current))
  }

  function handleConfirmDelete() {
    if (cardToDelete) void deleteCard(cardToDelete)
    setCardToDelete(null)
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>FlowBoard</h1>
        <div className="header-actions">
          {hasLoaded && (
            <span className={isLive ? 'live-status is-live' : 'live-status'} role="status">
              {isLive ? 'Live updates on' : 'Live updates off'}
            </span>
          )}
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
        <main className="board">
          {COLUMNS.map((column) => (
            <Column
              key={column.id}
              id={column.id}
              label={column.label}
              cards={cards.filter((card) => card.columnId === column.id)}
              categories={categories}
              onMoveCard={(cardId, columnId) => void moveCard(cardId, columnId)}
              onEditCard={(card) => setModal({ mode: 'edit', card })}
              onDeleteCard={setCardToDelete}
            />
          ))}
        </main>
      )}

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
