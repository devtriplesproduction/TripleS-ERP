export const PWA_INSTALL_DISMISSED_KEY = 'triples-pwa-install-dismissed-v1'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallPromptMode = 'hidden' | 'android' | 'ios'
export type MobilePlatformOS = 'android' | 'ios' | null

export function isStandaloneMode(
  win?: Pick<Window, 'matchMedia' | 'navigator'> | null
): boolean {
  if (!win) return false
  try {
    if (win.matchMedia?.('(display-mode: standalone)')?.matches) {
      return true
    }
    const nav = win.navigator as (Navigator & { standalone?: boolean }) | undefined
    return nav?.standalone === true
  } catch {
    return false
  }
}

export function isIosDeviceUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  if (!userAgent) return false
  if (/Android/i.test(userAgent)) return false

  return (
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
  )
}

export function isIosSafariUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  if (!isIosDeviceUserAgent(userAgent, maxTouchPoints)) return false

  // Exclude non-Safari iOS browsers where Apple does not support Add to Home Screen
  if (/(CriOS|FxiOS|OPiOS|EdgiOS|DuckDuckGo|YaBrowser|GSA)/i.test(userAgent)) {
    return false
  }

  return /\bSafari\//i.test(userAgent)
}

export function detectMobileOS(userAgent: string, maxTouchPoints = 0): MobilePlatformOS {
  if (!userAgent) return null
  if (/Android/i.test(userAgent)) return 'android'
  if (isIosDeviceUserAgent(userAgent, maxTouchPoints)) return 'ios'
  return null
}

export function isInstallDismissed(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  if (!storage) return false
  try {
    return storage.getItem(PWA_INSTALL_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function persistInstallDismissed(
  storage?: Pick<Storage, 'setItem'> | null
): void {
  if (!storage) return
  try {
    storage.setItem(PWA_INSTALL_DISMISSED_KEY, '1')
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function getInitialInstallMode(params: {
  isStandalone: boolean
  isDismissed: boolean
  isIosSafari: boolean
  hasDeferredPrompt: boolean
}): InstallPromptMode {
  if (params.isStandalone || params.isDismissed) return 'hidden'
  if (params.hasDeferredPrompt) return 'android'
  if (params.isIosSafari) return 'ios'
  return 'hidden'
}

export const DEFAULT_ANDROID_APK_URL = '/downloads/TripleS_ERP.apk'

export function getConfiguredAndroidApkUrl(
  rawUrl: string | undefined = process.env.NEXT_PUBLIC_ANDROID_APK_URL
): string {
  const trimmed = rawUrl?.trim()
  if (
    trimmed &&
    !/TripleS\.ERP\.apk/i.test(trimmed) &&
    (trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('/'))
  ) {
    return trimmed
  }
  return DEFAULT_ANDROID_APK_URL
}

type PromptSubscriber = (prompt: BeforeInstallPromptEvent | null) => void

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null
let captureInitialized = false
const subscribers = new Set<PromptSubscriber>()

function notifySubscribers(): void {
  for (const listener of subscribers) {
    listener(sharedDeferredPrompt)
  }
}

/**
 * Registers singleton window listeners for PWA installability so both the top
 * install banner and the Settings Mobile App card share the captured prompt.
 */
export function initPwaInstallCapture(): void {
  if (typeof window === 'undefined' || captureInitialized) return
  captureInitialized = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    sharedDeferredPrompt = event as BeforeInstallPromptEvent
    notifySubscribers()
  })

  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null
    notifySubscribers()
  })
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return sharedDeferredPrompt
}

export function clearDeferredInstallPrompt(): void {
  sharedDeferredPrompt = null
  notifySubscribers()
}

export function subscribeDeferredInstallPrompt(listener: PromptSubscriber): () => void {
  subscribers.add(listener)
  listener(sharedDeferredPrompt)
  return () => {
    subscribers.delete(listener)
  }
}

export async function triggerDeferredInstallPrompt(): Promise<
  'accepted' | 'dismissed' | 'unavailable'
> {
  const promptEvent = sharedDeferredPrompt
  if (!promptEvent) return 'unavailable'

  try {
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    return choice.outcome
  } catch {
    return 'dismissed'
  } finally {
    sharedDeferredPrompt = null
    notifySubscribers()
  }
}
