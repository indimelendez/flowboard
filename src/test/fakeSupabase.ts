/**
 * An in-memory stand-in for the Supabase client. Tests never reach a real database:
 * src/test/setup.ts replaces src/lib/supabase with this, and the global fetch is blocked.
 *
 * It implements only the calls src/api/board.ts makes, plus the database rules the app
 * relies on (defaults, unique category names, bottom-of-column ordering on a move).
 */

type Row = Record<string, unknown>
type Table = 'cards' | 'categories'
type Operation = 'select' | 'insert' | 'update' | 'delete' | 'upsert'
export interface FakeError {
  code?: string
  message: string
}

export interface Call {
  table: Table
  op: Operation
  payload?: unknown
  filters: [string, unknown][]
}

type Handler = (payload?: unknown) => void

/** Supabase's default cap on rows per response. */
const MAX_ROWS_PER_REQUEST = 1000

class FakeDatabase {
  tables: Record<Table, Row[]> = { cards: [], categories: [] }
  calls: Call[] = []
  private failures = new Map<string, FakeError[]>()
  private clock = 0
  private idCounter = 0
  private changeHandlers: Handler[] = []
  private systemHandlers: Handler[] = []
  private subscribeCallbacks: ((status: string) => void)[] = []
  removedChannels = 0
  /** Resolves each request after this promise, so tests can hold a response back. */
  gate: Promise<void> | null = null

  reset() {
    this.tables = { cards: [], categories: [] }
    this.calls = []
    this.failures.clear()
    this.clock = 0
    this.idCounter = 0
    this.changeHandlers = []
    this.systemHandlers = []
    this.subscribeCallbacks = []
    this.removedChannels = 0
    this.gate = null
  }

  /** Makes the next matching request fail, e.g. failNext('cards.delete'). */
  failNext(key: `${Table}.${Operation}`, error: FakeError = { message: 'network down' }) {
    this.failures.set(key, [...(this.failures.get(key) ?? []), error])
  }

  takeFailure(table: Table, op: Operation) {
    return this.failures.get(`${table}.${op}`)?.shift()
  }

  nextId() {
    this.idCounter += 1
    return `00000000-0000-4000-8000-${String(this.idCounter).padStart(12, '0')}`
  }

  tick() {
    this.clock += 1
    return this.clock
  }

  /** Adds rows directly, the way another user's changes would arrive. */
  seedCard(partial: Partial<Row> = {}): Row {
    const row = this.withCardDefaults({
      title: 'Seeded card',
      assignee: 'Sam',
      priority: 'Medium',
      due_date: '2026-03-01',
      ...partial,
    })
    this.tables.cards.push(row)
    return row
  }

  seedCategory(name: string, partial: Partial<Row> = {}): Row {
    const row = this.withCategoryDefaults({ name, ...partial })
    this.tables.categories.push(row)
    return row
  }

  withCardDefaults(row: Row): Row {
    return {
      id: this.nextId(),
      column_id: 'backlog',
      category_id: null,
      positioned_at: this.tick(),
      created_at: this.tick(),
      ...row,
    }
  }

  withCategoryDefaults(row: Row): Row {
    return { id: this.nextId(), created_at: this.tick(), ...row }
  }

  // Realtime ---------------------------------------------------------------

  emitChange() {
    this.changeHandlers.forEach((handler) => handler())
  }

  emitSystem(message: { extension?: string; status?: string }) {
    this.systemHandlers.forEach((handler) => handler(message))
  }

  emitChannelStatus(status: string) {
    this.subscribeCallbacks.forEach((callback) => callback(status))
  }

  registerChannel(
    kind: 'postgres_changes' | 'system',
    handler: Handler,
  ) {
    if (kind === 'system') this.systemHandlers.push(handler)
    else this.changeHandlers.push(handler)
  }

  registerSubscribe(callback: (status: string) => void) {
    this.subscribeCallbacks.push(callback)
  }
}

export const db = new FakeDatabase()

interface Result {
  data: unknown
  error: FakeError | null
}

class Query implements PromiseLike<Result> {
  private op: Operation = 'select'
  private payload: unknown
  private options: { ignoreDuplicates?: boolean } = {}
  private filters: [string, unknown][] = []
  private orders: string[] = []
  private window: [number, number] | null = null
  private returnsRows = true
  private columns: string[] | null = null
  private mode: 'many' | 'single' | 'maybeSingle' = 'many'

  /** Captured when the request is built, so a gate set later doesn't hold back older requests. */
  private gate = db.gate

  constructor(private table: Table) {}

