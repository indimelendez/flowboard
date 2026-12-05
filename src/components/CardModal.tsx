import { useState, type FormEvent } from 'react'
import {
  PRIORITIES,
  type CardData,
  type CardFields,
  type Category,
  type Priority,
} from '../types'
import { CardGoneError } from '../api/board'
import { Modal } from './Modal'

/** Dropdown value for "create a category"; category IDs are UUIDs, so it can't clash. */
const NEW_CATEGORY = 'new'

interface CardModalProps {
  /** The card being edited, or undefined when creating one. */
  card?: CardData
  categories: Category[]
  onSave: (fields: CardFields, newCategoryName: string | null) => Promise<void>
  onClose: () => void
}

export function CardModal({ card, categories, onSave, onClose }: CardModalProps) {
  const [fields, setFields] = useState<CardFields>({
    title: card?.title ?? '',
    assignee: card?.assignee ?? '',
    priority: card?.priority ?? 'Medium',
    dueDate: card?.dueDate ?? '',
    // Fall back to none if the card points to a category that no longer exists.
    categoryId: categories.find((category) => category.id === card?.categoryId)?.id ?? null,
  })
  const [isNewCategory, setIsNewCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  function setField<K extends keyof CardFields>(key: K, value: CardFields[K]) {
    setFields((current) => ({ ...current, [key]: value }))
    setError('')
  }

  function handleCategoryChange(value: string) {
    setIsNewCategory(value === NEW_CATEGORY)
    setField('categoryId', value === NEW_CATEGORY || value === '' ? null : value)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const title = fields.title.trim()
    const assignee = fields.assignee.trim()
    // The inputs are `required`, but that still accepts a value of only spaces.
    if (!title || !assignee) {
      setError('Title and assignee can’t be blank.')
      return
    }
    const categoryName = newCategoryName.trim()
    if (isNewCategory && !categoryName) {
      setError('Category name can’t be blank.')
      return
    }
    setIsSaving(true)
    setError('')
    try {
      await onSave({ ...fields, title, assignee }, isNewCategory ? categoryName : null)
    } catch (saveError) {
      console.warn('Could not save the card.', saveError)
      setError(
        saveError instanceof CardGoneError
          ? saveError.message
          : 'Couldn’t save the card. Check your connection and try again.',
      )
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy="modal-title" onClose={onClose} isBusy={isSaving}>
      <form onSubmit={handleSubmit}>
        <h2 id="modal-title">{card ? 'Edit card' : 'Add card'}</h2>

        <label>
          Title
          <input
            name="title"
            maxLength={500}
            value={fields.title}
            onChange={(event) => setField('title', event.target.value)}
            required
            autoFocus
          />
        </label>

        <label>
          Category
          <select
            name="category"
            value={isNewCategory ? NEW_CATEGORY : (fields.categoryId ?? '')}
            onChange={(event) => handleCategoryChange(event.target.value)}
          >
            <option value="">No category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
            <option value={NEW_CATEGORY}>+ Create new category…</option>
          </select>
        </label>

        {isNewCategory && (
          <label>
            New category name
            <input
              name="newCategory"
              value={newCategoryName}
              onChange={(event) => {
                setNewCategoryName(event.target.value)
                setError('')
              }}
              maxLength={40}
              required
              autoFocus
            />
          </label>
        )}

        <label>
          Assignee
          <input
            name="assignee"
            maxLength={200}
            value={fields.assignee}
            onChange={(event) => setField('assignee', event.target.value)}
            required
          />
        </label>

        <label>
          Priority
          <select
            name="priority"
            value={fields.priority}
            onChange={(event) => setField('priority', event.target.value as Priority)}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
        </label>

        <label>
          Due date
          <input
            type="date"
            name="dueDate"
            value={fields.dueDate}
            onChange={(event) => setField('dueDate', event.target.value)}
            max="9999-12-31"
            required
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose} disabled={isSaving}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={isSaving}>
            {isSaving ? 'Saving…' : card ? 'Save changes' : 'Add card'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
