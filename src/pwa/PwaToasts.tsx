// PWA update flow (prompt registerType): an "Update available" toast with
// Reload / Later, and a one-time "Ready to work offline" toast. The
// service worker never swaps the running app in silently; the reload is
// always the user's decision.
import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import styles from './PwaToasts.module.css'

// Remembers that the offline toast has shown once, so it never shows again.
const OFFLINE_TOAST_SEEN = 'folio.offlineToast'

export function PwaToasts() {
  const [updateVisible, setUpdateVisible] = useState(false)
  const [offlineVisible, setOfflineVisible] = useState(false)
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Update checks: on app start (registration itself), every 60 minutes
    // while open, and whenever the tab becomes visible again.
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      window.setInterval(() => {
        void registration.update().catch(() => {})
      }, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => {})
        }
      })
    },
  })

  useEffect(() => {
    if (!needRefresh) return
    setUpdateVisible(true)
  }, [needRefresh])

  // First successful precache: show the offline toast once, then remember.
  useEffect(() => {
    if (!offlineReady) return
    setOfflineReady(false)
    if (window.localStorage.getItem(OFFLINE_TOAST_SEEN) === '1') return
    window.localStorage.setItem(OFFLINE_TOAST_SEEN, '1')
    setOfflineVisible(true)
    window.setTimeout(() => setOfflineVisible(false), 8000)
  }, [offlineReady, setOfflineReady])

  const reloadForUpdate = () => {
    // Reading progress is written immediately (one IndexedDB put per page
    // turn, no debounce), so the short grace only lets an in-flight
    // transaction commit before the reload. Never automatic.
    setUpdateVisible(false)
    window.setTimeout(() => updateServiceWorker(true), 150)
  }

  return (
    <>
      {updateVisible ? (
        <div className={styles.toast} role="status">
          <p className={styles.text}>Update available</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={reloadForUpdate}
            >
              Reload
            </button>
            <button
              type="button"
              className={styles.later}
              onClick={() => setNeedRefresh(false)}
            >
              Later
            </button>
          </div>
        </div>
      ) : null}
      {offlineVisible ? (
        <div className={styles.toast} role="status">
          <p className={styles.text}>Ready to work offline</p>
          <button
            type="button"
            className={styles.close}
            aria-label="Dismiss"
            onClick={() => setOfflineVisible(false)}
          >
            x
          </button>
        </div>
      ) : null}
    </>
  )
} 