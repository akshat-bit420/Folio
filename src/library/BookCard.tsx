import { useEffect, useRef, useState } from 'react'
import { ProgressBar } from '../components/ProgressBar'
import type { Book, ReadingProgress } from '../types/models'
import { CoverArt } from './CoverArt'
import styles from './BookCard.module.css'

type BookCardProps = {
  book: Book
  progress?: ReadingProgress
  coverUrl?: string
  onOpen: () => void
  // Book actions (the "..." menu). Absent hooks are hidden from the menu —
  // the card still opens.
  onRename?: (title: string) => void
  onMarkFinished?: () => void
  onMarkUnread?: () => void
  onRemove?: () => void
  // Select mode: the card toggles selection instead of opening, a checkbox
  // marks it and the "..." menu is hidden.
  selectMode?: boolean
  selected?: boolean
  onToggleSelect?: () => void
}

export function BookCard({
  book,
  progress,
  coverUrl,
  onOpen,
  onRename,
  onMarkFinished,
  onMarkUnread,
  onRemove,
  selectMode = false,
  selected = false,
  onToggleSelect,
}: BookCardProps) {
  const percent = progress?.percent ?? 0
  const finished = percent >= 100
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(book.title)
  const menuRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Close the menu on any press outside of it.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [menuOpen])

  // Renaming starts with the whole current title selected, ready to type over.
  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  const startRename = () => {
    setMenuOpen(false)
    setDraft(book.title)
    setEditing(true)
  }

  const commitRename = () => {
    const title = draft.trim()
    setEditing(false)
    if (title && title !== book.title) onRename?.(title)
  }

  const cancelRename = () => setEditing(false)

  const cardActivate = () => {
    if (editing) return
    if (selectMode) onToggleSelect?.()
    else onOpen()
  }

  return (
    <article
      className={selected ? `${styles.card} ${styles.cardSelected}` : styles.card}
      role="button"
      tabIndex={0}
      aria-label={selectMode ? `${book.title}${selected ? ' (selected)' : ''}` : `Open ${book.title}`}
      aria-pressed={selectMode ? selected : undefined}
      onClick={cardActivate}
      onKeyDown={(event) => {
        // Only the card itself activates on Enter/Space — bubbled keydowns
        // from the rename input, the checkbox or menu items keep their own
        // native behavior.
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          cardActivate()
        }
      }}
    >
      <span className={styles.coverBox}>
        {coverUrl ? (
          <img className={styles.coverImg} src={coverUrl} alt="" />
        ) : (
          <CoverArt title={book.title} />
        )}
      </span>
      {editing ? (
        <input
          ref={inputRef}
          className={styles.titleInput}
          value={draft}
          aria-label={`New title for ${book.title}`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitRename()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              cancelRename()
            }
          }}
          onBlur={commitRename}
        />
      ) : (
        <h2 className={styles.title}>{book.title}</h2>
      )}
      <ProgressBar value={percent} />
      <p className={styles.meta}>
        {progress && book.pageCount > 0
          ? `Page ${progress.lastPdfPage} of ${book.pageCount} · ${percent}% read`
          : 'Not started yet'}
      </p>

      {selectMode ? (
        <input
          type="checkbox"
          className={styles.check}
          checked={selected}
          onChange={() => onToggleSelect?.()}
          onClick={(event) => event.stopPropagation()}
          aria-label={`Select ${book.title}`}
        />
      ) : (
        <div className={styles.actions} ref={menuRef}>
          <button
            type="button"
            className={styles.dots}
            aria-label={`Actions for ${book.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => {
              event.stopPropagation()
              setMenuOpen((open) => !open)
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <circle cx="8" cy="3.2" r="1.4" />
              <circle cx="8" cy="8" r="1.4" />
              <circle cx="8" cy="12.8" r="1.4" />
            </svg>
          </button>
          {menuOpen ? (
            <div className={styles.menu} role="menu" aria-label={`Actions for ${book.title}`}>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation()
                  startRename()
                }}
              >
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation()
                  setMenuOpen(false)
                  if (finished) onMarkUnread?.()
                  else onMarkFinished?.()
                }}
              >
                {finished ? 'Mark as unread' : 'Mark as finished'}
              </button>
              <button
                type="button"
                role="menuitem"
                className={`${styles.menuItem} ${styles.menuDanger}`}
                onClick={(event) => {
                  event.stopPropagation()
                  setMenuOpen(false)
                  onRemove?.()
                }}
              >
                Remove from library
              </button>
            </div>
          ) : null}
        </div>
      )}
    </article>
  )
} 