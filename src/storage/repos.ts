import type {
  Annotation,
  Book,
  Bookmark,
  Highlight,
  PersonalNote,
  ReadingProgress,
  ThemeId,
} from '../types/models'

/* Local-first IndexedDB storage. One database, one store per record kind.
   Every repo is a thin promise wrapper — no caching layer, no sync. The
   reader and library call these directly (see FolioContext/ReaderScreen). */

const DB_NAME = 'folio'
const DB_VERSION = 1

type StoreName =
  | 'books'
  | 'files'
  | 'covers'
  | 'progress'
  | 'bookmarks'
  | 'highlights'
  | 'annotations'
  | 'notes'
  | 'meta'

const STORES: StoreName[] = [
  'books', 'files', 'covers', 'progress', 'bookmarks',
  'highlights', 'annotations', 'notes', 'meta',
]

// Every store is keyed OUT of line: put(record, record.id) passes the key
// explicitly. A database whose stores were created with an in-line keyPath
// (an older storage layer of this project) rejects that with DataError on
// every put — reads keep working, so the app looks alive while nothing
// saves. openDb() audits the schema it finds and rebuilds such stores once,
// carrying records over re-keyed from the fields below.
const REKEY: Partial<Record<StoreName, (row: unknown) => string | undefined>> = {
  books: rowOf('id'),
  bookmarks: rowOf('id'),
  highlights: rowOf('id'),
  annotations: rowOf('id'),
  notes: rowOf('id'),
  progress: rowOf('bookId'),
  // files/covers hold raw blobs keyed by id — the key is not recoverable
  // from the value, so a rebuild of those two starts empty (re-import).
}

function rowOf(field: string) {
  return (row: unknown) => {
    const value = (row as Record<string, unknown> | null)?.[field]
    return typeof value === 'string' && value ? value : undefined
  }
}

let dbPromise: Promise<IDBDatabase> | null = null

