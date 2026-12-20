import { useEffect, useRef, useState } from 'react'
import { useFolio } from '../app/FolioContext'
import {
  BackupError,
  backupFileName,
  estimateBackupSize,
  exportBackup,
  restoreBackup,
  type RestoreSummary,
} from '../storage/backup'
import styles from './BackupDialog.module.css'

type Phase = 'choose' | 'exporting' | 'exported' | 'restoring' | 'summary'

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Library backup/restore (Phase 3). Two export modes (marks+progress vs
 * everything including PDF blobs); restore validates before writing,
 * merges by id with newer-updatedAt-wins, never deletes, and refreshes
 * the app state through FolioContext.reloadLibrary when it finishes. */
export function BackupDialog({ onClose }: { onClose: () => void }) {
  const { reloadLibrary, showHint } = useFolio()
  const [phase, setPhase] = useState<Phase>('choose')
  const [estimate, setEstimate] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<RestoreSummary | null>(null)
  const [exportedName, setExportedName] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const busy = phase === 'exporting' || phase === 'restoring'

  // Honest size estimate for the "everything" option, computed when the
  // dialog opens; null just means "unknown" until the scan lands.
  useEffect(() => {
    let cancelled = false
    estimateBackupSize()
      .then((bytes) => {
        if (!cancelled) setEstimate(bytes)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const runExport = async (includeFiles: boolean) => {
    setPhase('exporting')
    setError(null)
    try {
      const blob = await exportBackup(includeFiles)
      const name = backupFileName()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      setExportedName(name)
      setPhase('exported')
      showHint('Backup saved')
    } catch (err) {
      console.error('Folio: backup export failed', err)
      setError('The backup could not be created. Nothing was changed.')
      setPhase('choose')
    }
  }

  const runRestore = async (file: File) => {
    setPhase('restoring')
    setError(null)
    try {
      const result = await restoreBackup(file)
      setSummary(result)
      setPhase('summary')
      // The stores changed behind the app's back: reload the library state
      // so shelves, progress and notes reflect the restore immediately.
      reloadLibrary()
      showHint('Restore complete')
    } catch (err) {
      if (err instanceof BackupError) {
        setError(err.message)
      } else {
        console.error('Folio: restore failed', err)
        setError('The restore failed. Nothing was changed.')
      }
      setPhase('choose')
    }
  }

  return (
    <div
      className={styles.overlay}
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        className={styles.card}
        role="dialog"
        aria-label="Backup and restore"
        onClick={(event) => event.stopPropagation()}
      >
        {phase === 'choose' || phase === 'exporting' || phase === 'restoring' ? (
          <>
            <h2 className={styles.title}>Backup</h2>
            <p className={styles.intro}>
              Save a copy of your library to a file, or bring one back.
            </p>
            <button
              type="button"
              className={styles.option}
              disabled={busy}
              onClick={() => void runExport(false)}
            >
              <span className={styles.optionMain}>Notes and progress only</span>
              <span className={styles.sub}>
                Books metadata, highlights, annotations, bookmarks, progress, personal
                notes and your theme. Small file.
              </span>
            </button>
            <button
              type="button"
              className={styles.option}
              disabled={busy}
              onClick={() => void runExport(true)}
            >
              <span className={styles.optionMain}>Everything including PDFs and covers</span>
              <span className={styles.sub}>
                {estimate != null
                  ? `About ${formatBytes(estimate)} of PDFs and covers on top.`
                  : 'Includes every PDF and cover.'}{' '}
                <span className={styles.warn}>Large file - make sure you have the disk space.</span>
              </span>
            </button>
            <button
              type="button"
              className={styles.option}
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <span className={styles.optionMain}>Restore from a backup file</span>
              <span className={styles.sub}>
                Merges into your library - nothing is deleted. Existing entries stay
                unless the file has a newer copy.
              </span>
            </button>
            {phase === 'exporting' ? <p className={styles.intro}>Building the backup...</p> : null}
            {phase === 'restoring' ? <p className={styles.intro}>Restoring...</p> : null}
            {error ? <p className={styles.error}>{error}</p> : null}
          </>
        ) : phase === 'exported' ? (
          <>
            <h2 className={styles.title}>Backup saved</h2>
            <p className={styles.intro}>{exportedName} was downloaded.</p>
            <div className={styles.actions}>
              <button type="button" className={styles.ghost} onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : summary ? (
          <>
            <h2 className={styles.title}>Restore complete</h2>
            <ul className={styles.summaryList}>
              {Object.entries(summary.perStore).map(([store, counts]) =>
                counts && counts.added + counts.kept + counts.skipped > 0 ? (
                  <li key={store}>
                    {store}: <span>{counts.added} added, {counts.kept} kept existing, {counts.skipped} skipped invalid</span>
                  </li>
                ) : null,
              )}
            </ul>
            <p className={styles.totals}>
              {summary.added} added, {summary.kept} kept existing, {summary.skipped} skipped
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.ghost} onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : null}
        <p className={styles.privacy}>Your backup stays on your device. Folio never uploads it.</p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className={styles.hiddenInput}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void runRestore(file)
          }}
        />
      </div>
    </div>
  )
} 