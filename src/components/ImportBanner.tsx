import { useState } from 'react'
import { loadPendingImport, markImportHandled } from '../storage'
import type { CardData, Category } from '../types'

interface ImportBannerProps {
  onImport: (cards: CardData[], categories: Category[]) => Promise<void>
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** One-time offer to upload a board saved by the earlier localStorage version. */
export function ImportBanner({ onImport }: ImportBannerProps) {
  const [pending, setPending] = useState(loadPendingImport)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')

  if (!pending) return null
  const { cards, categories } = pending

  function finish() {
    markImportHandled()
    setPending(null)
  }

  async function handleImport() {
    setIsImporting(true)
    setError('')
    try {
      await onImport(cards, categories)
      finish()
    } catch (importError) {
      console.warn('Could not import the local board.', importError)
      setError('The import didn’t finish. Your local copy is unchanged, so you can try again.')
      setIsImporting(false)
    }
  }

  return (
    <section className="banner info" aria-label="Import local cards">
      <p>
        This browser has {plural(cards.length, 'card', 'cards')} and{' '}
        {plural(categories.length, 'category', 'categories')} saved locally. Import them to the
        shared board? Your local copy is kept.
      </p>
      <div className="banner-actions">
        <button type="button" className="button primary" onClick={handleImport} disabled={isImporting}>
          {isImporting ? 'Importing…' : 'Import'}
        </button>
        <button type="button" className="button" onClick={finish} disabled={isImporting}>
          Don’t import
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
