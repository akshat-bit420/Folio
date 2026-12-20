import { useState, type DragEvent } from 'react'
import { useFolio } from '../app/FolioContext'
import { BackupDialog } from '../pages/BackupDialog'
import { EmptyState } from '../components/EmptyState'
import { ProgressBar } from '../components/ProgressBar'
import { BookCard } from '../library/BookCard'
import { CoverArt } from '../library/CoverArt'
import { formatRelativeOpened } from '../utils/time'
import styles from './LibraryPage.module.css'

type ShelfFilter = 'all' | 'reading' | 'unread' | 'finished'

type LibraryPageProps = {
  // The single hidden file input lives at the Shell level (one picker for
  // the header's Add PDF button and this page's empty-state drop tile).
  onPickFile: () => void
}

export function LibraryPage({ onPickFile }: LibraryPageProps) {
  const { books, progressById, coverUrlById, searchQuery, openBook, importPdf } = useFolio()
  const [filter, setFilter] = useState<ShelfFilter>('all')
  const [dragOver, setDragOver] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)

  const shelfOf = (percent: number | undefined): ShelfFilter => {
    if (!percent) return 'unread'
    if (percent >= 100) return 'finished'
    return 'reading'
  }

  const query = searchQuery.trim().toLowerCase()
  const matched = query
    ? books.filter((book) => book.title.toLowerCase().includes(query))
    : books

  const counts: Record<ShelfFilter, number> = { all: books.length, reading: 0, unread: 0, finished: 0 }
  for (const book of books) counts[shelfOf(progressById[book.id]?.percent)] += 1

  const shelf = matched.filter((book) => filter === 'all' || shelfOf(progressById[book.id]?.percent) === filter)
  // "Sorted by recently opened" (the mock's shelf order): most recent first,
  // never-started books keep their import order at the end.
  const sorted = [...shelf].sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))

  const continueBook = [...books]
    .filter((book) => book.lastOpenedAt)
    .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))[0]
  const continueProgress = continueBook ? progressById[continueBook.id] : undefined

  // Drag-and-drop import works anywhere on the Library page — there is no
  // dedicated drop tile on a stocked shelf anymore, so the page itself arms
  // on dragover and a drop feeds the PDF into the same importer the header
  // button uses (FolioContext.importPdf).
  const armDrag = (event: DragEvent) => {
    event.preventDefault()
    setDragOver(true)
  }
  const coolDrag = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false)
  }
  const acceptDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files?.[0]
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      void importPdf(file)
    }
  }
  const dropTile = (
    <button type="button" className={styles.drop} onClick={onPickFile}>
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 10V2.8" />
        <path d="M4.8 6L8 2.8L11.2 6" />
        <path d="M2.6 10.4v2.2a1 1 0 0 0 1 1h8.8a1 1 0 0 0 1-1v-2.2" />
      </svg>
      <span className={styles.dropTitle}>Drop a PDF here</span>
      <span className={styles.dropSub}>or click to browse. It never leaves this device.</span>
    </button>
  )

  // The dialog lives ABOVE the empty/stocked branch switch: a restore into
  // an empty library repopulates the shelf mid-dialog, and the dialog must
  // survive that transition to show its summary.
  const backupDialog = backupOpen ? <BackupDialog onClose={() => setBackupOpen(false)} /> : null

  if (books.length === 0) {
    return (
      <>
        <section
          className={dragOver ? `${styles.wrap} ${styles.wrapDrag}` : styles.wrap}
          onDragOver={armDrag}
          onDragLeave={coolDrag}
          onDrop={acceptDrop}
        >
          <EmptyState
            title="Your library is empty."
            action={{ label: 'Import PDF', onClick: onPickFile }}
          />
          <div className={styles.emptyDrop}>{dropTile}</div>
          {/* Restore must be reachable from an empty library too - it is the
              only way back in after a device change or a wiped database. */}
          <div className={styles.emptyActions}>
            <button
              type="button"
              className={styles.backupBtn}
              onClick={() => setBackupOpen(true)}
              aria-label="Backup and restore"
            >
              Backup
            </button>
          </div>
        </section>
        {backupDialog}
      </>
    )
  }

  return (
    <>
      <section
        className={dragOver ? `${styles.wrap} ${styles.wrapDrag}` : styles.wrap}
        onDragOver={armDrag}
        onDragLeave={coolDrag}
        onDrop={acceptDrop}
      >
      {continueBook && !query ? (
        <div className={styles.continue}>
          <span className={styles.continueCover} aria-hidden="true">
            {coverUrlById[continueBook.id] ? (
              <img className={styles.continueImg} src={coverUrlById[continueBook.id]} alt="" />
            ) : (
              <CoverArt title={continueBook.title} />
            )}
          </span>
          <div className={styles.continueInfo}>
            <p className={styles.kicker}>Continue reading</p>
            <h1 className={styles.continueTitle}>{continueBook.title}</h1>
            <p className={styles.continueSub}>{formatRelativeOpened(continueBook.lastOpenedAt)}</p>
            <div className={styles.continueProgress}>
              <ProgressBar value={continueProgress?.percent ?? 0} />
              <span className={styles.continueMeta}>
                {continueProgress && continueBook.pageCount > 0
                  ? `Page ${continueProgress.lastPdfPage} of ${continueBook.pageCount} · ${continueProgress.percent}%`
                  : 'Not started yet'}
              </span>
            </div>
            <button
              type="button"
              className={styles.resume}
              onClick={() => void openBook(continueBook.id)}
            >
              {continueProgress?.lastPdfPage
                ? `Resume on page ${continueProgress.lastPdfPage}`
                : 'Start reading'}
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.shelfHead}>
        <h2 className={styles.shelfTitle}>Your shelf</h2>
        <div className={styles.filters}>
          {(['all', 'reading', 'unread', 'finished'] as ShelfFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              className={filter === key ? `${styles.filter} ${styles.filterOn}` : styles.filter}
              onClick={() => setFilter(key)}
            >
              {key[0].toUpperCase() + key.slice(1)} {counts[key]}
            </button>
          ))}
        </div>
        <span className={styles.sorted}>Sorted by recently opened</span>
        <button
          type="button"
          className={styles.backupBtn}
          onClick={() => setBackupOpen(true)}
          aria-label="Backup and restore"
        >
          Backup
        </button>
      </div>

      {sorted.length === 0 ? (
        <p className={styles.emptySearch}>
          {query ? 'No books match that title.' : 'No books under this filter.'}
        </p>
      ) : (
        <div className={styles.grid}>
          {sorted.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              progress={progressById[book.id]}
              coverUrl={coverUrlById[book.id]}
              onOpen={() => void openBook(book.id)}
            />
          ))}
        </div>
      )}

      <p className={styles.privacy}>Everything lives on this device. No account, no upload.</p>
      </section>
      {backupDialog}
    </>
  )
} 