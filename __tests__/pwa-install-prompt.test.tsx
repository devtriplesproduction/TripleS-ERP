import { describe, it, expect, afterEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  PWA_INSTALL_DISMISSED_KEY,
  isStandaloneMode,
  isIosSafariUserAgent,
  isInstallDismissed,
  persistInstallDismissed,
  getInitialInstallMode,
} from '@/components/pwa/PwaInstallPrompt'
import {
  DEFAULT_ANDROID_APK_URL,
  detectMobileOS,
  getConfiguredAndroidApkUrl,
  isIosDeviceUserAgent,
} from '@/lib/pwa/install'
import { MobileAppDownloadButtons } from '@/components/settings/MobileAppDownloadButtons'
import { getNetworkBannerState } from '@/components/pwa/NetworkStatusBanner'
import {
  SETTINGS_TABS,
  SettingsShell,
  resolveInitialSettingsTab,
} from '@/components/settings/SettingsShell'

describe('PWA Install Prompt helpers', () => {
  describe('isStandaloneMode', () => {
    it('returns true when display-mode standalone media query matches', () => {
      const mockWin = {
        matchMedia: (query: string) =>
          ({ matches: query === '(display-mode: standalone)' }) as MediaQueryList,
        navigator: {} as Navigator,
      }
      expect(isStandaloneMode(mockWin)).toBe(true)
    })

    it('returns true when iOS navigator.standalone is true', () => {
      const mockWin = {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
        navigator: { standalone: true } as unknown as Navigator,
      }
      expect(isStandaloneMode(mockWin)).toBe(true)
    })

    it('returns false when running in a regular browser tab', () => {
      const mockWin = {
        matchMedia: () => ({ matches: false }) as MediaQueryList,
        navigator: { standalone: false } as unknown as Navigator,
      }
      expect(isStandaloneMode(mockWin)).toBe(false)
      expect(isStandaloneMode(undefined)).toBe(false)
    })
  })

  describe('isIosSafariUserAgent', () => {
    it('detects iPhone Safari', () => {
      const ua =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
      expect(isIosSafariUserAgent(ua, 5)).toBe(true)
    })

    it('detects iPadOS Safari (Macintosh UA with touch points)', () => {
      const ua =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
      expect(isIosSafariUserAgent(ua, 5)).toBe(true)
      expect(isIosSafariUserAgent(ua, 0)).toBe(false)
    })

    it('excludes iOS Chrome (CriOS) and iOS Firefox (FxiOS)', () => {
      const criosUa =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1'
      const fxiosUa =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15'
      expect(isIosSafariUserAgent(criosUa, 5)).toBe(false)
      expect(isIosSafariUserAgent(fxiosUa, 5)).toBe(false)
    })

    it('excludes Android Chrome and desktop browsers', () => {
      const androidUa =
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
      const desktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
      expect(isIosSafariUserAgent(androidUa, 5)).toBe(false)
      expect(isIosSafariUserAgent(desktopUa, 0)).toBe(false)
    })
  })

  describe('dismiss persistence', () => {
    it('persists and reads dismissal from storage', () => {
      const store = new Map<string, string>()
      const mockStorage = {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value)
        },
      }

      expect(isInstallDismissed(mockStorage)).toBe(false)
      persistInstallDismissed(mockStorage)
      expect(store.get(PWA_INSTALL_DISMISSED_KEY)).toBe('1')
      expect(isInstallDismissed(mockStorage)).toBe(true)
    })
  })

  describe('getInitialInstallMode', () => {
    it('returns hidden when standalone or dismissed', () => {
      expect(
        getInitialInstallMode({
          isStandalone: true,
          isDismissed: false,
          isIosSafari: true,
          hasDeferredPrompt: true,
        })
      ).toBe('hidden')

      expect(
        getInitialInstallMode({
          isStandalone: false,
          isDismissed: true,
          isIosSafari: false,
          hasDeferredPrompt: true,
        })
      ).toBe('hidden')
    })

    it('returns android when beforeinstallprompt is available and ios when on iOS Safari', () => {
      expect(
        getInitialInstallMode({
          isStandalone: false,
          isDismissed: false,
          isIosSafari: false,
          hasDeferredPrompt: true,
        })
      ).toBe('android')

      expect(
        getInitialInstallMode({
          isStandalone: false,
          isDismissed: false,
          isIosSafari: true,
          hasDeferredPrompt: false,
        })
      ).toBe('ios')

      expect(
        getInitialInstallMode({
          isStandalone: false,
          isDismissed: false,
          isIosSafari: false,
          hasDeferredPrompt: false,
        })
      ).toBe('hidden')
    })
  })

  describe('Mobile platform & APK download helpers', () => {
    const originalApkEnv = process.env.NEXT_PUBLIC_ANDROID_APK_URL

    afterEach(() => {
      if (originalApkEnv === undefined) {
        delete process.env.NEXT_PUBLIC_ANDROID_APK_URL
      } else {
        process.env.NEXT_PUBLIC_ANDROID_APK_URL = originalApkEnv
      }
    })

    it('detects Android, iPhone/iPad (even in Chrome iOS), and desktop cleanly', () => {
      const androidUa =
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36'
      const iosChromeUa =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/125.0.0.0 Mobile/15E148 Safari/604.1'
      const ipadUa =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
      const desktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'

      expect(detectMobileOS(androidUa, 5)).toBe('android')
      expect(detectMobileOS(iosChromeUa, 5)).toBe('ios')
      expect(isIosDeviceUserAgent(iosChromeUa, 5)).toBe(true)
      expect(detectMobileOS(ipadUa, 5)).toBe('ios')
      expect(detectMobileOS(desktopUa, 0)).toBeNull()
    })

    it('falls back to local TripleS_ERP.apk and rejects broken TripleS.ERP.apk or unsafe URL schemes', () => {
      expect(getConfiguredAndroidApkUrl(undefined)).toBe(DEFAULT_ANDROID_APK_URL)
      expect(getConfiguredAndroidApkUrl('')).toBe(DEFAULT_ANDROID_APK_URL)
      expect(getConfiguredAndroidApkUrl('javascript:alert(1)')).toBe(DEFAULT_ANDROID_APK_URL)
      expect(
        getConfiguredAndroidApkUrl(
          'https://github.com/devtriplesproduction/TripleS-ERP/releases/latest/download/TripleS.ERP.apk'
        )
      ).toBe(DEFAULT_ANDROID_APK_URL)
      expect(
        getConfiguredAndroidApkUrl('https://github.com/org/repo/releases/latest/download/app.apk')
      ).toBe('https://github.com/org/repo/releases/latest/download/app.apk')
      expect(getConfiguredAndroidApkUrl('/downloads/TripleS_ERP.apk')).toBe(
        '/downloads/TripleS_ERP.apk'
      )
    })

    it('renders default Android APK download link, iOS button, and de-cluttered footer in Settings card', () => {
      delete process.env.NEXT_PUBLIC_ANDROID_APK_URL
      const html = renderToStaticMarkup(<MobileAppDownloadButtons />)
      expect(html).toContain('Download for Android (.apk)')
      expect(html).toContain('href="/downloads/TripleS_ERP.apk"')
      expect(html).toContain('download="TripleS_ERP.apk"')
      expect(html).toContain('Android Installer (.apk) • 1.2 MB')
      expect(html).toContain('Install for iOS (iPhone / iPad)')
      expect(html).toContain('Safari Web App • Add to Home Screen')
      expect(html).toContain('Copy APK Link')
      expect(html).toContain('Install Guide')
      expect(html).not.toContain('Install Instructions / Troubleshooting')
      expect(html).not.toContain('Apple blocks .apk files — open in Safari')
    })

    it('overrides APK link when NEXT_PUBLIC_ANDROID_APK_URL is explicitly set', () => {
      process.env.NEXT_PUBLIC_ANDROID_APK_URL =
        'https://github.com/devtriplesproduction/triples-erp/releases/latest/download/TripleS-ERP.apk'
      const html = renderToStaticMarkup(<MobileAppDownloadButtons />)
      expect(html).toContain('Download for Android (.apk)')
      expect(html).toContain(
        'href="https://github.com/devtriplesproduction/triples-erp/releases/latest/download/TripleS-ERP.apk"'
      )
      expect(html).toContain('download="TripleS_ERP.apk"')
    })
  })

  describe('SettingsShell tabs & ?google= routing', () => {
    it('exposes all 4 Settings tabs and defaults to profile', () => {
      expect(SETTINGS_TABS.map((t) => t.label)).toEqual([
        'Profile & Security',
        'Apps & Downloads',
        'Appearance',
        'Integrations',
      ])
      expect(resolveInitialSettingsTab(undefined, undefined)).toBe('profile')
      expect(resolveInitialSettingsTab('apps', undefined)).toBe('apps')
      expect(resolveInitialSettingsTab('appearance', undefined)).toBe('appearance')
      expect(resolveInitialSettingsTab('unknown', undefined)).toBe('profile')
    })

    it('auto-switches to integrations tab when ?google= query param is present', () => {
      expect(resolveInitialSettingsTab(undefined, 'connected')).toBe('integrations')
      expect(resolveInitialSettingsTab('profile', 'cancelled')).toBe('integrations')
      expect(resolveInitialSettingsTab('apps', 'error')).toBe('integrations')
    })

    it('renders all 4 tab triggers and active tab content in SettingsShell', () => {
      const html = renderToStaticMarkup(
        <SettingsShell
          initialTab="apps"
          profileContent={<div>Profile Panel</div>}
          appsContent={
            <div className="grid grid-cols-1 md:grid-cols-2">
              <div className="order-2 md:order-1">Time Tracker</div>
              <div className="order-first md:order-2">TripleS ERP Mobile App</div>
            </div>
          }
          appearanceContent={<div>Appearance Panel</div>}
          integrationsContent={<div>Integrations Panel</div>}
        />
      )

      expect(html).toContain('Profile &amp; Security')
      expect(html).toContain('Apps &amp; Downloads')
      expect(html).toContain('Appearance')
      expect(html).toContain('Integrations')
      expect(html).toContain('TripleS ERP Mobile App')
      expect(html).toContain('order-first md:order-2')
      expect(html).toContain('order-2 md:order-1')
    })

    it('renders integrations content immediately when initialTab is integrations (?google=connected)', () => {
      const html = renderToStaticMarkup(
        <SettingsShell
          initialTab={resolveInitialSettingsTab(undefined, 'connected')}
          profileContent={<div>Profile Panel</div>}
          appsContent={<div>Apps Panel</div>}
          appearanceContent={<div>Appearance Panel</div>}
          integrationsContent={<div>Google Calendar &amp; Meet</div>}
        />
      )

      expect(html).toContain('Google Calendar &amp; Meet')
    })
  })

  describe('NetworkStatusBanner state helper', () => {
    it('returns offline when disconnected, reconnected when restored, and hidden otherwise', () => {
      expect(getNetworkBannerState(false, false)).toBe('offline')
      expect(getNetworkBannerState(false, true)).toBe('offline')
      expect(getNetworkBannerState(true, true)).toBe('reconnected')
      expect(getNetworkBannerState(true, false)).toBe('hidden')
    })
  })
})
