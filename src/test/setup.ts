import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { db, fakeSupabase } from './fakeSupabase'

// Every test talks to the in-memory fake, never to Supabase.
vi.mock('../lib/supabase', () => ({ supabase: fakeSupabase }))

beforeEach(() => {
  db.reset()
  // Belt and braces: if anything bypasses the mock, fail loudly instead of going online.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Tests must not make real network requests.')
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// jsdom doesn't implement <dialog> methods.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    const wasOpen = this.hasAttribute('open')
    this.removeAttribute('open')
    if (wasOpen) this.dispatchEvent(new Event('close'))
  }
}
