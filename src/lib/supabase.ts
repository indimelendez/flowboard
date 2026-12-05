import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  throw new Error(
    'Missing Supabase settings. Copy .env.example to .env.local, fill it in, and restart the server.',
  )
}

const REQUEST_TIMEOUT_MS = 15_000

/** Without a time limit, a stalled request could leave the card form stuck on "Saving…". */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  return fetch(input, { ...init, signal })
}

export const supabase = createClient<Database>(url, key, {
  // There is no sign-in, so there's no session to store.
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchWithTimeout },
})
