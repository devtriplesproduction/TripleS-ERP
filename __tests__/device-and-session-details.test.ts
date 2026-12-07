import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  parseDetailedUserAgent,
  parseUserAgent,
  classifyIp,
  normalizeIp,
  resolveClientMetadata,
  extractApproxLocation
} from '../lib/utils/device-parser'
import {
  resolveIpGeolocation,
  clearIpGeolocationCaches,
} from '../lib/utils/ip-geolocation'
import { EmployeeSecurityAuditTab } from '../components/hr/onboarding/employee-security-audit-tab'

describe('Device and Client Telemetry Detection', () => {
  it('accurately identifies TripleS Time Tracker Electron desktop client', () => {
    // 1. TripleS Time Tracker User Agent (Desktop app on Windows)
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) TripleS-Time-Tracker/1.0.0 Chrome/132.0.6834.83 Electron/34.2.0 Safari/537.36'
    const detailed = parseDetailedUserAgent(ua)

    expect(detailed.clientType).toBe('desktop_app')
    expect(detailed.appName).toBe('TripleS Time Tracker')
    expect(detailed.appVersion).toBe('1.0.0')
    expect(detailed.runtime).toBe('Electron 34.2.0')
    expect(detailed.displayName).toBe('TripleS Time Tracker v1.0.0')
    expect(detailed.browserName).toBeNull() // Native desktop app is NOT labeled as a browser
    expect(detailed.browserVersion).toBeNull()
    expect(detailed.fullOs).toBe('Windows 11 / 10')
    expect(detailed.deviceType).toBe('Desktop')
  })

  it('accurately parses standard web browsers (Edge, Chrome, Firefox, Safari)', () => {
    // Edge on Windows
    const edgeUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86'
    const edge = parseDetailedUserAgent(edgeUa)
    expect(edge.clientType).toBe('browser')
    expect(edge.browserName).toBe('Edge')
    expect(edge.browserMajorVersion).toBe('131')
    expect(edge.browserEngine).toBe('Blink')
    expect(edge.fullOs).toBe('Windows 11 / 10')
    expect(edge.displayName).toBe('Edge 131')

    // Chrome on macOS
    const chromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36'
    const chrome = parseDetailedUserAgent(chromeUa)
    expect(chrome.clientType).toBe('browser')
    expect(chrome.browserName).toBe('Chrome')
    expect(chrome.browserMajorVersion).toBe('132')
    expect(chrome.browserEngine).toBe('Blink')
    expect(chrome.fullOs).toBe('macOS 10.15.7')

    // Firefox on Linux
    const ffUa = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0'
    const ff = parseDetailedUserAgent(ffUa)
    expect(ff.clientType).toBe('browser')
    expect(ff.browserName).toBe('Firefox')
    expect(ff.browserMajorVersion).toBe('124')
    expect(ff.browserEngine).toBe('Gecko')
    expect(ff.fullOs).toBe('Linux (Ubuntu)')
  })

  it('does not label missing IP as Private Network or fabricate locations', () => {
    expect(classifyIp(null)).toBe('Unavailable')
    expect(classifyIp('')).toBe('Unavailable')
    expect(classifyIp('-')).toBe('Unavailable')

    expect(extractApproxLocation(new Headers(), null)).toBe('Approximate Location Unavailable')
  })

  it('resolves real client IP and ISP metadata safely through resolveClientMetadata', async () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '157.34.120.44',
      'x-vercel-ip-city': 'Pune',
      'x-vercel-ip-country': 'IN',
      'x-vercel-ip-country-region': 'MH',
      'x-vercel-ip-latitude': '18.5204',
      'x-vercel-ip-longitude': '73.8567',
      'x-vercel-ip-timezone': 'Asia%2FKolkata'
    })

    const meta = await resolveClientMetadata(headers)
    expect(meta.ip).toBe('157.34.120.44')
    expect(meta.classification).toBe('Public IP')
    expect(meta.location).toContain('Pune')
    expect(meta.location).toContain('IN')
    expect(meta.location).toContain('(Approximate)')
    expect(meta.latitude).toBeCloseTo(18.5204, 2)
    expect(meta.longitude).toBeCloseTo(73.8567, 2)
    expect(meta.timezone).toBe('Asia/Kolkata')
  })
})

