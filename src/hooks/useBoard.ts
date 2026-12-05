import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CardGoneError,
  fetchBoard,
  findOrCreateCategory,
  importBoard,
  insertCard,
  removeCard,
  saveCardColumn,
  saveCardFields,
  subscribeToBoard,
} from '../api/board'
import type { CardData, CardFields, Category, ColumnId } from '../types'

/** Groups bursts of change events into one reload. */
const RELOAD_DELAY_MS = 150

export function useBoard() {
  const [cards, setCards] = useState<CardData[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [actionError, setActionError] = useState('')
  const [isLive, setIsLive] = useState(false)
  const latestRequest = useRef(0)
  const pendingWrites = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current
    try {
      const board = await fetchBoard()
      // Ignore outdated results. An unfinished write triggers another reload when it ends.
      if (request !== latestRequest.current || pendingWrites.current > 0) return
      setCards(board.cards)
      setCategories(board.categories)
      setHasLoaded(true)
      setLoadFailed(false)
    } catch (error) {
      console.warn('Could not load the board.', error)
      if (request === latestRequest.current) setLoadFailed(true)
    }
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const scheduleRefresh = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void refresh(), RELOAD_DELAY_MS)
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleRefresh()
    }

    void refresh()
    const unsubscribe = subscribeToBoard(scheduleRefresh, setIsLive)
    // Catch up after the tab was in the background or the network dropped.
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', scheduleRefresh)

    return () => {
      window.clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', scheduleRefresh)
    }
  }, [refresh])

  async function write<T>(operation: () => Promise<T>): Promise<T> {
    pendingWrites.current += 1
    try {
      return await operation()
    } finally {
      pendingWrites.current -= 1
      void refresh()
    }
  }

  /** Returns the category's ID. Throws if it can't be saved. */
  async function addCategory(name: string): Promise<string> {
    const known = categories.find(
      (category) => category.name.toLowerCase() === name.toLowerCase(),
    )
    if (known) return known.id
    const category = await write(() => findOrCreateCategory(name))
    setCategories((current) =>
      current.some((item) => item.id === category.id) ? current : [...current, category],
    )
    return category.id
  }

  /** Throws if the card can't be saved, so the form can stay open. */
  async function addCard(fields: CardFields) {
    const card = await write(() => insertCard(fields))
    setCards((current) => [...current.filter((item) => item.id !== card.id), card])
  }

  /** Throws if the card can't be saved, so the form can stay open. */
  async function updateCard(id: string, fields: CardFields) {
    const card = await write(() => saveCardFields(id, fields))
    setCards((current) => current.map((item) => (item.id === id ? card : item)))
  }

  /** Removes the card right away, and puts it back if the database refuses. */
  async function deleteCard(card: CardData) {
    setActionError('')
    setCards((current) => current.filter((item) => item.id !== card.id))
    try {
      await write(() => removeCard(card.id))
    } catch (error) {
      console.warn('Could not delete the card.', error)
      setCards((current) =>
        current.some((item) => item.id === card.id) ? current : [...current, card],
      )
      setActionError(`Couldn’t delete “${card.title}”. Check your connection and try again.`)
    }
  }

  /** Moves the card right away, and moves it back if the save fails. */
  async function moveCard(id: string, columnId: ColumnId) {
    const card = cards.find((item) => item.id === id)
    if (!card || card.columnId === columnId) return
    setActionError('')
    setCards((current) => [
      ...current.filter((item) => item.id !== id),
      { ...card, columnId },
    ])
    try {
      await write(() => saveCardColumn(id, columnId))
    } catch (error) {
      console.warn('Could not move the card.', error)
      setCards((current) =>
        current.map((item) => (item.id === id ? { ...item, columnId: card.columnId } : item)),
      )
      setActionError(
        error instanceof CardGoneError
          ? error.message
          : `Couldn’t move “${card.title}”. Check your connection and try again.`,
      )
    }
  }

  async function importLocalBoard(localCards: CardData[], localCategories: Category[]) {
    await write(() => importBoard(localCards, localCategories))
  }

  return {
    cards,
    categories,
    hasLoaded,
    loadFailed,
    actionError,
    isLive,
    refresh,
    dismissActionError: () => setActionError(''),
    addCategory,
    addCard,
    updateCard,
    deleteCard,
    moveCard,
    importLocalBoard,
  }
}
