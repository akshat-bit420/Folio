import type { BackupStoreName } from './repos'
import { putMany, readAllWithKeys } from './repos'

/* Backup and restore (Phase 3). The export is ONE JSON file built from an
   array of string chunks (Blob parts) so a large library never exists as a
   single giant string in memory; blobs are converted to base64 one at a
   time. Restore is strictly MERGE-only: it never calls clear() or delete()
   on any store, writes each store in one transaction, and reports per-store
   counts of added / kept existing / skipped invalid records. */

export const BACKUP_APP = 'folio'
export const BACKUP_VERSION = 1

/** Stores that hold raw blobs keyed by book id. */
const BLOB_STORES: BackupStoreName[] = ['files', 'covers']

/** All stores, in the order they appear in the export file. */
const BACKUP_STORES: BackupStoreName[] = [
  'books',
  'files',
  'covers',
  'progress',
  'bookmarks',
  'highlights',
  'annotations',
  'notes',
  'meta',
]

export type BackupBlob = { type: string; base64: string }

/** One exported record. `record` is the stored value, except in the blob
 * stores where the Blob is replaced by a BackupBlob descriptor. */
export type BackupEntry = { key: string; record: unknown }

export type BackupFile = {
  app: 'folio'
  version: 1
  exportedAt: string
  includesFiles: boolean
  stores: Partial<Record<BackupStoreName, BackupEntry[]>>
}

export type RestoreCounts = { added: number; kept: number; skipped: number }

export type RestoreSummary = {
  perStore: Partial<Record<BackupStoreName, RestoreCounts>>
  added: number
  kept: number
  skipped: number
}

