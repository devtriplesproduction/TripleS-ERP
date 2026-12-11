'use client'

import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import {
  PWA_INSTALL_DISMISSED_KEY,
  type BeforeInstallPromptEvent,
  type InstallPromptMode,
  isStandaloneMode,
  isIosSafariUserAgent,
  isInstallDismissed,
  persistInstallDismissed,
  getInitialInstallMode,
  initPwaInstallCapture,
  getDeferredInstallPrompt,
  subscribeDeferredInstallPrompt,
  triggerDeferredInstallPrompt,
} from '@/lib/pwa/install'

export {
  PWA_INSTALL_DISMISSED_KEY,
  type BeforeInstallPromptEvent,
  type InstallPromptMode,
  isStandaloneMode,
  isIosSafariUserAgent,
  isInstallDismissed,
  persistInstallDismissed,
  getInitialInstallMode,
}

export function PwaInstallPrompt() {
  const [mode, setMode] = useState<InstallPromptMode>('hidden')

  useEffect(() => {
    if (typeof window === 'undefined') return

    initPwaInstallCapture()

    const syncMode = (promptEvent: BeforeInstallPromptEvent | null) => {
      const standalone = isStandaloneMode(window)
      const dismissed = isInstallDismissed(window.localStorage)
      const iosSafari = isIosSafariUserAgent(
        window.navigator.userAgent,
        window.navigator.maxTouchPoints || 0
      )

      setMode(
        getInitialInstallMode({
          isStandalone: standalone,
          isDismissed: dismissed,
          isIosSafari: iosSafari,
          hasDeferredPrompt: promptEvent !== null,
        })
      )
    }

    syncMode(getDeferredInstallPrompt())
    const unsubscribe = subscribeDeferredInstallPrompt((promptEvent) => {
      syncMode(promptEvent)
    })

    const handleAppInstalled = () => {
      setMode('hidden')
    }

    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      unsubscribe()
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  if (mode === 'hidden') {
    return null
  }

  const handleDismiss = () => {
    persistInstallDismissed(typeof window !== 'undefined' ? window.localStorage : null)
    setMode('hidden')
  }

  const handleInstallClick = async () => {
    await triggerDeferredInstallPrompt()
    setMode('hidden')
  }

  return (
    <div
      role="region"
      aria-label="Install TripleS ERP"
      className="mb-4 rounded-xl border border-border/70 bg-card/80 backdrop-blur-md px-3.5 py-2.5 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="/icon-192.png"
          alt="TripleS ERP"
          width={28}
          height={28}
          className="h-7 w-7 rounded-md border border-border/60 shrink-0"
        />
        {mode === 'ios' ? (
          <p className="text-xs sm:text-sm text-foreground/90 flex items-center gap-1.5 flex-wrap">
            <span>Install app: tap</span>
            <Share className="h-3.5 w-3.5 inline shrink-0 text-primary" aria-hidden="true" />
            <span>Share → Add to Home Screen</span>
          </p>
        ) : (
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-foreground truncate">
              Install TripleS ERP
            </p>
            <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
              Launch faster from your home screen or desktop
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {mode === 'android' && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background hover:bg-foreground/90 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Install App</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
