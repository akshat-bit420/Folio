// App chrome (Phase 1, per the library mock): Folio wordmark, pill nav for
// the app views, a global search box (Ctrl K focuses it), the theme
// popover and the Add PDF button. Rendered on every view except the
// reader, which carries its own island chrome. All colors come from the
// theme tokens, so the same header sits in every theme.
import { useEffect, useRef } from 'react'
import { useFolio } from '../app/FolioContext'
import { ThemePopover } from './ThemePopover'
import { InstallButton } from './InstallButton'
import type { AppView } from '../types/models'
import styles from './AppHeader.module.css'

const NAV: { view: AppView; label: string }[] = [
  { view: 'library', label: 'Library' },
  { view: 'notes', label: 'Notebook' },
  { view: 'activity', label: 'Activity' },
]

type AppHeaderProps = {
  importing: boolean
  onAddPdf: () => void
}

export function AppHeader({ importing, onAddPdf }: AppHeaderProps) {
  const { view, setView, searchQuery, setSearchQuery } = useFolio()
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <header className={styles.bar}>
      <span className={styles.wordmark}>Folio</span>
      <nav className={styles.nav} aria-label="Main">
        {NAV.map((item) => (
          <button
            key={item.view}
            type="button"
            className={view === item.view ? `${styles.pill} ${styles.pillOn}` : styles.pill}
            aria-current={view === item.view ? 'page' : undefined}
            onClick={() => setView(item.view)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className={styles.right}>
        <label className={styles.search}>
          <svg className={styles.searchIcon} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6" />
            <path d="M10.6 10.6L14 14" />
          </svg>
          <input
            ref={searchRef}
            className={styles.searchInput}
            placeholder="Search books and notes"
            value={searchQuery}
            onChange={(event) => {
              if (view !== 'library') setView('library')
              setSearchQuery(event.target.value)
            }}
          />
          <kbd className={styles.kbd}>Ctrl K</kbd>
        </label>
        <InstallButton />
        <ThemePopover />
        <button type="button" className={styles.add} onClick={onAddPdf} disabled={importing}>
          {importing ? 'Importing…' : '+ Add PDF'}
        </button>
      </div>
    </header>
  )
} 