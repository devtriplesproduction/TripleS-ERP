'use client'

import { useEffect, useRef, useState } from 'react'
import { Wifi, WifiOff } from 'lucide-react'

export type NetworkBannerMode = 'hidden' | 'offline' | 'reconnected'

export function getNetworkBannerState(
  isOnline: boolean,
  wasOffline: boolean
): NetworkBannerMode {
  if (!isOnline) return 'offline'
  if (wasOffline) return 'reconnected'
  return 'hidden'
}

export function NetworkStatusBanner() {
  const [mode, setMode] = useState<NetworkBannerMode>('hidden')
  const wasOfflineRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      wasOfflineRef.current = true
      setMode('offline')
    }

    const handleOffline = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      wasOfflineRef.current = true
      setMode('offline')
    }

    const handleOnline = () => {
      if (!wasOfflineRef.current) return
      wasOfflineRef.current = false
      setMode('reconnected')
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        setMode('hidden')
      }, 3000)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  if (mode === 'hidden') return null

  const isOffline = mode === 'offline'

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        isOffline
          ? 'mb-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center gap-2'
          : 'mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2'
      }
    >
      {isOffline ? (
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="truncate">
        {isOffline
          ? "You're offline — changes may not save until reconnected."
          : 'Back online — connection restored.'}
      </span>
    </div>
  )
}