function rawOpen(version: number | undefined, rebuild?: StoreName[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, version)
    request.onblocked = () => {
      console.warn('Folio: schema repair is waiting for another tab to release the book database')
    }
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
      }
      if (!rebuild) return
      const tx = request.transaction
      if (!tx) return
      for (const name of rebuild) {
        if (!db.objectStoreNames.contains(name)) continue
        const carry = REKEY[name]
        const read = tx.objectStore(name).getAll()
        read.onsuccess = () => {
          db.deleteObjectStore(name)
          const fresh = db.createObjectStore(name)
          if (!carry) {
            console.warn(`Folio: rebuilt "${name}" — its old layout could not carry records over`)
            return
          }
          for (const row of read.result as unknown[]) {
            const key = carry(row)
            if (key != null) fresh.put(row, key)
          }
          console.warn(`Folio: rebuilt "${name}" (in-line keys from an older storage layer) — ${read.result.length} record(s) carried over`)
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Stores that are missing or keyed in-line cannot serve this storage layer.
function brokenStores(db: IDBDatabase): StoreName[] {
  const broken: StoreName[] = []
  for (const name of STORES) {
    if (!db.objectStoreNames.contains(name)) {
      broken.push(name)
      continue
    }
    const keyPath = db.transaction(name, 'readonly').objectStore(name).keyPath
    if (keyPath !== null) broken.push(name)
  }
  return broken
}

async function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      let db: IDBDatabase
      try {
        db = await rawOpen(DB_VERSION)
      } catch (err) {
        // A database left at a higher version by another storage layer:
        // open at that version without upgrading, repair from there.
        if ((err as DOMException | undefined)?.name !== 'VersionError') throw err
        db = await rawOpen(undefined)
      }
      const broken = brokenStores(db)
      if (broken.length === 0) return db
      db.close()
      const repaired = await rawOpen(db.version + 1, broken)
      const stillBroken = brokenStores(repaired)
      if (stillBroken.length > 0) {
        throw new Error(`Folio: could not repair store schema for ${stillBroken.join(', ')}`)
      }
      return repaired
    })()
  }
  return dbPromise
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (os: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const request = run(tx.objectStore(store))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function getAll<T>(store: StoreName): Promise<T[]> {
  return withStore<T[]>(store, 'readonly', (os) => os.getAll() as IDBRequest<T[]>)
}

function makeRepo<T extends { id: string }>(store: StoreName) {
  return {
    all: () => getAll<T>(store),
    get: (id: string) => withStore<T | undefined>(store, 'readonly', (os) => os.get(id) as IDBRequest<T | undefined>),
    put: (record: T) => withStore(store, 'readwrite', (os) => os.put(record, record.id)),
    remove: (id: string) => withStore(store, 'readwrite', (os) => os.delete(id)),
  }
}

/** Deletes everything belonging to the given book ids in ONE readwrite
 * transaction across all per-book stores: the book rows, the PDF file
 * blobs, the covers, the progress rows and every highlight, annotation
 * and bookmark. The three mark stores are keyed out of line by their own
 * record id (bookId is only a field, no index), so each is scanned once
 * inside the same transaction and every doomed record is deleted from it —
 * the whole removal commits or aborts as a unit. The notes and meta stores
 * are untouched: personal notes are loose, not tied to a book. Uses only
 * the existing stores — no version bump, no schema change. */
function removeBooks(bookIds: string[]): Promise<void> {
  if (bookIds.length === 0) return Promise.resolve()
  const doomed = new Set(bookIds)
  return openDb().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      ['books', 'files', 'covers', 'progress', 'highlights', 'annotations', 'bookmarks'],
      'readwrite',
    )
    // Books, blobs, covers and progress are keyed by the book id — straight
    // key deletes.
    for (const id of doomed) {
      tx.objectStore('books').delete(id)
      tx.objectStore('files').delete(id)
      tx.objectStore('covers').delete(id)
      tx.objectStore('progress').delete(id)
    }
    for (const name of ['highlights', 'annotations', 'bookmarks'] as const) {
      const os = tx.objectStore(name)
      const scan = os.getAll()
      scan.onsuccess = () => {
        for (const row of scan.result as { id: string; bookId: string }[]) {
          if (doomed.has(row.bookId)) os.delete(row.id)
        }
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export const booksRepo = { ...makeRepo<Book>('books'), removeMany: removeBooks }
export const notesRepo = makeRepo<PersonalNote>('notes')

export const filesRepo = {
  get: (id: string) => withStore<Blob | undefined>('files', 'readonly', (os) => os.get(id) as IDBRequest<Blob | undefined>),
  put: (id: string, blob: Blob) => withStore('files', 'readwrite', (os) => os.put(blob, id)),
  remove: (id: string) => withStore('files', 'readwrite', (os) => os.delete(id)),
}

export const coversRepo = {
  get: (id: string) => withStore<Blob | undefined>('covers', 'readonly', (os) => os.get(id) as IDBRequest<Blob | undefined>),
  put: (id: string, blob: Blob) => withStore('covers', 'readwrite', (os) => os.put(blob, id)),
}

type KeyedRecord = { bookId: string }
function forBook<T extends KeyedRecord>(store: StoreName, bookId: string): Promise<T[]> {
  return getAll<T>(store).then((rows) => rows.filter((row) => row.bookId === bookId))
}

export const highlightsRepo = {
  forBook: (bookId: string) => forBook<Highlight>('highlights', bookId),
  put: (record: Highlight) => withStore('highlights', 'readwrite', (os) => os.put(record, record.id)),
  remove: (id: string) => withStore('highlights', 'readwrite', (os) => os.delete(id)),
}

export const annotationsRepo = {
  forBook: (bookId: string) => forBook<Annotation>('annotations', bookId),
  put: (record: Annotation) => withStore('annotations', 'readwrite', (os) => os.put(record, record.id)),
  remove: (id: string) => withStore('annotations', 'readwrite', (os) => os.delete(id)),
}

export const bookmarksRepo = {
  forBook: (bookId: string) => forBook<Bookmark>('bookmarks', bookId),
  put: (record: Bookmark) => withStore('bookmarks', 'readwrite', (os) => os.put(record, record.id)),
  remove: (id: string) => withStore('bookmarks', 'readwrite', (os) => os.delete(id)),
}

export const progressRepo = {
  all: () => getAll<ReadingProgress>('progress'),
  get: (bookId: string) => withStore<ReadingProgress | undefined>('progress', 'readonly', (os) => os.get(bookId) as IDBRequest<ReadingProgress | undefined>),
  put: (record: ReadingProgress) => withStore('progress', 'readwrite', (os) => os.put(record, record.bookId)),
}

export const metaRepo = {
  getTheme: () => withStore<string | undefined>('meta', 'readonly', (os) => os.get('theme') as IDBRequest<string | undefined>),
  setTheme: (theme: ThemeId) => withStore('meta', 'readwrite', (os) => os.put(theme, 'theme')),
}

/* ------------------------------------------------------------------ */
/* Backup/restore primitives (additive). Same stores, same out-of-line */
/* key discipline; the existing repo methods above are untouched.      */
/* ------------------------------------------------------------------ */

export type BackupStoreName = StoreName

/** Every record of a store, with its explicit out-of-line key. */
export function readAllWithKeys<T>(
  store: StoreName,
): Promise<{ key: string; record: T }[]> {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly')
    const keys = tx.objectStore(store).getAllKeys()
    const rows = tx.objectStore(store).getAll()
    tx.oncomplete = () => {
      resolve(
        (keys.result as IDBValidKey[])
          .map((key, index) => ({ key: String(key), record: (rows.result as T[])[index] }))
          .filter((row) => row.record !== undefined),
      )
    }
    tx.onerror = () => reject(tx.error)
  }))
}

/** Writes records with their explicit out-of-line keys in ONE transaction
 * for the store, so a failure cannot leave half a store written. Never
 * deletes: restore is merge-only and must never call clear()/delete(). */
export function putMany(
  store: StoreName,
  rows: { key: string; record: unknown }[],
): Promise<void> {
  if (rows.length === 0) return Promise.resolve()
  return openDb().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    const os = tx.objectStore(store)
    for (const row of rows) os.put(row.record, row.key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
} 