import { useEffect, useRef, useState } from 'react'

export const useDiaryPwa = () => {
  const [offlineReady, setOfflineReady] = useState(false)
  const [needRefresh, setNeedRefresh] = useState(false)
  const [updateState, setUpdateState] = useState<'idle' | 'applying' | 'error'>('idle')
  const applyingUpdate = useRef(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    const workers = navigator.serviceWorker
    const lifecycle = new AbortController()
    const { signal } = lifecycle
    workers.addEventListener(
      'controllerchange',
      () => {
        if (applyingUpdate.current) globalThis.location.reload()
      },
      { signal },
    )

    const registerPwa = async () => {
      try {
        const registration = await workers.register(`${import.meta.env.BASE_URL}sw.js`)
        signal.throwIfAborted()

        const checkWaiting = () => {
          if (registration.active && registration.waiting) setNeedRefresh(true)
        }
        const watchInstall = () => {
          registration.installing?.addEventListener('statechange', checkWaiting, { signal })
        }

        registration.addEventListener('updatefound', watchInstall, { signal })
        watchInstall()
        checkWaiting()

        if (registration.active?.state !== 'activated') {
          await workers.ready
          signal.throwIfAborted()
          setOfflineReady(true)
        }
      } catch (error) {
        if (!signal.aborted) console.warn('Не удалось подготовить офлайн-режим.', error)
      }
    }

    void registerPwa()

    return () => lifecycle.abort()
  }, [])

  const applyUpdate = () => {
    applyingUpdate.current = true
    setUpdateState('applying')

    const showError = () => {
      applyingUpdate.current = false
      setUpdateState('error')
    }

    navigator.serviceWorker
      .getRegistration()
      .then((registration) => {
        if (registration?.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' })
          globalThis.setTimeout(showError, 10_000)
        } else {
          globalThis.location.reload()
        }
      })
      .catch(showError)
  }

  return { offlineReady, dismissOfflineReady: () => setOfflineReady(false), needRefresh, updateState, applyUpdate }
}
