import type { Database } from '../lib/database.types'
import { supabase } from '../lib/supabase'
import type { CardData, CardFields, Category, ColumnId, Priority } from '../types'

type CardRow = Database['public']['Tables']['cards']['Row']

/** The API returns at most 1,000 rows per request by default. */
const PAGE_SIZE = 1000

/** Postgres error code for a unique constraint violation. */
const UNIQUE_VIOLATION = '23505'

export class CardGoneError extends Error {
  constructor() {
    super('This card no longer exists. Someone else may have deleted it.')
  }
}

function toCard(row: CardRow): CardData {
  return {
    id: row.id,
    title: row.title,
    assignee: row.assignee,
    // The database check constraints limit these two to the app's values.
    priority: row.priority as Priority,
    columnId: row.column_id as ColumnId,
    dueDate: row.due_date,
    categoryId: row.category_id,
  }
}

function toColumns(fields: CardFields) {
  return {
    title: fields.title,
    assignee: fields.assignee,
    priority: fields.priority,
    due_date: fields.dueDate,
    category_id: fields.categoryId,
  }
}

async function fetchCards(): Promise<CardData[]> {
  const rows: CardRow[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('cards')
      .select('*')
      .order('positioned_at')
      .order('id')
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE_SIZE) return rows.map(toCard)
  }
}

/** Oldest first, so each category keeps its color. */
async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name')
    .order('created_at')
    .order('id')
  if (error) throw error
  return data
}

export async function fetchBoard() {
  const [cards, categories] = await Promise.all([fetchCards(), fetchCategories()])
  return { cards, categories }
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Creates a category, or returns the existing one with that name. */
export async function findOrCreateCategory(name: string): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .insert({ name })
    .select('id, name')
    .single()
  if (!error) return data
  if (error.code !== UNIQUE_VIOLATION) throw error

  const existing = (await fetchCategories()).find((category) => sameName(category.name, name))
  if (!existing) throw error
  return existing
}

export async function insertCard(fields: CardFields): Promise<CardData> {
  const { data, error } = await supabase
    .from('cards')
    .insert({ ...toColumns(fields), column_id: 'backlog' })
    .select()
    .single()
  if (error) throw error
  return toCard(data)
}

async function patchCard(id: string, patch: Database['public']['Tables']['cards']['Update']) {
  const { data, error } = await supabase
    .from('cards')
    .update(patch)
    .eq('id', id)
    .select()
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CardGoneError()
  return toCard(data)
}

/** Leaves column_id alone, so an edit can't undo someone else's move. */
export const saveCardFields = (id: string, fields: CardFields) => patchCard(id, toColumns(fields))

export const saveCardColumn = (id: string, columnId: ColumnId) =>
  patchCard(id, { column_id: columnId })

export async function removeCard(id: string) {
  const { error } = await supabase.from('cards').delete().eq('id', id)
  if (error) throw error
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Uploads a board saved by the earlier localStorage version. Safe to retry: cards keep
 * their IDs and any already uploaded are skipped. Cards are inserted all or none.
 */
export async function importBoard(cards: CardData[], categories: Category[]) {
  // Local category ID -> database category ID.
  const categoryIds = new Map<string, string>()
  for (const category of categories) {
    const name = category.name.trim()
    if (name) categoryIds.set(category.id, (await findOrCreateCategory(name)).id)
  }
  if (cards.length === 0) return

  const rows = cards.map((card) => ({
    ...toColumns(card),
    id: UUID.test(card.id) ? card.id : crypto.randomUUID(),
    column_id: card.columnId,
    category_id: (card.categoryId && categoryIds.get(card.categoryId)) || null,
  }))
  const { error } = await supabase
    .from('cards')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw error
}

/**
 * Calls onChange when the board may be out of date, and onStatus when live updates
 * connect or drop. Returns an unsubscribe function.
 */
export function subscribeToBoard(onChange: () => void, onStatus: (isLive: boolean) => void) {
  let isActive = true
  const channel = supabase
    // A unique name avoids reusing a channel that's still closing.
    .channel(`board-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cards' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, onChange)
    // Sent once the database is actually streaming changes, shortly after SUBSCRIBED.
    .on('system', {}, (message: { extension?: string; status?: string }) => {
      if (!isActive || message.extension !== 'postgres_changes') return
      onStatus(message.status === 'ok')
      // Pick up anything that changed while we weren't listening.
      if (message.status === 'ok') onChange()
    })
    .subscribe((status) => {
      if (isActive && status !== 'SUBSCRIBED') onStatus(false)
    })

  return () => {
    isActive = false
    void supabase.removeChannel(channel)
  }
}
