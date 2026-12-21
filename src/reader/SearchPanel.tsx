import { useCallback, useEffect, useRef, useState } from 'react'
import { PdfEngine, type SearchMatch } from './pdf/PdfEngine'
import type { SearchMarksState } from './SearchMarks'
import styles from './SearchPanel.module.css'

type Status = 'idle' | 'scanning' | 'done' | 'noText'

type SearchPanelProps = {
  engine: PdfEngine
  pageCount: number
  onClose: () => void
  onJump: (page: number) => void
  /** Reports the settled query + selected match (as a per-page ordinal) so
   * the page overlay can draw temporary search marks. null clears them. */
  onMarksChange?: (state: SearchMarksState | null) => void
}

const DEBOUNCE_MS = 250

/** In-book search panel (Phase 3) - same slot and feel as the marks panel:
 * chrome side panel beside the rail. Owns the whole search lifecycle: a
 * 250 ms debounced query, one AbortController per run cancelled by the next
 * keystroke or by closing, progress while scanning, and keyboard stepping
 * through results (Up/Down, Enter/Shift+Enter, Esc closes). */
export function SearchPanel({ engine, pageCount, onClose, onJump, onMarksChange }: SearchPanelProps) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [matches, setMatches] = useState<SearchMatch[]>([])
  const [capped, setCapped] = useState(false)
  const [progress, setProgress] = useState({ scanned: 0, total: pageCount })
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // The run that is allowed to commit state: every keystroke bumps this, so
  // a slow finished scan from a stale query can never overwrite fresh ones.
  const runIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const queryRef = useRef('')
  const selectedRef = useRef(0)
  selectedRef.current = selected

  useEffect(() => {
    inputRef.current?.focus()
    // Panel unmounted (Esc, rail toggle, reader closed): stop the scan.
    return () => abortRef.current?.abort()
  }, [])

  const run = useCallback(
    (raw: string) => {
      const text = raw.trim()
      abortRef.current?.abort()
      runIdRef.current += 1
      const runId = runIdRef.current
      if (!text) {
        setStatus('idle')
        setMatches([])
        setCapped(false)
        setError(null)
        return
      }
      const controller = new AbortController()
      abortRef.current = controller
      setStatus('scanning')
      setProgress({ scanned: 0, total: pageCount })
      setSelected(0)
      setError(null)
      void engine
        .searchText(text, {
          signal: controller.signal,
          onProgress: (scanned, total) => {
            if (runIdRef.current === runId) setProgress({ scanned, total })
          },
        })
        .then((result) => {
          if (runIdRef.current !== runId || controller.signal.aborted) return
          setMatches(result.matches)
          setCapped(result.capped)
          setSelected(0)
          setStatus(result.hasText || result.matches.length > 0 ? 'done' : 'noText')
        })
        .catch((err) => {
          if (runIdRef.current !== runId || controller.signal.aborted) return
          console.error('Folio: search failed', err)
          setError('The search failed. Try again.')
          setStatus('done')
        })
    },
    [engine, pageCount],
  )

  // 250 ms debounce: typing restarts the timer, each settled value runs one
  // search. The previous run's controller was already aborted in run().
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (query.trim() !== queryRef.current) {
        queryRef.current = query.trim()
        run(query)
      }
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query, run])

  // Marks reporting: only settled results (status done, no error) reach the
  // page overlay, keyed by the query that PRODUCED these matches. The active
  // match is the selected row, translated to a per-page ordinal so the
  // overlay can draw that one stronger.
  useEffect(() => {
    if (!onMarksChange) return
    if (status !== 'done' || matches.length === 0) {
      onMarksChange(null)
      return
    }
    const current = matches[Math.min(selected, matches.length - 1)]
    const ordinal = matches.filter((m) => m.page === current.page && m.index < current.index)
      .length
    onMarksChange({ query: queryRef.current, active: { page: current.page, ordinal } })
  }, [status, matches, selected, onMarksChange])

  const jumpTo = useCallback(
    (index: number) => {
      const match = matches[index]
      if (!match) return
      setSelected(index)
      onJump(match.page)
    },
    [matches, onJump],
  )

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (matches.length > 0) setSelected((current) => Math.min(current + 1, matches.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (matches.length === 0) return
      const next = event.shiftKey
        ? Math.max(selectedRef.current - 1, 0)
        : Math.min(selectedRef.current + 1, matches.length - 1)
      jumpTo(next)
    }
  }

  const row = (match: SearchMatch, index: number) => {
    const before = match.snippet.slice(0, match.matchStart)
    const hit = match.snippet.slice(match.matchStart, match.matchEnd)
    const after = match.snippet.slice(match.matchEnd)
    return (
      <button
        key={`${match.page}-${match.index}`}
        type="button"
        className={index === selected ? `${styles.row} ${styles.rowOn}` : styles.row}
        onClick={() => jumpTo(index)}
        onMouseEnter={() => setSelected(index)}
      >
        <span className={styles.rowPage}>p. {match.page}</span>
        <span className={styles.rowSnippet}>
          {before}
          <strong>{hit}</strong>
          {after}
        </span>
      </button>
    )
  }

  return (
    <aside className={styles.panel} aria-label="Search in book">
      <div className={styles.head}>
        <h2>Search</h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close search">
          ✕
        </button>
      </div>
      <div className={styles.inputWrap}>
        <input
          ref={inputRef}
          className={styles.input}
          placeholder="Search this book"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
          aria-label="Search query"
        />
      </div>
      <p className={styles.meta} role="status">
        {status === 'idle' && 'Type to search every page of this book.'}
        {status === 'scanning' && `Searching... ${progress.scanned} / ${progress.total}`}
        {status === 'noText' && 'This PDF looks scanned, so there is no text to search.'}
        {status === 'done' && error}
        {status === 'done' &&
          !error &&
          `${matches.length === 0 ? 'No matches' : `${matches.length} match${matches.length === 1 ? '' : 'es'}`}${capped ? ' - stopped at the 300 match cap, narrow the query' : ''}`}
      </p>
      {matches.length > 0 ? (
        <div className={styles.list}>{matches.map((match, index) => row(match, index))}</div>
      ) : status === 'done' && !error ? (
        <div className={styles.list}>
          <span className={styles.hintLine}>
            Up/Down steps between results, Enter jumps, Esc closes.
          </span>
        </div>
      ) : null}
    </aside>
  )
} 