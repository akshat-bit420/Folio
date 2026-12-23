import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { importPdfFile } from '../library/importPdf'
import {
  booksRepo,
  coversRepo,
  metaRepo,
  notesRepo,
  progressRepo,
} from '../storage/repos'
import type {
  AppView,
  Book,
  PersonalNote,
  ReadingProgress,
  ThemeId,
} from '../types/models'
import { nowIso } from '../utils/time'
import { diag } from '../utils/diag'
import { requestPersistentStorage } from '../utils/persist'

type FolioContextValue = {
  ready: boolean
  view: AppView
  setView: (view: AppView) => void
  books: Book[]
  progressById: Record<string, ReadingProgress>
  coverUrlById: Record<string, string>
  notes: PersonalNote[]
  searchQuery: string
  setSearchQuery: (query: string) => void
  hint: string | null
  showHint: (message: string) => void
  importError: string | null
  importing: boolean
  importPdf: (file: File) => Promise<void>
  openBook: (bookId: string, targetPage?: number) => Promise<void>
  /** One-shot jump set by openBook(bookId, page); the reader consumes and clears it. */
  readerTargetPage: ReaderTarget | null
  clearReaderTargetPage: () => void
  closeReader: (nextView?: AppView) => void
  activeBookId: string | null
  theme: ThemeId
  setTheme: (theme: ThemeId) => void
  refreshProgress: (progress: ReadingProgress) => void
  touchBookOpened: (bookId: string) => Promise<void>
  /** Persists a new title to the books store and updates state. */
  renameBook: (bookId: string, title: string) => Promise<void>
  /** Deletes the given books (PDF, cover, progress, marks) from storage in
   * one transaction and reloads the library from IndexedDB. */
  removeBooks: (bookIds: string[]) => Promise<void>
  createNote: () => Promise<PersonalNote>
  saveNote: (note: PersonalNote) => Promise<void>
  deleteNote: (id: string) => Promise<void>
  /** Re-reads books/progress/covers/notes from IndexedDB into state. */
  reloadLibrary: () => void
}

const FolioContext = createContext<FolioContextValue | null>(null)

/** Where the reader should land when opened for a specific page (Notebook entry click). */
export type ReaderTarget = { bookId: string; page: number }

