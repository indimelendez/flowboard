/**
 * Reads the board saved by the earlier localStorage-only version, for the one-time
 * import. It never changes or deletes that saved board.
 */
import { COLUMNS, PRIORITIES, type CardData, type Category } from './types'

const CARDS_KEY = 'flowboard.cards.v1'
const CATEGORIES_KEY = 'flowboard.categories.v1'
const IMPORT_HANDLED_KEY = 'flowboard.import-handled.v1'

/** Cards saved before categories existed have no categoryId. */
type StoredCard = Omit<CardData, 'categoryId'> & { categoryId?: string | null }

function isCard(value: unknown): value is StoredCard {
  if (typeof value !== 'object' || value === null) return false
  const card = value as Record<string, unknown>
  return (
    typeof card.id === 'string' &&
    typeof card.title === 'string' &&
    typeof card.assignee === 'string' &&
    typeof card.dueDate === 'string' &&
    (card.categoryId === undefined || card.categoryId === null || typeof card.categoryId === 'string') &&
    PRIORITIES.some((priority) => priority === card.priority) &&
    COLUMNS.some((column) => column.id === card.columnId)
  )
}

function isCategory(value: unknown): value is Category {
  if (typeof value !== 'object' || value === null) return false
  const category = value as Record<string, unknown>
  return typeof category.id === 'string' && typeof category.name === 'string'
}

function loadList<T>(key: string, isValid: (value: unknown) => value is T): T[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isValid) : []
  } catch (error) {
    console.warn(`Could not read saved data for ${key}.`, error)
    return []
  }
}

/** The local board still waiting to be imported, or null if there's nothing to offer. */
export function loadPendingImport(): { cards: CardData[]; categories: Category[] } | null {
  try {
    if (localStorage.getItem(IMPORT_HANDLED_KEY)) return null
  } catch {
    return null
  }
  const cards = loadList(CARDS_KEY, isCard).map((card) => ({
    ...card,
    categoryId: card.categoryId ?? null,
  }))
  const categories = loadList(CATEGORIES_KEY, isCategory)
  return cards.length || categories.length ? { cards, categories } : null
}

/** Stops the import offer from appearing again in this browser. */
export function markImportHandled() {
  try {
    localStorage.setItem(IMPORT_HANDLED_KEY, new Date().toISOString())
  } catch (error) {
    console.warn('Could not remember the import choice.', error)
  }
}
