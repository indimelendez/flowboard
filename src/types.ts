export const COLUMNS = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'in-review', label: 'In Review' },
  { id: 'done', label: 'Done' },
] as const

export type ColumnId = (typeof COLUMNS)[number]['id']

export const PRIORITIES = ['High', 'Medium', 'Low'] as const

export type Priority = (typeof PRIORITIES)[number]

/** A parent grouping for cards, like an epic in Jira. */
export interface Category {
  id: string
  name: string
}

/** The fields a user fills in through the modal. */
export interface CardFields {
  title: string
  assignee: string
  priority: Priority
  /** Calendar date as YYYY-MM-DD, with no time or time zone. */
  dueDate: string
  /** null when the card has no category. */
  categoryId: string | null
}

export interface CardData extends CardFields {
  id: string
  columnId: ColumnId
}

/** Custom drag data type, so columns ignore dragged text, links and files. */
export const CARD_DRAG_TYPE = 'application/x-flowboard-card'
