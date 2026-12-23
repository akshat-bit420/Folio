import { useEffect, useRef } from 'react'
import styles from './RemoveDialog.module.css'

type RemoveDialogProps = {
  /** The titles being removed — one for a single book, N for a batch. */
  titles: string[]
  onConfirm: () => void
  onCancel: () => void
  /** Opens the existing Backup dialog ("Back up first"). */
  onBackup: () => void
}

/** Library removal confirm. States the exact damage (PDF + highlights,
 * notes and bookmarks on THIS device, irreversible), offers a backup
 * first, and only acts on the explicit Remove press. Esc, Cancel and the
 * overlay click all back out without touching storage. */
export function RemoveDialog({ titles, onConfirm, onCancel, onBackup }: RemoveDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  // Focus lands on Cancel so a stray Enter can never confirm a removal.
  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const single = titles.length === 1
  const heading = single
    ? `Remove "${titles[0]}"?`
    : `Remove ${titles.length} books?`
  const body = single
    ? 'This deletes the PDF and all its highlights, notes and bookmarks from this device. This can\'t be undone.'
    : 'This deletes the PDFs and all their highlights, notes and bookmarks from this device. This can\'t be undone.'

  return (
    <div className={styles.overlay} onClick={onCancel}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className={styles.title}>{heading}</h2>
        <p className={styles.body}>{body}</p>
        <button type="button" className={styles.backupLink} onClick={onBackup}>
          Back up first
        </button>
        <div className={styles.actions}>
          <button
            type="button"
            ref={cancelRef}
            className={styles.cancel}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button type="button" className={styles.remove} onClick={onConfirm}>
            Remove
          </button>
        </div>
      </div>
    </div>
  )
} 