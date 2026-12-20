// One Notebook row — a highlight or an annotation — shared by the
// Notebook page and the reader's slim marks panel (Phase 2). Colors come
// from the theme's --hl-* washes; every text color is a token, so the same
// component reads in all four themes.
import { useEffect, useState } from 'react'
import type { HighlightColor } from '../types/models'
import styles from './NotebookEntry.module.css'

type NotebookEntryProps = {
  kind: 'highlight' | 'note'
  quote: string
  /** The user's note attached to the quote (annotations only). */
  note?: string
  pageNumber: number
  /** Chapter title from the PDF outline; null → just the page is shown. */
  chapter?: string | null
  color?: HighlightColor
  onOpen: () => void
  onDelete?: () => void
  /** Present → the note can be edited inline (Notebook only). */
  onEditNote?: (body: string) => void
  /** Slim reader-panel variant: smaller rows, no inline editor. */
  compact?: boolean
}

export function NotebookEntry({
  kind,
  quote,
  note,
  pageNumber,
  chapter,
  color = 'amber',
  onOpen,
  onDelete,
  onEditNote,
  compact = false,
}: NotebookEntryProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(note ?? '')

  useEffect(() => {
    setEditing(false)
    setDraft(note ?? '')
  }, [note])

  const inkClass =
    color === 'sage' ? styles.inkSage : color === 'rose' ? styles.inkRose : color === 'sky' ? styles.inkSky : styles.inkAmber
  const entryClass = compact
    ? `${styles.entry} ${styles.compact} ${inkClass}`
    : `${styles.entry} ${inkClass}`

  return (
    <article className={entryClass}>
      <div className={styles.main}>
        <p className={styles.quote}>“{quote}”</p>
        {note ? <p className={styles.note}>{note}</p> : null}
        <p className={styles.meta}>
          <span className={styles.dot} aria-hidden="true" />
          {kind === 'note' ? 'Note' : 'Highlight'}
          {chapter ? <span className={styles.chapter}>{chapter}</span> : null}
          <span>p. {pageNumber}</span>
        </p>
        {editing && onEditNote ? (
          <span className={styles.editorRow}>
            <textarea
              className={styles.editor}
              value={draft}
              rows={3}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
            />
            <span className={styles.actions}>
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  const body = draft.trim()
                  if (!body) return
                  onEditNote(body)
                  setEditing(false)
                }}
              >
                Save
              </button>
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  setDraft(note ?? '')
                  setEditing(false)
                }}
              >
                Cancel
              </button>
            </span>
          </span>
        ) : null}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.action} onClick={onOpen}>
          Open
        </button>
        {note && onEditNote && !compact ? (
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              setDraft(note)
              setEditing(true)
            }}
          >
            Edit
          </button>
        ) : null}
        {onDelete ? (
          <button type="button" className={styles.actionDestructive} onClick={onDelete}>
            Delete
          </button>
        ) : null}
      </div>
    </article>
  )
} 