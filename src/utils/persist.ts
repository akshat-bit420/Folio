// Asks the browser to persist storage once, after the first successful
// book import, so eviction cannot drop an imported library. Fire and
// forget: no UI, failures ignored by design.
let attempted = false

export async function requestPersistentStorage(): Promise<void> {
  if (attempted) return
  attempted = true
  try {
    if (!navigator.storage?.persist) return
    if (await navigator.storage.persisted()) return
    await navigator.storage.persist()
  } catch {
    // Persistence is best effort; the library works without it.
  }
} 