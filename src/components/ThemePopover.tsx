// Theme popover (restored with the library fix round): an icon trigger on
// the right of the app header — a half-filled circle, day/night split —
// opening the list of every ThemeId with the active one marked. Tokens
// only, so it sits correctly in all four themes; closes on outside click
// or Escape, and choosing a theme applies it through FolioContext.
import { useEffect, useRef, useState } from 'react'
import { useFolio } from '../app/FolioContext'
import type { ThemeId } from '../types/models'
import styles from './ThemePopover.module.css'

// Every ThemeId, in the order the theme files layer (kindle owns :root).
const THEMES: { id: ThemeId; label: string }[] = [
  { id: 'kindle', label: 'E-Ink Paper' },
  { id: 'dark', label: 'Midnight' },
  { id: 'lamplight', label: 'Sepia' },
  // { id: 'paper', label: 'Paper White' },
]

export function ThemePopover() {
  const { theme, setTheme } = useFolio()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Change theme"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 1.8A6.2 6.2 0 0 1 8 14.2Z" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open ? (
        <div className={styles.pop} role="listbox" aria-label="Theme">
          {THEMES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="option"
              aria-selected={theme === entry.id}
              className={theme === entry.id ? `${styles.item} ${styles.itemOn}` : styles.item}
              onClick={() => {
                setTheme(entry.id)
                setOpen(false)
              }}
            >
              {entry.label}
              {theme === entry.id ? (
                <span className={styles.mark} aria-hidden="true">
                  ✓
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
} 