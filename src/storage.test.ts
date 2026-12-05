import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPendingImport, markImportHandled } from './storage'

const validCard = {
  id: 'a',
  title: 'T',
  assignee: 'Me',
  priority: 'Low',
  columnId: 'done',
  dueDate: '2025-01-01',
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('loadPendingImport', () => {
  it('returns null when nothing is saved', () => {
    expect(loadPendingImport()).toBeNull()
  })

  it('adds categoryId: null to cards saved before categories existed', () => {
    localStorage.setItem('flowboard.cards.v1', JSON.stringify([validCard]))
    expect(loadPendingImport()?.cards).toEqual([{ ...validCard, categoryId: null }])
  })

  it('drops malformed cards and categories instead of failing', () => {
    localStorage.setItem(
      'flowboard.cards.v1',
      JSON.stringify([validCard, { ...validCard, id: 'b', priority: 'Urgent' }, { ...validCard, id: 'c', columnId: 'archive' }, null, 'x']),
    )
    localStorage.setItem('flowboard.categories.v1', JSON.stringify([{ id: '1', name: 'Ok' }, { id: 2 }, 7]))

    const pending = loadPendingImport()

    expect(pending?.cards.map((card) => card.id)).toEqual(['a'])
    expect(pending?.categories).toEqual([{ id: '1', name: 'Ok' }])
  })

  it('survives corrupt JSON', () => {
    localStorage.setItem('flowboard.cards.v1', '{not json')
    expect(loadPendingImport()).toBeNull()
  })

  it('stays quiet once the import was handled', () => {
    localStorage.setItem('flowboard.cards.v1', JSON.stringify([validCard]))
    markImportHandled()
    expect(loadPendingImport()).toBeNull()
  })

  it('never modifies the saved board', () => {
    const raw = JSON.stringify([validCard])
    localStorage.setItem('flowboard.cards.v1', raw)
    loadPendingImport()
    markImportHandled()
    expect(localStorage.getItem('flowboard.cards.v1')).toBe(raw)
  })

  it('returns null if storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadPendingImport()).toBeNull()
  })
})

describe('markImportHandled', () => {
  it('does not throw if storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => markImportHandled()).not.toThrow()
  })
})
