import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The rest of the suite replaces this module with a fake; here we test the real one,
// with fetch stubbed so it still can't reach the network.
async function loadRealClient() {
  vi.resetModules()
  vi.doUnmock('./supabase')
  return vi.importActual<typeof import('./supabase')>('./supabase')
}

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://supabase.test.invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test_key')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('supabase client', () => {
  it('refuses to start without its settings', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    await expect(loadRealClient()).rejects.toThrow(/Missing Supabase settings/)
  })

  // Regression: a stalled request used to leave the card form stuck on "Saving…".
  it('gives every request a time limit', async () => {
    const fetchMock = vi.fn(async () => new Response('[]', { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const { supabase } = await loadRealClient()

    await supabase.from('cards').select('*')

    const init = (fetchMock.mock.calls[0] as unknown as [unknown, RequestInit])[1]
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.signal?.aborted).toBe(false)
  })

  it('still honours a caller’s own abort signal', async () => {
    const fetchMock = vi.fn(async () => new Response('[]', { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const { supabase } = await loadRealClient()
    const controller = new AbortController()

    await supabase.from('cards').select('*').abortSignal(controller.signal)
    controller.abort()

    const init = (fetchMock.mock.calls[0] as unknown as [unknown, RequestInit])[1]
    expect(init.signal?.aborted).toBe(true)
  })
})