describe('HTTPS IP Geolocation & Local Public IP Fallback', () => {
  const originalFetch = globalThis.fetch
  const originalIpInfoToken = process.env.IPINFO_TOKEN
  const originalGeoKey = process.env.IP_GEOLOCATION_API_KEY

  beforeEach(() => {
    clearIpGeolocationCaches()
    delete process.env.IPINFO_TOKEN
    delete process.env.IP_GEOLOCATION_API_KEY
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    if (originalIpInfoToken !== undefined) process.env.IPINFO_TOKEN = originalIpInfoToken
    if (originalGeoKey !== undefined) process.env.IP_GEOLOCATION_API_KEY = originalGeoKey
    vi.restoreAllMocks()
  })

  it('falls back to HTTPS ipwho.is when IPINFO_TOKEN is unset and formats City, Region, Country', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('ipinfo.io')) {
        return new Response(JSON.stringify({ error: { title: 'Rate limit' } }), { status: 429 })
      }
      if (url.includes('ipwho.is')) {
        return new Response(
          JSON.stringify({
            success: true,
            ip: '49.36.120.15',
            city: 'Mumbai',
            region: 'Maharashtra',
            country: 'India',
            country_code: 'IN',
            latitude: 19.076,
            longitude: 72.8777,
            timezone: { id: 'Asia/Kolkata' },
            connection: { isp: 'Reliance Jio Infocomm' },
            security: { vpn: true, proxy: false, hosting: false },
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 500 })
    }) as any

    const geo = await resolveIpGeolocation('49.36.120.15')
    expect(geo.status).toBe('success')
    expect(geo.location).toBe('Mumbai, Maharashtra, India')
    expect(geo.city).toBe('Mumbai')
    expect(geo.region).toBe('Maharashtra')
    expect(geo.country).toBe('India')
    expect(geo.isp).toBe('Reliance Jio Infocomm')
    expect(geo.timezone).toBe('Asia/Kolkata')
    expect(geo.isProxy).toBe(true)
  })

  it('falls back to HTTPS ipapi.co when ipwho.is fails and returns Lookup failed if all providers fail', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('ipapi.co')) {
        return new Response(
          JSON.stringify({
            ip: '103.21.44.10',
            city: 'Pune',
            region: 'Maharashtra',
            country_name: 'India',
            country_code: 'IN',
            latitude: 18.5204,
            longitude: 73.8567,
            timezone: 'Asia/Kolkata',
            org: 'Tata Teleservices',
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 500 })
    }) as any

    const geo = await resolveIpGeolocation('103.21.44.10')
    expect(geo.status).toBe('success')
    expect(geo.location).toBe('Pune, Maharashtra, India')
    expect(geo.isp).toBe('Tata Teleservices')

    clearIpGeolocationCaches()
    globalThis.fetch = vi.fn(async () => {
      throw new Error('Network down')
    }) as any

    const failed = await resolveIpGeolocation('103.21.44.11')
    expect(failed.status).toBe('failed')
    expect(failed.location).toBe('Lookup failed')
  })

  it('prefers public IPv4 first on dual-stack networks and falls back to IPv6 when IPv4 is unavailable', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('api.ipify.org')) {
        return new Response(JSON.stringify({ ip: '49.36.99.88' }), { status: 200 })
      }
      if (url.includes('ipwho.is/49.36.99.88')) {
        return new Response(
          JSON.stringify({
            success: true,
            ip: '49.36.99.88',
            city: 'Mumbai',
            region: 'Maharashtra',
            country: 'India',
            country_code: 'IN',
            latitude: 19.076,
            longitude: 72.8777,
            timezone: { id: 'Asia/Kolkata' },
            connection: { isp: 'Jio Fiber' },
            security: { vpn: false, proxy: false, hosting: false },
          }),
          { status: 200 }
        )
      }
      if (url.includes('ipwho.is/')) {
        // Simulated IPv6 response if dual-stack endpoint were called first
        return new Response(
          JSON.stringify({
            success: true,
            ip: '2401:4900:1c08:1234::1',
            city: 'Mumbai',
            region: 'Maharashtra',
            country: 'India',
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 500 })
    }) as any

    const localHeaders = new Headers({ 'x-forwarded-for': '::1' })
    const localMeta = await resolveClientMetadata(localHeaders)
    expect(localMeta.ip).toBe('49.36.99.88')
    expect(localMeta.classification).toBe('Public IP')
    expect(localMeta.location).toBe('Mumbai, Maharashtra, India')
    expect(localMeta.isp).toBe('Jio Fiber')

    // Now simulate IPv6-only network where IPv4 endpoints fail
    clearIpGeolocationCaches()
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('api.ipify.org') || url.includes('api4.my-ip.io') || url.includes('ipv4.icanhazip.com')) {
        throw new Error('ENETUNREACH')
      }
      if (url.includes('ipwho.is')) {
        return new Response(
          JSON.stringify({
            success: true,
            ip: '2401:4900:1c08:1234::1',
            city: 'Pune',
            region: 'Maharashtra',
            country: 'India',
            country_code: 'IN',
            timezone: { id: 'Asia/Kolkata' },
            connection: { isp: 'Bharti Airtel' },
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 500 })
    }) as any

    const ipv6Meta = await resolveClientMetadata(localHeaders)
    expect(ipv6Meta.ip).toBe('2401:4900:1c08:1234::1')
    expect(ipv6Meta.classification).toBe('Public IP')
    expect(ipv6Meta.location).toBe('Pune, Maharashtra, India')

    // Authoritative proxy IP must NOT be overridden
    const prodHeaders = new Headers({
      'cf-connecting-ip': '157.34.120.44',
      'cf-ipcity': 'Bengaluru',
      'cf-region-code': 'KA',
      'cf-ipcountry': 'IN',
    })
    const prodMeta = await resolveClientMetadata(prodHeaders)
    expect(prodMeta.ip).toBe('157.34.120.44')
    expect(prodMeta.classification).toBe('Public IP')
    expect(prodMeta.location).toBe('Bengaluru, KA, IN (Approximate)')
  })

  it('renders resolved IPv4, Public IP badge, City/Region/Country, and ISP in EmployeeSecurityAuditTab', () => {
    const html = renderToStaticMarkup(
      React.createElement(EmployeeSecurityAuditTab, {
        employee: {
          id: 'emp-1',
          first_name: 'Omkar',
          last_name: 'Sawant',
          employee_id_number: 'EMP-003',
        } as any,
        initialData: {
          records: [
            {
              id: 'evt-1',
              user_id: 'u-1',
              employee_id: 'emp-1',
              employee_id_number: 'EMP-003',
              employee_name: 'Omkar Sawant',
              event_type: 'login_success',
              status: 'Success',
              auth_method: 'Password',
              ip_address: '49.36.99.88',
              ip_classification: 'Public IP',
              location: 'Mumbai, Maharashtra, India',
              city: 'Mumbai',
              region: 'Maharashtra',
              country: 'India',
              isp: 'Jio Fiber',
              timezone: 'Asia/Kolkata',
              latitude: 19.076,
              longitude: 72.8777,
              user_agent: 'Mozilla/5.0 Chrome/132.0.0.0',
              browser: 'Chrome 132',
              os: 'Windows 11 / 10',
              device: 'Desktop',
              session_id: 'sess-123',
              session_status: 'Active',
              is_suspicious: false,
              flag_reason: null,
              metadata: {},
              created_at: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
          summary: {
            totalAttempts: 1,
            successfulLogins: 1,
            failedAttempts: 0,
            activeSessions: 1,
          },
          migrationPending: false,
        } as any,
      })
    )

    expect(html).toContain('49.36.99.88')
    expect(html).toContain('IPv4')
    expect(html).toContain('Public IP')
    expect(html).toContain('Mumbai, Maharashtra, India')
    expect(html).toContain('Jio Fiber')
  })
})
