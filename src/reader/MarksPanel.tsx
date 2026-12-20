import { useMemo } from 'react'
import { NotebookEntry } from '../components/NotebookEntry'
import type { Annotation, Highlight, HighlightColor } from '../types/models'
import styles from './MarksPanel.module.css'

type MarksPanelProps = {
  highlights: Highlight[]
  annotations: Annotation[]
  onJump: (page: number) => void
  /** Deleting updates ReaderScreen's state — the panel only reports. */
  onDeleteHighlight: (id: string) => void
  onDeleteAnnotation: (id: string) => void
  onClose: () => void
}

type MarkEntry = {
  key: string
  id: string
  kind: 'highlight' | 'note'
  page: number
  quote: string
  note?: string
  color?: HighlightColor
  createdAt: string
}

/**
 * The reader's slim marks panel (Phase 2): every highlight and note in the
 * open book, page order, reusing the Notebook's entry component in its
 * compact variant. Clicking an entry jumps to its page.
 */
export function MarksPanel({
  highlights,
  annotations,
  onJump,
  onDeleteHighlight,
  onDeleteAnnotation,
  onClose,
}: MarksPanelProps) {
  const entries = useMemo<MarkEntry[]>(
    () =>
      [
        ...highlights.map((highlight) => ({
          key: highlight.id,
          id: highlight.id,
          kind: 'highlight' as const,
          page: highlight.anchor.pageNumber,
          quote: highlight.anchor.selectedText,
          color: highlight.color,
          createdAt: highlight.createdAt,
        })),
        ...annotations.map((annotation) => ({
          key: annotation.id,
          id: annotation.id,
          kind: 'note' as const,
          page: annotation.anchor.pageNumber,
          quote: annotation.anchor.selectedText,
          note: annotation.body,
          createdAt: annotation.createdAt,
        })),
      ].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)),
    [highlights, annotations],
  )

  return (
    <aside className={styles.panel} aria-label="Highlights and notes">
      <div className={styles.head}>
        <h2>Highlights &amp; notes</h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close highlights and notes">
          ✕
        </button>
      </div>
      {entries.length === 0 ? (
        <p className={styles.empty}>
          Nothing marked yet. Select text on the page to highlight it or write a note.
        </p>
      ) : (
        <div className={styles.list}>
          {entries.map((entry) => (
            <NotebookEntry
              key={entry.key}
              kind={entry.kind}
              quote={entry.quote}
              note={entry.note}
              pageNumber={entry.page}
              color={entry.color}
              compact
              onOpen={() => onJump(entry.page)}
              onDelete={
                entry.kind === 'highlight'
                  ? () => onDeleteHighlight(entry.id)
                  : () => onDeleteAnnotation(entry.id)
              }
            />
          ))}
        </div>
      )}
    </aside>
  )
} 