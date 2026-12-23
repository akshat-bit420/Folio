import { useCallback, useEffect, useState, type DragEvent } from 'react'
import { useFolio } from '../app/FolioContext'
import { BackupDialog } from '../pages/BackupDialog'
import { RemoveDialog } from '../pages/RemoveDialog'
import { EmptyState } from '../components/EmptyState'
import { ProgressBar } from '../components/ProgressBar'
import { BookCard } from '../library/BookCard'
import { CoverArt } from '../library/CoverArt'
import { progressRepo } from '../storage/repos'
import { buildPdfSequence, indexForPdfPage } from '../reader/readingSequence'
import type { Book, ReadingProgress } from '../types/models'
import { formatRelativeOpened, nowIso } from '../utils/time'
import styles from './LibraryPage.module.css'

type ShelfFilter = 'all' | 'reading' | 'unread' | 'finished'

/** A pending removal: the ids to delete plus the titles the confirm dialog
 * shows. Null when no confirm is on screen. */
type RemoveRequest = { ids: string[]; titles: string[] }

type LibraryPageProps = {
  // The single hidden file input lives at the Shell level (one picker for
  // the header's Add PDF button and this page's empty-state drop tile).
  onPickFile: () => void
}

export function LibraryPage({ onPickFile }: LibraryPageProps) {
  const {
    books,
    progressById,
    coverUrlById,
    searchQuery,
    openBook,
    importPdf,
    renameBook,
    removeBooks,
    refreshProgress,
  } = useFolio()
  const [filter, setFilter] = useState<ShelfFilter>('all')
  const [dragOver, setDragOver] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [removeRequest, setRemoveRequest] = useState<RemoveRequest | null>(null)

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

  const exitSelect = useCallback(() => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }, [])

  // Esc leaves select mode — but never while the remove confirm or the
  // backup dialog is up (they handle Esc themselves).
  useEffect(() => {
    if (!selectMode) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !removeRequest && !backupOpen) exitSelect()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectMode, removeRequest, backupOpen, exitSelect])

  const toggleSelect = (bookId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(bookId)) next.delete(bookId)
      else next.add(bookId)
      return next
    })
  }

  const selectAllShown = () => setSelectedIds(new Set(sorted.map((book) => book.id)))

  const requestRemove = (ids: string[]) => {
    const titles = sorted
      .filter((book) => ids.includes(book.id))
      .map((book) => book.title)
    setRemoveRequest({ ids, titles })
  }

  const confirmRemove = async () => {
    if (!removeRequest) return
    await removeBooks(removeRequest.ids)
    setRemoveRequest(null)
    exitSelect()
  }

  const rename = (book: Book, title: string) => void renameBook(book.id, title)

  const markFinished = async (book: Book) => {
    const next: ReadingProgress = {
      bookId: book.id,
      lastPdfPage: book.pageCount,
      // Map the last page through the reader's own sequence instead of
      // assuming the sequence is 1:1 with PDF pages.
      sequenceIndex: indexForPdfPage(buildPdfSequence(book.pageCount), book.pageCount),
      percent: 100,
      updatedAt: nowIso(),
    }
    await progressRepo.put(next)
    refreshProgress(next)
  }

  const markUnread = async (book: Book) => {
    // Reset to the exact state a fresh import starts from (page 1, 0%).
    const next: ReadingProgress = {
      bookId: book.id,
      lastPdfPage: 1,
      sequenceIndex: 0,
      percent: 0,
      updatedAt: nowIso(),
    }
    await progressRepo.put(next)
    refreshProgress(next)
  }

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

  // The dialogs live ABOVE the empty/stocked branch switch: a restore into
  // an empty library repopulates the shelf mid-dialog, and the dialogs must
  // survive that transition.
  const backupDialog = backupOpen ? <BackupDialog onClose={() => setBackupOpen(false)} /> : null
  // "Back up first" hands over to the backup dialog — the remove confirm
  // closes and can be reopened from the book's menu afterwards.
  const removeDialog = removeRequest ? (
    <RemoveDialog
      titles={removeRequest.titles}
      onConfirm={() => void confirmRemove()}
      onCancel={() => setRemoveRequest(null)}
      onBackup={() => {
        setRemoveRequest(null)
        setBackupOpen(true)
      }}
    />
  ) : null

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
        {selectMode ? (
          <div className={styles.selectBar}>
            <span className={styles.selectCount}>{selectedIds.size} selected</span>
            <button type="button" className={styles.barBtn} onClick={selectAllShown}>
              Select all
            </button>
            <button
              type="button"
              className={styles.removeBtn}
              disabled={selectedIds.size === 0}
              onClick={() => requestRemove([...selectedIds])}
            >
              Remove
            </button>
            <button type="button" className={styles.barBtn} onClick={exitSelect}>
              Cancel
            </button>
          </div>
        ) : (
          <>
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
            <button type="button" className={styles.selectBtn} onClick={() => setSelectMode(true)}>
              Select
            </button>
          </>
        )}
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
              onRename={(title) => rename(book, title)}
              onMarkFinished={() => void markFinished(book)}
              onMarkUnread={() => void markUnread(book)}
              onRemove={() => requestRemove([book.id])}
              selectMode={selectMode}
              selected={selectedIds.has(book.id)}
              onToggleSelect={() => toggleSelect(book.id)}
            />
          ))}
        </div>
      )}

      <p className={styles.privacy}>Everything lives on this device. No account, no upload.</p>
      </section>
      {backupDialog}
      {removeDialog}
    </>
  )
} 