  select(columns = '*') {
    // After insert/update/upsert, select() asks for the written rows back.
    this.returnsRows = true
    if (columns !== '*') this.columns = columns.split(',').map((name) => name.trim())
    return this
  }
  insert(payload: unknown) {
    this.op = 'insert'
    this.payload = payload
    this.returnsRows = false
    return this
  }
  update(payload: unknown) {
    this.op = 'update'
    this.payload = payload
    this.returnsRows = false
    return this
  }
  upsert(payload: unknown, options: { ignoreDuplicates?: boolean } = {}) {
    this.op = 'upsert'
    this.payload = payload
    this.options = options
    this.returnsRows = false
    return this
  }
  delete() {
    this.op = 'delete'
    this.returnsRows = false
    return this
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value])
    return this
  }
  order(column: string) {
    this.orders.push(column)
    return this
  }
  range(from: number, to: number) {
    this.window = [from, to]
    return this
  }
  single() {
    this.mode = 'single'
    return this
  }
  maybeSingle() {
    this.mode = 'maybeSingle'
    return this
  }

  then<R1 = Result, R2 = never>(
    onFulfilled?: ((value: Result) => R1 | PromiseLike<R1>) | null,
    onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ) {
    return this.run().then(onFulfilled, onRejected)
  }

  private async run(): Promise<Result> {
    db.calls.push({
      table: this.table,
      op: this.op,
      payload: structuredClone(this.payload),
      filters: [...this.filters],
    })
    if (this.gate) await this.gate
    const failure = db.takeFailure(this.table, this.op)
    if (failure) return { data: null, error: failure }

    const rows = db.tables[this.table]
    const matches = (row: Row) => this.filters.every(([column, value]) => row[column] === value)
    let written: Row[] = []

    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[]
      for (const input of incoming) {
        if (this.op === 'upsert' && input.id && rows.some((row) => row.id === input.id)) {
          if (!this.options.ignoreDuplicates) Object.assign(rows.find((row) => row.id === input.id)!, input)
          continue
        }
        if (
          this.table === 'categories' &&
          rows.some((row) => String(row.name).toLowerCase() === String(input.name).toLowerCase())
        ) {
          return {
            data: null,
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
          }
        }
        const row =
          this.table === 'cards' ? db.withCardDefaults(input) : db.withCategoryDefaults(input)
        rows.push(row)
        written.push(row)
      }
    } else if (this.op === 'update') {
      const patch = this.payload as Row
      written = rows.filter(matches)
      for (const row of written) {
        // The database moves a card to the bottom of a column when column_id changes.
        if (this.table === 'cards' && 'column_id' in patch && patch.column_id !== row.column_id) {
          row.positioned_at = db.tick()
        }
        Object.assign(row, patch)
      }
    } else if (this.op === 'delete') {
      db.tables[this.table] = rows.filter((row) => !matches(row))
      return { data: null, error: null }
    } else {
      written = rows.filter(matches)
      for (const column of [...this.orders].reverse()) {
        written = [...written].sort((a, b) => {
          const left = a[column] as number | string
          const right = b[column] as number | string
          return left < right ? -1 : left > right ? 1 : 0
        })
      }
      // Like the real API, never return more than 1,000 rows in one response.
      const [from, to] = this.window ?? [0, Infinity]
      written = written.slice(from, Math.min(to, from + MAX_ROWS_PER_REQUEST - 1) + 1)
    }

    if (this.op !== 'select' && !this.returnsRows) return { data: null, error: null }
    const copies = structuredClone(written).map((row) =>
      this.columns
        ? Object.fromEntries(this.columns.map((column) => [column, row[column]]))
        : row,
    )
    if (this.mode === 'single') {
      return copies.length === 1
        ? { data: copies[0], error: null }
        : { data: null, error: { code: 'PGRST116', message: 'Expected one row' } }
    }
    if (this.mode === 'maybeSingle') return { data: copies[0] ?? null, error: null }
    return { data: copies, error: null }
  }
}

class FakeChannel {
  on(kind: string, _filter: unknown, handler?: Handler) {
    // The "system" listener passes its handler as the third argument too.
    db.registerChannel(kind === 'system' ? 'system' : 'postgres_changes', handler as Handler)
    return this
  }
  subscribe(callback?: (status: string) => void) {
    if (callback) db.registerSubscribe(callback)
    return this
  }
}

export const fakeSupabase = {
  from: (table: Table) => new Query(table),
  channel: (_name: string) => new FakeChannel(),
  removeChannel: async (_channel: unknown) => {
    db.removedChannels += 1
    return 'ok'
  },
}
