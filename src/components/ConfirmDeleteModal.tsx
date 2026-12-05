import type { CardData } from '../types'
import { Modal } from './Modal'

interface ConfirmDeleteModalProps {
  card: CardData
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDeleteModal({ card, onConfirm, onClose }: ConfirmDeleteModalProps) {
  return (
    <Modal labelledBy="confirm-delete-title" onClose={onClose}>
      <h2 id="confirm-delete-title">Delete card?</h2>
      <p className="confirm-message">
        “{card.title}” will be permanently deleted. This can’t be undone.
      </p>
      <div className="modal-actions">
        {/* Cancel comes first so it gets focus, and a stray Enter doesn't delete. */}
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button destructive" onClick={onConfirm}>
          Delete card
        </button>
      </div>
    </Modal>
  )
}
