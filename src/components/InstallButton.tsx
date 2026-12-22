// The one install affordance: a small header button that appears only
// while the browser offers beforeinstallprompt, prompts exactly once, and
// hides after install or in standalone mode. No popups, no nagging.
import { useEffect, useState } from 'react'
import styles from './InstallButton.module.css'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallButton() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    // Already running as an installed app: never show the button.
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setHidden(true)
      return
    }
    const onPrompt = (event: Event) => {
      // Chrome fires this only when installable; taking it here stops the
      // browser's own mini-infobar so the header button is the sole entry.
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstallEvent(null)
      setHidden(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!installEvent || hidden) return null
  return (
    <button
      type="button"
      className={styles.install}
      onClick={() => {
        const event = installEvent
        setInstallEvent(null)
        void event.prompt()
      }}
    >
      Install app
    </button>
  )
} 