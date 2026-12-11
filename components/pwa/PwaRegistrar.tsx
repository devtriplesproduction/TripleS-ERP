'use client'

import { useEffect } from 'react'
import { initPwaInstallCapture } from '@/lib/pwa/install'

/**
 * Initializes shared PWA install capture, registers the service worker in production,
 * and cleans up stale registrations in development so Next.js HMR is never disrupted.
 */
export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    initPwaInstallCapture()

    if (!('serviceWorker' in navigator)) {
      return
    }

    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
        .catch(() => {})
      return
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {})
  }, [])

  return null
}
