'use client'

import * as React from 'react'
import {
  ACCENT_STORAGE_KEY,
  ACCENT_UPDATED_EVENT,
  DEFAULT_ACCENT_ID,
  applyAccentToElement,
  normalizeAccentPreference,
} from '@/lib/theme/accent-colors'

interface AccentColorContextValue {
  /** Active persisted/selected accent preference (`'default'`, preset id, or `#RRGGBB`) */
  accent: string
  /** Whether the document is currently rendered in dark mode */
  isDark: boolean
  /** Update the accent color locally (instant preview + optional localStorage persistence) */
  setAccent: (nextAccent: string, options?: { persistLocal?: boolean; broadcast?: boolean }) => void
  /** Temporarily preview an accent on the document without overwriting localStorage */
  previewAccent: (nextAccent: string | null) => void
  /** Re-sync from a database-loaded value (e.g. on ERP shell mount) */
  syncFromServer: (serverAccent: string) => void
}

const AccentColorContext = React.createContext<AccentColorContextValue | null>(null)

function readInitialDarkMode(): boolean {
  if (typeof document === 'undefined') return true
  const root = document.documentElement
  if (root.classList.contains('dark')) return true
  if (root.classList.contains('light')) return false
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  }
  return true
}

function readLocalAccent(): string {
  if (typeof window === 'undefined') return DEFAULT_ACCENT_ID
  try {
    return normalizeAccentPreference(window.localStorage.getItem(ACCENT_STORAGE_KEY))
  } catch {
    return DEFAULT_ACCENT_ID
  }
}

function writeLocalAccent(value: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ACCENT_STORAGE_KEY, normalizeAccentPreference(value))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function AccentColorProvider({ children }: { children: React.ReactNode }) {
  const [accent, setAccentState] = React.useState<string>(DEFAULT_ACCENT_ID)
  const [previewOverride, setPreviewOverride] = React.useState<string | null>(null)
  const [isDark, setIsDark] = React.useState<boolean>(true)
  const [hydrated, setHydrated] = React.useState(false)

  // Hydrate initial accent & dark mode state from DOM/localStorage
  React.useEffect(() => {
    const initialAccent = readLocalAccent()
    const initialDark = readInitialDarkMode()
    setAccentState(initialAccent)
    setIsDark(initialDark)
    applyAccentToElement(document.documentElement, initialAccent, initialDark)
    setHydrated(true)
  }, [])

  // Observe `html.class` changes so accent tokens re-compute seamlessly on dark/light switch
  React.useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement

    const updateMode = () => {
      setIsDark(readInitialDarkMode())
    }

    const observer = new MutationObserver(updateMode)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })

    return () => observer.disconnect()
  }, [])

  // Re-apply CSS variables whenever effective accent or mode changes
  React.useEffect(() => {
    if (!hydrated || typeof document === 'undefined') return
    const effective = previewOverride ?? accent
    applyAccentToElement(document.documentElement, effective, isDark)
  }, [accent, previewOverride, isDark, hydrated])

  // Listen for cross-tab storage updates and custom same-tab update events
  React.useEffect(() => {
    if (typeof window === 'undefined') return

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== ACCENT_STORAGE_KEY) return
      const next = normalizeAccentPreference(event.newValue)
      setPreviewOverride(null)
      setAccentState(next)
      applyAccentToElement(document.documentElement, next, readInitialDarkMode())
    }

    const handleCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ accent?: string }>).detail
      const next = normalizeAccentPreference(detail?.accent ?? readLocalAccent())
      setPreviewOverride(null)
      setAccentState(next)
      applyAccentToElement(document.documentElement, next, readInitialDarkMode())
    }

    window.addEventListener('storage', handleStorage)
    window.addEventListener(ACCENT_UPDATED_EVENT, handleCustomEvent)

    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener(ACCENT_UPDATED_EVENT, handleCustomEvent)
    }
  }, [])

  const setAccent = React.useCallback(
    (nextAccent: string, options?: { persistLocal?: boolean; broadcast?: boolean }) => {
      const normalized = normalizeAccentPreference(nextAccent)
      const persistLocal = options?.persistLocal ?? true
      const broadcast = options?.broadcast ?? true

      setPreviewOverride(null)
      setAccentState(normalized)

      if (typeof document !== 'undefined') {
        applyAccentToElement(document.documentElement, normalized, readInitialDarkMode())
      }

      if (persistLocal) {
        writeLocalAccent(normalized)
      }

      if (broadcast && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(ACCENT_UPDATED_EVENT, { detail: { accent: normalized } })
        )
      }
    },
    []
  )

  const previewAccent = React.useCallback(
    (nextAccent: string | null) => {
      if (nextAccent === null) {
        setPreviewOverride(null)
        if (typeof document !== 'undefined') {
          applyAccentToElement(document.documentElement, accent, readInitialDarkMode())
        }
        return
      }
      const normalized = normalizeAccentPreference(nextAccent)
      setPreviewOverride(normalized)
      if (typeof document !== 'undefined') {
        applyAccentToElement(document.documentElement, normalized, readInitialDarkMode())
      }
    },
    [accent]
  )

  const syncFromServer = React.useCallback((serverAccent: string) => {
    const normalized = normalizeAccentPreference(serverAccent)
    setPreviewOverride(null)
    setAccentState(normalized)
    writeLocalAccent(normalized)
    if (typeof document !== 'undefined') {
      applyAccentToElement(document.documentElement, normalized, readInitialDarkMode())
    }
  }, [])

  const value = React.useMemo<AccentColorContextValue>(
    () => ({
      accent,
      isDark,
      setAccent,
      previewAccent,
      syncFromServer,
    }),
    [accent, isDark, setAccent, previewAccent, syncFromServer]
  )

  return <AccentColorContext.Provider value={value}>{children}</AccentColorContext.Provider>
}

export function useAccentColor(): AccentColorContextValue {
  const ctx = React.useContext(AccentColorContext)
  if (!ctx) {
    return {
      accent: DEFAULT_ACCENT_ID,
      isDark: true,
      setAccent: () => {},
      previewAccent: () => {},
      syncFromServer: () => {},
    }
  }
  return ctx
}

/**
 * Lightweight client bridge mounted inside `app/(erp)/layout.tsx` to hydrate
 * the user's DB-saved accent color across browsers and devices.
 */
export function AccentColorSync({ initialAccent }: { initialAccent: string | null }) {
  const { syncFromServer } = useAccentColor()
  const syncedRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!initialAccent) return
    const normalized = normalizeAccentPreference(initialAccent)
    if (syncedRef.current === normalized) return
    syncedRef.current = normalized
    syncFromServer(normalized)
  }, [initialAccent, syncFromServer])

  return null
}