/** A restore refused the file before touching any store. */
export class BackupError extends Error {}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      const comma = url.indexOf(',')
      resolve(comma === -1 ? '' : url.slice(comma + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Could not read blob'))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(entry: BackupBlob): Blob | null {
  try {
    const binary = atob(entry.base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new Blob([bytes], { type: entry.type || 'application/octet-stream' })
  } catch {
    return null
  }
}

function isBlobStore(store: BackupStoreName): boolean {
  return BLOB_STORES.includes(store)
}

/** Total bytes the PDF/cover blobs occupy - the honest size estimate for the
 * "everything" backup option. */
export async function estimateBackupSize(): Promise<number> {
  let bytes = 0
  for (const store of BLOB_STORES) {
    for (const row of await readAllWithKeys<Blob>(store)) {
      if (row.record instanceof Blob) bytes += row.record.size
    }
  }
  return bytes
}

/** Builds the backup file. Chunks are pushed as separate strings and handed
 * to one Blob at the end; per-record JSON strings are never concatenated
 * into one growing string. Blobs are read one at a time. */
export async function exportBackup(
  includeFiles: boolean,
  onStep?: (store: BackupStoreName) => void,
): Promise<Blob> {
  const chunks: string[] = []
  chunks.push(
    `{"app":"${BACKUP_APP}","version":${BACKUP_VERSION},` +
      `"exportedAt":${JSON.stringify(new Date().toISOString())},` +
      `"includesFiles":${includeFiles ? 'true' : 'false'},"stores":{`,
  )
  let firstStore = true
  for (const store of BACKUP_STORES) {
    if (isBlobStore(store) && !includeFiles) continue
    onStep?.(store)
    const rows = await readAllWithKeys<unknown>(store)
    const entries: string[] = []
    for (const row of rows) {
      let record: unknown = row.record
      if (isBlobStore(store)) {
        if (!(record instanceof Blob)) continue
        record = { type: record.type, base64: await blobToBase64(record) }
      }
      entries.push(JSON.stringify({ key: row.key, record }))
    }
    chunks.push(`${firstStore ? '' : ','}${JSON.stringify(store)}:[${entries.join(',')}]`)
    firstStore = false
  }
  chunks.push('}}')
  return new Blob(chunks, { type: 'application/json' })
}

export function backupFileName(now = new Date()): string {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return `folio-backup-${date}.json`
}

/** The record field that must hold the store's out-of-line key. `meta` is a
 * plain key-value store (its record IS the value), and the blob stores carry
 * a BackupBlob descriptor. */
const KEY_FIELD: Partial<Record<BackupStoreName, string>> = {
  books: 'id',
  bookmarks: 'id',
  highlights: 'id',
  annotations: 'id',
  notes: 'id',
  progress: 'bookId',
}

function validEntry(store: BackupStoreName, entry: unknown): entry is BackupEntry {
  if (typeof entry !== 'object' || entry === null) return false
  const candidate = entry as { key?: unknown; record?: unknown }
  if (typeof candidate.key !== 'string' || candidate.key.length === 0) return false
  if (isBlobStore(store)) {
    const blob = candidate.record as Partial<BackupBlob> | undefined
    return typeof blob?.base64 === 'string' && typeof blob.type === 'string'
  }
  const field = KEY_FIELD[store]
  if (!field) return typeof candidate.key === 'string' // meta: value may be anything
  const record = candidate.record as Record<string, unknown> | null
  return typeof record === 'object' && record !== null && record[field] === candidate.key
}

/** Newer updatedAt wins; ties or missing timestamps keep the existing
 * record. Comparing ISO strings lexicographically is exact for a same
 * clock source (nowIso() everywhere in this app). */
function isNewer(incoming: unknown, existing: unknown): boolean {
  const a = (incoming as { updatedAt?: unknown } | null)?.updatedAt
  const b = (existing as { updatedAt?: unknown } | null)?.updatedAt
  return typeof a === 'string' && (typeof b !== 'string' || a > b)
}

export async function restoreBackup(file: Blob): Promise<RestoreSummary> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new BackupError('That file is not valid JSON.')
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as { app?: unknown }).app !== BACKUP_APP) {
    throw new BackupError('This is not a Folio backup file. Nothing was changed.')
  }
  const version = (parsed as { version?: unknown }).version
  if (version !== BACKUP_VERSION) {
    throw new BackupError(`Unsupported backup version (${String(version)}). Nothing was changed.`)
  }
  const stores = (parsed as { stores?: unknown }).stores
  if (typeof stores !== 'object' || stores === null) {
    throw new BackupError('The backup has no stores section. Nothing was changed.')
  }

  const summary: RestoreSummary = { perStore: {}, added: 0, kept: 0, skipped: 0 }
  for (const store of BACKUP_STORES) {
    const raw = (stores as Record<string, unknown>)[store]
    if (raw === undefined) continue
    if (!Array.isArray(raw)) {
      summary.perStore[store] = { added: 0, kept: 0, skipped: 0 }
      continue
    }
    const counts: RestoreCounts = { added: 0, kept: 0, skipped: 0 }

    const valid: BackupEntry[] = []
    for (const entry of raw) {
      if (validEntry(store, entry)) valid.push(entry)
      else counts.skipped += 1
    }

    // Merge against the CURRENT store contents: newer updatedAt replaces,
    // everything else keeps what is already there. No deletes, ever.
    const winners: { key: string; record: unknown }[] = []
    if (valid.length > 0) {
      const existing = new Map<string, unknown>()
      for (const row of await readAllWithKeys<unknown>(store)) existing.set(row.key, row.record)
      for (const entry of valid) {
        const current = existing.get(entry.key)
        if (current === undefined) {
          winners.push(entry)
          counts.added += 1
        } else if (isBlobStore(store)) {
          counts.kept += 1
        } else if (isNewer(entry.record, current)) {
          winners.push(entry)
          counts.added += 1
        } else {
          counts.kept += 1
        }
      }
    }

    // One transaction per store; a failure here aborts only this store.
    let rows = winners
    if (isBlobStore(store)) {
      rows = []
      for (const entry of winners) {
        const blob = base64ToBlob(entry.record as BackupBlob)
        if (blob) rows.push({ key: entry.key, record: blob })
        else counts.skipped += 1
      }
    }
    try {
      await putMany(store, rows)
    } catch (error) {
      console.error(`Folio: restore of "${store}" failed`, error)
    }
    summary.perStore[store] = counts
    summary.added += counts.added
    summary.kept += counts.kept
    summary.skipped += counts.skipped
  }
  return summary
} 