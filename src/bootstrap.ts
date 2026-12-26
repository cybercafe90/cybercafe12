// Start the application immediately. Service-worker maintenance must never
// block the first render: preview deployments and slow mobile networks can
// otherwise leave the user staring at the static shell while registration or
// activation is pending.
function prepareServiceWorkerInBackground(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  void (async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js?revision=3', {
        updateViaCache: 'none',
      })

      // Ask the browser to check for an updated worker without delaying React.
      await registration.update()

      const worker = registration.installing ?? registration.waiting
      if (!worker) return

      await new Promise<void>((resolve) => {
        const finish = () => {
          if (worker.state === 'activated' || worker.state === 'redundant') {
            window.clearTimeout(timeout)
            worker.removeEventListener('statechange', finish)
            resolve()
          }
        }
        const timeout = window.setTimeout(() => {
          worker.removeEventListener('statechange', finish)
          resolve()
        }, 7000)
        worker.addEventListener('statechange', finish)
        finish()
      })
    } catch (error) {
      // PWA maintenance is an enhancement, never a reason to block the site.
      console.warn('PWA background update was unavailable; continuing with the website.', error)
    }
  })()
}

prepareServiceWorkerInBackground()
void import('./main.tsx')