export function FolioProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [view, setView] = useState<AppView>('library')
  const [books, setBooks] = useState<Book[]>([])
  const [progressById, setProgressById] = useState<Record<string, ReadingProgress>>({})
  const [coverUrlById, setCoverUrlById] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<PersonalNote[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [activeBookId, setActiveBookId] = useState<string | null>(null)
  const [readerTargetPage, setReaderTargetPage] = useState<ReaderTarget | null>(null)
  const [theme, setThemeState] = useState<ThemeId>('kindle')
  // Bumped by reloadLibrary(): re-runs the library load below so a restore
  // (or any out-of-band storage write) shows up without a page reload.
  const [reloadKey, setReloadKey] = useState(0)

  // Restore the persisted theme once. Any persisted ThemeId — including
  // 'lamplight' — restores cleanly; only an empty/unknown value falls back
  // to the default. (getTheme() returns string | undefined, so the stored
  // value is checked against the ThemeId set instead of being cast.)
  useEffect(() => {
    void metaRepo
      .getTheme()
      .then((stored) => {
        if (stored === 'kindle' || stored === 'dark' || stored === 'lamplight') {
          setThemeState(stored)
        }
      })
      .catch(() => {})
  }, [])

  // Keep <html data-theme> in sync — every theme file and module override
  // keys off this attribute.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next)
    void metaRepo.setTheme(next).catch(() => {})
  }, [])

  useEffect(() => {
    const revoked: string[] = []
    const load = async () => {
      const [nextBooks, progress, nextNotes] = await Promise.all([
        booksRepo.all(),
        progressRepo.all(),
        notesRepo.all(),
      ])
      const progressMap: Record<string, ReadingProgress> = {}
      for (const item of progress) progressMap[item.bookId] = item

      const covers: Record<string, string> = {}
      for (const book of nextBooks) {
        const blob = await coversRepo.get(book.id)
        if (blob) {
          const url = URL.createObjectURL(blob)
          covers[book.id] = url
          revoked.push(url)
        }
      }

      setBooks(nextBooks)
      setProgressById(progressMap)
      setCoverUrlById(covers)
      setNotes(nextNotes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      setReady(true)
    }

    void load()
    return () => {
      for (const url of revoked) URL.revokeObjectURL(url)
    }
  }, [reloadKey])

  /** Reloads books, progress, covers and notes from IndexedDB into state
   * (also revokes the previous covers' object URLs via the effect cleanup). */
  const reloadLibrary = useCallback(() => setReloadKey((key) => key + 1), [])

  const showHint = useCallback((message: string) => {
    diag('hint', message)
    setHint(message)
    window.setTimeout(() => setHint((current) => (current === message ? null : current)), 2400)
  }, [])

  const importPdf = useCallback(
    async (file: File) => {
      setImportError(null)
      setImporting(true)
      try {
        const book = await importPdfFile(file)
        const cover = await coversRepo.get(book.id)
        setBooks((current) => [book, ...current.filter((item) => item.id !== book.id)])
        const progress = await progressRepo.get(book.id)
        if (progress) {
          setProgressById((current) => ({ ...current, [book.id]: progress }))
        }
        if (cover) {
          const url = URL.createObjectURL(cover)
          setCoverUrlById((current) => {
            if (current[book.id]) URL.revokeObjectURL(current[book.id])
            return { ...current, [book.id]: url }
          })
        }
        showHint('Added to your library')
        // First successful import: ask the browser once to persist storage
        // (no UI, best effort). Subsequent imports are no-ops.
        void requestPersistentStorage()
      } catch (error) {
        console.error(error)
        setImportError("Couldn't open that PDF.")
        showHint("Couldn't open that PDF.")
      } finally {
        setImporting(false)
      }
    },
    [showHint],
  )

  const touchBookOpened = useCallback(async (bookId: string) => {
    const book = await booksRepo.get(bookId)
    if (!book) return
    const next = { ...book, lastOpenedAt: nowIso() }
    await booksRepo.put(next)
    setBooks((current) => current.map((item) => (item.id === bookId ? next : item)))
  }, [])

  const renameBook = useCallback(async (bookId: string, title: string) => {
    const book = await booksRepo.get(bookId)
    if (!book) return
    const next = { ...book, title }
    await booksRepo.put(next)
    setBooks((current) => current.map((item) => (item.id === bookId ? next : item)))
  }, [])

  const removeBooks = useCallback(
    async (bookIds: string[]) => {
      if (bookIds.length === 0) return
      await booksRepo.removeMany(bookIds)
      // Free the removed books' cover object URLs right away (the reload
      // below revokes the rest of the old batch through the effect cleanup;
      // revoking twice is a no-op).
      setCoverUrlById((current) => {
        for (const id of bookIds) {
          if (current[id]) URL.revokeObjectURL(current[id])
        }
        return current
      })
      reloadLibrary()
      showHint(bookIds.length === 1 ? 'Removed from your library' : `Removed ${bookIds.length} books`)
    },
    [reloadLibrary, showHint],
  )

  const openBook = useCallback(
    async (bookId: string, targetPage?: number) => {
      setActiveBookId(bookId)
      setReaderTargetPage(targetPage ? { bookId, page: targetPage } : null)
      setView('reader')
      await touchBookOpened(bookId)
    },
    [touchBookOpened],
  )

  const clearReaderTargetPage = useCallback(() => setReaderTargetPage(null), [])

  const closeReader = useCallback((nextView: AppView = 'library') => {
    setActiveBookId(null)
    setView(nextView)
  }, [])

  const refreshProgress = useCallback((progress: ReadingProgress) => {
    setProgressById((current) => ({ ...current, [progress.bookId]: progress }))
  }, [])

  const createNote = useCallback(async () => {
    const stamp = nowIso()
    const note: PersonalNote = {
      id: crypto.randomUUID(),
      title: 'Untitled',
      content: '',
      createdAt: stamp,
      updatedAt: stamp,
    }
    await notesRepo.put(note)
    setNotes((current) => [note, ...current])
    return note
  }, [])

  const saveNote = useCallback(async (note: PersonalNote) => {
    const next = { ...note, updatedAt: nowIso() }
    await notesRepo.put(next)
    setNotes((current) =>
      [next, ...current.filter((item) => item.id !== next.id)].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    )
  }, [])

  const deleteNote = useCallback(async (id: string) => {
    await notesRepo.remove(id)
    setNotes((current) => current.filter((item) => item.id !== id))
  }, [])

  const value = useMemo(
    () => ({
      ready,
      view,
      setView,
      books,
      progressById,
      coverUrlById,
      notes,
      searchQuery,
      setSearchQuery,
      hint,
      showHint,
      importError,
      importing,
      importPdf,
      openBook,
      readerTargetPage,
      clearReaderTargetPage,
      closeReader,
      activeBookId,
      theme,
      setTheme,
      refreshProgress,
      touchBookOpened,
      renameBook,
      removeBooks,
      createNote,
      saveNote,
      deleteNote,
      reloadLibrary,
    }),
    [
      ready,
      view,
      books,
      progressById,
      coverUrlById,
      notes,
      searchQuery,
      hint,
      showHint,
      importError,
      importing,
      importPdf,
      openBook,
      readerTargetPage,
      clearReaderTargetPage,
      closeReader,
      activeBookId,
      theme,
      setTheme,
      refreshProgress,
      touchBookOpened,
      renameBook,
      removeBooks,
      createNote,
      saveNote,
      deleteNote,
      reloadLibrary,
    ],
  )

  return <FolioContext.Provider value={value}>{children}</FolioContext.Provider>
}

export function useFolio() {
  const value = useContext(FolioContext)
  if (!value) throw new Error('useFolio must be used within FolioProvider')
  return value
} 