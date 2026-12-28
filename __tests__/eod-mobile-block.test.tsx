import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { isMobileSubmissionDevice } from '@/lib/utils/device-parser'
import { EODSubmissionForm, detectClientMobileHardware } from '@/components/eod/EODSubmissionForm'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({}),
}))

describe('EOD Mobile Submission Block', () => {
  it('blocks iPhone Safari, Android Chrome, and Android TWA/APK requests', () => {
    const iphoneRes = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      })
    )
    expect(iphoneRes.blocked).toBe(true)

    const androidRes = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        'sec-ch-ua-mobile': '?1',
        'sec-ch-ua-platform': '"Android"',
      })
    )
    expect(androidRes.blocked).toBe(true)

    const twaRes = isMobileSubmissionDevice(
      new Headers({
        'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36',
        'x-requested-with': 'com.triples.erp',
      })
    )
    expect(twaRes.blocked).toBe(true)
  })

  it('blocks mobile browsers using Request Desktop Site via Client Hints', () => {
    const desktopSiteAndroid = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Android"',
      })
    )
    expect(desktopSiteAndroid.blocked).toBe(true)

    const desktopSiteIos = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        'sec-ch-ua-platform': '"iOS"',
      })
    )
    expect(desktopSiteIos.blocked).toBe(true)
  })

  it('allows Windows 11 Chrome/Edge and macOS Safari desktop browsers', () => {
    const winChrome = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
      })
    )
    expect(winChrome.blocked).toBe(false)

    const macSafari = isMobileSubmissionDevice(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"macOS"',
      })
    )
    expect(macSafari.blocked).toBe(false)
  })

  it('renders mobile restriction banner and disables Submit EOD when isMobileDevice is true', () => {
    const mobileHtml = renderToStaticMarkup(
      <EODSubmissionForm employeeId="emp-1" isMobileDevice={true} />
    )
    expect(mobileHtml).toContain('EOD Submission Not Allowed on Mobile')
    expect(mobileHtml).toContain('disabled=""')

    const desktopHtml = renderToStaticMarkup(
      <EODSubmissionForm employeeId="emp-1" isMobileDevice={false} />
    )
    expect(desktopHtml).not.toContain('EOD Submission Not Allowed on Mobile')
  })

  it('detects mobile hardware even when Desktop Site spoofs UA, Client Hints, and innerWidth', () => {
    // Chrome Android "Desktop site" spoofs X11 Linux UA & mobile=false, but keeps coarse-only touch & 412x915 screen
    expect(
      detectClientMobileHardware({
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        userAgentDataMobile: false,
        maxTouchPoints: 5,
        screenWidth: 412,
        screenHeight: 915,
        matchesCoarseNoHover: true,
        matchesAnyFinePointer: false,
      })
    ).toBe(true)

    // Windows touchscreen laptop has fine pointer + hover + >=768px screen -> NOT blocked
    expect(
      detectClientMobileHardware({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        userAgentDataMobile: false,
        maxTouchPoints: 10,
        screenWidth: 1536,
        screenHeight: 864,
        matchesCoarseNoHover: false,
        matchesAnyFinePointer: true,
      })
    ).toBe(false)
  })
})
