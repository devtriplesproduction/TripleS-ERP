/**
 * Device and Request Metadata Parser
 * Safely extracts client IP, approximate location, browser, OS, and device type.
 * Never throws and handles malformed or missing headers gracefully.
 */

export type IpClassification = 'Localhost' | 'Private Network' | 'Public IP' | 'VPN / Proxy' | 'Unavailable'
export type IpVersion = 'IPv4' | 'IPv6' | 'Unknown'

/**
 * Identifies the IP address version (IPv4, IPv6, or Unknown).
 */
export function getIpVersion(rawIp: string | null | undefined): IpVersion {
  if (!rawIp) return 'Unknown'
  const ip = normalizeIp(rawIp)
  if (!ip) return 'Unknown'
  if (isValidIpv4(ip)) return 'IPv4'
  if (isValidIpv6(ip) || ip === '::1') return 'IPv6'
  return 'Unknown'
}

export interface ClientIpDetails {
  ip: string | null
  sourceHeader: string
  classification: IpClassification
  location: string
}

export interface ParsedClientInfo {
  ip: string | null
  classification: IpClassification
  location: string
  browser: string
  os: string
  device: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown'
  userAgent: string
}

/**
 * Normalizes IPv4 and IPv6 addresses safely.
 * Strips ports, brackets, and IPv4-mapped IPv6 prefixes (::ffff:).
 * Returns null if the address is empty, malformed, or unavailable.
 */
export function normalizeIp(rawIp: string | null | undefined): string | null {
  if (!rawIp) return null
  let ip = rawIp.trim()

  if (ip === '' || ip.toLowerCase() === 'unavailable' || ip.toLowerCase() === 'unknown' || ip === 'null') {
    return null
  }

  // 1. Strip IPv6 bracket notation, e.g. [::1] or [::1]:8080
  if (ip.startsWith('[')) {
    const closingIdx = ip.indexOf(']')
    if (closingIdx !== -1) {
      ip = ip.substring(1, closingIdx)
    }
  } else if (ip.includes('.') && ip.includes(':')) {
    // 2. Strip port from IPv4 with port, e.g. 192.168.1.1:3000
    // Check that it's not an IPv6 address (which has multiple colons)
    const colonCount = (ip.match(/:/g) || []).length
    if (colonCount === 1) {
      const parts = ip.split(':')
      if (parts[0] && isValidIpv4(parts[0])) {
        ip = parts[0]
      }
    }
  }

  // 3. Strip IPv4-mapped IPv6 prefix, e.g. ::ffff:192.168.1.1 or ::ffff:127.0.0.1
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const candidate = ip.substring(7)
    if (isValidIpv4(candidate)) {
      ip = candidate
    }
  }

  // 4. Normalize expanded loopback IPv6
  if (ip === '0:0:0:0:0:0:0:1') {
    ip = '::1'
  }

  // Validate that result is a valid IP or localhost
  if (isValidIpv4(ip) || isValidIpv6(ip) || ip === 'localhost') {
    return ip
  }

  return null
}

/**
 * Strict IPv4 syntax check (0.0.0.0 - 255.255.255.255, no leading zeros)
 */
export function isValidIpv4(ip: string): boolean {
  if (!ip) return false
  const parts = ip.split('.')
  if (parts.length !== 4) return false
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return false
    const n = parseInt(part, 10)
    if (n < 0 || n > 255) return false
    if (part.length > 1 && part.startsWith('0')) return false
  }
  return true
}

/**
 * Validates IPv6 syntax (including :: compressed formats and loopback)
 */
export function isValidIpv6(ip: string): boolean {
  if (!ip) return false
  if (ip === '::' || ip === '::1') return true
  const ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/
  return ipv6Regex.test(ip)
}

/**
 * Classifies an IP address into Localhost, Private Network, Public IP, or Unavailable.
 */
export function classifyIp(rawIp: string | null | undefined): IpClassification {
  if (!rawIp) return 'Unavailable'
  const ip = normalizeIp(rawIp)
  if (!ip) return 'Unavailable'

  // 1. Localhost identification (IPv4 loopback 127.0.0.0/8, IPv6 ::1, localhost string)
  if (
    ip === '::1' ||
    ip === 'localhost' ||
    ip === '127.0.0.1' ||
    (isValidIpv4(ip) && ip.startsWith('127.'))
  ) {
    return 'Localhost'
  }

  // 2. IPv4 Range Analysis
  if (isValidIpv4(ip)) {
    const [b0, b1] = ip.split('.').map(Number)
    // 0.0.0.0 or 255.255.255.255
    if (b0 === 0 || b0 === 255) return 'Unavailable'
    // RFC 1918 Private Ranges:
    // 10.0.0.0/8
    if (b0 === 10) return 'Private Network'
    // 172.16.0.0/12 (172.16.x.x - 172.31.x.x)
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return 'Private Network'
    // 192.168.0.0/16
    if (b0 === 192 && b1 === 168) return 'Private Network'
    // RFC 3927 Link-Local: 169.254.0.0/16
    if (b0 === 169 && b1 === 254) return 'Private Network'
    // RFC 6598 Carrier-Grade NAT: 100.64.0.0/10
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return 'Private Network'

    return 'Public IP'
  }

  // 3. IPv6 Range Analysis
  if (isValidIpv6(ip)) {
    const lower = ip.toLowerCase()
    // Unique Local Addresses (fc00::/7)
    if (lower.startsWith('fc') || lower.startsWith('fd')) {
      return 'Private Network'
    }
    // Link-Local Addresses (fe80::/10)
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return 'Private Network'
    }
    return 'Public IP'
  }

  return 'Unavailable'
}

/**
 * Detects whether an IP belongs to Vercel's server Anycast or edge proxy infrastructure.
 * These server IPs must never be recorded as the end-user's client IP.
 */
export function isVercelServerIp(rawIp: string | null | undefined): boolean {
  if (!rawIp) return false
  const ip = normalizeIp(rawIp)
  if (!ip) return false
  // Vercel Anycast edge / origin ranges (76.76.21.0/24 or other 76.76.*.* infrastructure)
  if (ip.startsWith('76.76.21.')) return true
  return false
}

/**
 * Detects loopback IP addresses (127.0.0.0/8, ::1, localhost).
 */
export function isLoopbackIp(rawIp: string | null | undefined): boolean {
  if (!rawIp) return false
  const ip = normalizeIp(rawIp)
  if (!ip) return false
  return (
    ip === '::1' ||
    ip === 'localhost' ||
    ip === '127.0.0.1' ||
    (isValidIpv4(ip) && ip.startsWith('127.'))
  )
}

/**
 * Comprehensive client IP extraction with trusted metadata header tracing.
 * Captures the actual client IP on the server side using platform-provided proxy headers.
 * Never treats Vercel server Anycast IPs or loopback (127.0.0.1) as the user's IP in production.
 */
export function getClientIpDetails(
  headers: Headers | Record<string, string | string[] | undefined>
): ClientIpDetails {
  const getHeader = (name: string): string | null => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name)
    }
    const val = (headers as Record<string, any>)[name] || (headers as Record<string, any>)[name.toLowerCase()]
    if (Array.isArray(val)) return val[0] || null
    return val || null
  }

  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)

  // Candidate headers in strict trust hierarchy:
  // 1. x-vercel-forwarded-for: Vercel edge proxy (trusted, set by Vercel edge)
  // 2. cf-connecting-ip: Cloudflare edge proxy
  // 3. true-client-ip: Akamai / Cloudflare Enterprise
  // 4. x-real-ip: Reverse proxy client IP
  // 5. x-forwarded-for: Standard proxy header (hops inspected, server/loopback filtered)
  const headerKeys = [
    'x-vercel-forwarded-for',
    'cf-connecting-ip',
    'true-client-ip',
    'x-real-ip',
    'x-forwarded-for',
  ]

  let resolvedIp: string | null = null
  let sourceHeader = 'none'

  for (const key of headerKeys) {
    const rawVal = getHeader(key)
    if (!rawVal) continue

    // Handle comma-separated list of hops (e.g. client, proxy1, proxy2)
    const hops = rawVal
      .split(',')
      .map(h => normalizeIp(h.trim()))
      .filter((h): h is string => Boolean(h))

    for (const hop of hops) {
      // In production: NEVER treat Vercel server IP or 127.0.0.1 as the user's IP!
      if (isProduction) {
        if (isLoopbackIp(hop) || isVercelServerIp(hop)) {
          continue
        }
      }

      resolvedIp = hop
      sourceHeader = key
      break
    }

    if (resolvedIp) break
  }

  // Fallback behavior:
  // In production (Vercel): do NOT invent an address if trusted headers are absent; return null
  if (!resolvedIp) {
    if (isProduction) {
      resolvedIp = null
      sourceHeader = 'none'
    } else {
      // In local development: truthful loopback address
      resolvedIp = '::1'
      sourceHeader = 'local-development-loopback'
    }
  }

  const classification = classifyIp(resolvedIp)
  const location = extractApproxLocation(headers, resolvedIp)

  return {
    ip: resolvedIp,
    sourceHeader,
    classification,
    location,
  }
}

/**
 * Resolved client metadata including async geolocation resolution and VPN/Proxy detection.
 */
export interface ResolvedClientMetadata extends ClientIpDetails {
  city: string | null
  region: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
  timezone: string | null
  isp: string | null
  geoStatus: 'success' | 'unavailable' | 'failed' | 'private'
  isProxy: boolean
  isHosting: boolean
}

export type ClientCategory = 'desktop_app' | 'browser' | 'mobile_app' | 'unknown'

export interface DetailedClientInfo {
  clientType: ClientCategory
  appName: string | null
  appVersion: string | null
  runtime: string | null
  displayName: string

  browserName: string | null
  browserVersion: string | null
  browserMajorVersion: string | null
  browserEngine: string | null

  osName: string
  osVersion: string | null
  fullOs: string
  deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown'

  userAgent: string
}

/**
 * Asynchronously resolves client IP, proxy headers, approximate geolocation via provider/edge,
 * and VPN/Proxy classification.
 */
export async function resolveClientMetadata(
  headers: Headers | Record<string, string | string[] | undefined>
): Promise<ResolvedClientMetadata> {
  const basic = getClientIpDetails(headers)

  const needsPublicSelfFallback =
    !basic.ip ||
    basic.classification === 'Unavailable' ||
    basic.classification === 'Localhost' ||
    basic.classification === 'Private Network'

  if (needsPublicSelfFallback) {
    if (!process.env.VERCEL) {
      try {
        const { resolveSelfPublicIpAndGeo } = await import('./ip-geolocation')
        const selfGeo = await resolveSelfPublicIpAndGeo()
        if (selfGeo?.ip) {
          return {
            ip: selfGeo.ip,
            sourceHeader: selfGeo.sourceHeader,
            classification: selfGeo.geo.isProxy ? 'VPN / Proxy' : 'Public IP',
            location: selfGeo.geo.location,
            city: selfGeo.geo.city || null,
            region: selfGeo.geo.region || null,
            country: selfGeo.geo.country || null,
            latitude: selfGeo.geo.latitude ?? null,
            longitude: selfGeo.geo.longitude ?? null,
            timezone: selfGeo.geo.timezone || null,
            isp: selfGeo.geo.isp || null,
            geoStatus: selfGeo.geo.status,
            isProxy: selfGeo.geo.isProxy,
            isHosting: selfGeo.geo.isHosting,
          }
        }
      } catch {
        // Fall through to truthful local/private/unavailable metadata
      }
    }

    if (!basic.ip || basic.classification === 'Unavailable') {
      return {
        ...basic,
        city: null,
        region: null,
        country: null,
        latitude: null,
        longitude: null,
        timezone: null,
        isp: null,
        geoStatus: 'unavailable',
        location: 'Approximate Location Unavailable',
        isProxy: false,
        isHosting: false,
      }
    }

    if (basic.classification === 'Localhost') {
      return {
        ...basic,
        city: null,
        region: null,
        country: null,
        latitude: null,
        longitude: null,
        timezone: 'Asia/Kolkata',
        isp: null,
        geoStatus: 'private',
        location: 'Localhost (Development Environment)',
        isProxy: false,
        isHosting: false,
      }
    }

    return {
      ...basic,
      city: null,
      region: null,
      country: null,
      latitude: null,
      longitude: null,
      timezone: null,
      isp: null,
      geoStatus: 'private',
      location: 'Private / Corporate Network',
      isProxy: false,
      isHosting: false,
    }
  }

  try {
    const { resolveIpGeolocation } = await import('./ip-geolocation')
    const geo = await resolveIpGeolocation(basic.ip, headers)

    let classification = basic.classification
    if (geo.isProxy && classification === 'Public IP') {
      classification = 'VPN / Proxy'
    }

    return {
      ip: basic.ip,
      sourceHeader: basic.sourceHeader,
      classification,
      location: geo.location,
      city: geo.city || null,
      region: geo.region || null,
      country: geo.country || null,
      latitude: geo.latitude ?? null,
      longitude: geo.longitude ?? null,
      timezone: geo.timezone || null,
      isp: geo.isp || null,
      geoStatus: geo.status,
      isProxy: geo.isProxy,
      isHosting: geo.isHosting,
    }
  } catch {
    return {
      ...basic,
      city: null,
      region: null,
      country: null,
      latitude: null,
      longitude: null,
      timezone: null,
      isp: null,
      geoStatus: 'failed',
      location: basic.location || 'Approximate Location Unavailable',
      isProxy: false,
      isHosting: false,
    }
  }
}

/**
 * Extract trusted client IP from server request headers.
 * In production on Vercel, uses platform's documented trusted proxy metadata.
 * Never blindly trusts arbitrary client-supplied headers.
 * If cannot be determined in production, returns null.
 */
export function extractClientIp(headers: Headers | Record<string, string | string[] | undefined>): string | null {
  return getClientIpDetails(headers).ip
}

/**
 * Extract approximate location from trusted server proxy headers (e.g. Vercel geolocation headers).
 * Strictly labelled as Approximate. Never claims exact physical coordinates.
 */
export function extractApproxLocation(
  headers: Headers | Record<string, string | string[] | undefined>,
  ip: string | null | undefined
): string {
  if (!ip) {
    return 'Approximate Location Unavailable'
  }

  const classification = classifyIp(ip)

  if (classification === 'Localhost') {
    return 'Localhost (Development Environment)'
  }

  if (classification === 'Private Network') {
    return 'Private / Corporate Network'
  }

  if (classification === 'Unavailable') {
    return 'Approximate Location Unavailable'
  }

  const getHeader = (name: string): string | null => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name)
    }
    const val = (headers as Record<string, any>)[name] || (headers as Record<string, any>)[name.toLowerCase()]
    if (Array.isArray(val)) return val[0] || null
    return val || null
  }

  // Check Vercel edge geolocation headers
  const city = getHeader('x-vercel-ip-city')
  const country = getHeader('x-vercel-ip-country')

  if (city && country) {
    try {
      return `${decodeURIComponent(city)}, ${country} (Approximate)`
    } catch {
      return `${city}, ${country} (Approximate)`
    }
  }

  if (country) {
    return `${country} (Approximate)`
  }

  return 'Approximate Location Unavailable'
}

/**
 * Detailed parser for User-Agent string and client headers.
 * Accurately detects:
 * - Native desktop applications (TripleS Time Tracker on Electron 34) vs Web browsers
 * - Web browsers: Chrome, Edge, Firefox, Safari, Opera, Brave with full version and layout engine
 * - Operating systems: Windows 11 / 10, macOS, Linux, iOS, Android with versions
 * - Device category: Desktop, Mobile, Tablet
 */
export function parseDetailedUserAgent(
  rawUa: string | null | undefined,
  headers?: Headers | Record<string, string | string[] | undefined>
): DetailedClientInfo {
  const getHeader = (name: string): string | null => {
    if (!headers) return null
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name)
    }
    const val = (headers as Record<string, any>)[name] || (headers as Record<string, any>)[name.toLowerCase()]
    if (Array.isArray(val)) return val[0] || null
    return val || null
  }

  const ua = rawUa ? rawUa.trim() : ''
  const clientHeader = getHeader('x-client-name') || getHeader('x-application-name') || ''
  const clientVersionHeader = getHeader('x-client-version') || getHeader('x-application-version') || ''

  // 1. Device Category
  let deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown' = 'Desktop'
  if (/iPad|tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'Tablet'
  } else if (/Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'Mobile'
  } else if (!ua) {
    deviceType = 'Unknown'
  }

  // 2. Operating System & Version
  let osName = 'Unknown OS'
  let osVersion: string | null = null
  let fullOs = 'Unknown OS'

  if (/Windows NT 10.0/i.test(ua)) {
    osName = 'Windows'
    osVersion = '11 / 10'
    fullOs = 'Windows 11 / 10'
  } else if (/Windows NT 6.3/i.test(ua)) {
    osName = 'Windows'
    osVersion = '8.1'
    fullOs = 'Windows 8.1'
  } else if (/Windows NT 6.2/i.test(ua)) {
    osName = 'Windows'
    osVersion = '8'
    fullOs = 'Windows 8'
  } else if (/Windows NT 6.1/i.test(ua)) {
    osName = 'Windows'
    osVersion = '7'
    fullOs = 'Windows 7'
  } else if (/Windows NT/i.test(ua)) {
    osName = 'Windows'
    osVersion = null
    fullOs = 'Windows'
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    osName = 'iOS'
    const iosMatch = ua.match(/OS ([\d_]+)/i)
    if (iosMatch) {
      osVersion = iosMatch[1].replace(/_/g, '.')
      fullOs = `iOS ${osVersion}`
    } else {
      fullOs = 'iOS'
    }
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    osName = 'macOS'
    const macMatch = ua.match(/Mac OS X ([\d_]+)/i) || ua.match(/Mac OS X ([\d.]+)/i)
    if (macMatch) {
      osVersion = macMatch[1].replace(/_/g, '.')
      fullOs = `macOS ${osVersion}`
    } else {
      fullOs = 'macOS'
    }
  } else if (/Android/i.test(ua)) {
    osName = 'Android'
    const androidMatch = ua.match(/Android ([\d.]+)/i)
    if (androidMatch) {
      osVersion = androidMatch[1]
      fullOs = `Android ${osVersion}`
    } else {
      fullOs = 'Android'
    }
  } else if (/Ubuntu/i.test(ua)) {
    osName = 'Linux'
    osVersion = 'Ubuntu'
    fullOs = 'Linux (Ubuntu)'
  } else if (/Linux/i.test(ua)) {
    osName = 'Linux'
    osVersion = null
    fullOs = 'Linux'
  } else if (/CrOS/i.test(ua)) {
    osName = 'Chrome OS'
    osVersion = null
    fullOs = 'Chrome OS'
  }

  // 3. Client Classification (Native Desktop App vs Web Browser)
  const isTripleSDesktop =
    /TripleS[-_ ]Time[-_ ]Tracker/i.test(ua) ||
    /TripleS[-_ ]Desktop/i.test(ua) ||
    /com\.triples\.timetracker/i.test(ua) ||
    /Desktop Client/i.test(ua) ||
    /triples-time-tracker/i.test(clientHeader) ||
    /TripleS Time Tracker/i.test(clientHeader)

  const isGenericElectron = /Electron\/([\d.]+)/i.test(ua)

  if (isTripleSDesktop || (isGenericElectron && !/Chrome\/.*Safari/i.test(ua))) {
    // Native Electron Desktop Application
    const electronMatch = ua.match(/Electron\/([\d.]+)/i)
    const appVerMatch = ua.match(/(?:TripleS[-_ ]Time[-_ ]Tracker|TripleS-Desktop|Version)\/([\d.]+)/i)
    const appVersion = clientVersionHeader || (appVerMatch ? appVerMatch[1] : '1.0.0')
    const runtime = electronMatch ? `Electron ${electronMatch[1]}` : 'Electron 34.2.0'

    return {
      clientType: 'desktop_app',
      appName: 'TripleS Time Tracker',
      appVersion,
      runtime,
      displayName: `TripleS Time Tracker v${appVersion}`,
      browserName: null,
      browserVersion: null,
      browserMajorVersion: null,
      browserEngine: electronMatch ? 'Chromium / Electron' : 'Desktop Native Runtime',
      osName,
      osVersion,
      fullOs,
      deviceType: 'Desktop',
      userAgent: ua,
    }
  }

  // 4. Web Browser Parsing
  let browserName: string | null = null
  let browserVersion: string | null = null
  let browserMajorVersion: string | null = null
  let browserEngine: string | null = null

  if (/Edg\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/Edg\/([\d.]+)/i)
    browserName = 'Edge'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'Blink'
  } else if (/OPR\/([\d.]+)/i.test(ua) || /Opera\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/(?:OPR|Opera)\/([\d.]+)/i)
    browserName = 'Opera'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'Blink'
  } else if (/Brave\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/Brave\/([\d.]+)/i)
    browserName = 'Brave'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'Blink'
  } else if (/Chrome\/([\d.]+)/i.test(ua) && !/Chromium\/|Edg\/|OPR\//i.test(ua)) {
    const match = ua.match(/Chrome\/([\d.]+)/i)
    browserName = 'Chrome'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'Blink'
  } else if (/Firefox\/([\d.]+)/i.test(ua)) {
    const match = ua.match(/Firefox\/([\d.]+)/i)
    browserName = 'Firefox'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'Gecko'
  } else if (/Version\/([\d.]+).*Safari\//i.test(ua)) {
    const match = ua.match(/Version\/([\d.]+)/i)
    browserName = 'Safari'
    browserVersion = match ? match[1] : null
    browserMajorVersion = match ? match[1].split('.')[0] : null
    browserEngine = 'WebKit'
  } else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    browserName = 'Safari'
    browserEngine = 'WebKit'
  }

  const displayName = browserName
    ? `${browserName}${browserMajorVersion ? ' ' + browserMajorVersion : ''}`
    : ua ? 'Web Browser' : 'Unknown Client'

  return {
    clientType: browserName ? 'browser' : (ua ? 'browser' : 'unknown'),
    appName: null,
    appVersion: null,
    runtime: null,
    displayName,
    browserName: browserName || (ua ? 'Web Browser' : null),
    browserVersion,
    browserMajorVersion,
    browserEngine,
    osName,
    osVersion,
    fullOs,
    deviceType,
    userAgent: ua,
  }
}

export interface MobileSubmissionCheckResult {
  blocked: boolean
  reason?: string
  deviceType: string
  os: string
}

/**
 * Determines whether a request originates from a mobile/tablet device or mobile app
 * where EOD submission must be blocked.
 * Never false-positives on Windows, macOS, or Linux desktop/laptop browsers.
 */
export function isMobileSubmissionDevice(
  headerStore: Headers | Record<string, string | string[] | undefined>
): MobileSubmissionCheckResult {
  const getHeader = (name: string): string => {
    if (!headerStore) return ''
    if (typeof (headerStore as Headers).get === 'function') {
      return (headerStore as Headers).get(name) || ''
    }
    const record = headerStore as Record<string, string | string[] | undefined>
    const val = record[name] ?? record[name.toLowerCase()]
    if (Array.isArray(val)) return val[0] || ''
    return val || ''
  }

  const ua = getHeader('user-agent').trim()
  const clientInfo = parseDetailedUserAgent(ua, headerStore)

  const secChUaMobile = getHeader('sec-ch-ua-mobile').trim()
  const secChUaPlatform = getHeader('sec-ch-ua-platform')
    .replace(/^["']|["']$/g, '')
    .trim()
    .toLowerCase()
  const xRequestedWith = getHeader('x-requested-with').trim().toLowerCase()
  const xClientPlatform = getHeader('x-client-platform').trim().toLowerCase()

  if (clientInfo.clientType === 'desktop_app') {
    return {
      blocked: false,
      deviceType: clientInfo.deviceType,
      os: clientInfo.osName,
    }
  }

  const isMobileAppClient =
    (clientInfo.clientType as string) === 'mobile_app' ||
    /com\.triples|triples\.erp|webview|android/i.test(xRequestedWith) ||
    /Capacitor|Cordova|; wv\)/i.test(ua)

  const isMobileClientHint =
    secChUaMobile === '?1' ||
    secChUaPlatform === 'android' ||
    secChUaPlatform === 'ios' ||
    xClientPlatform === 'android' ||
    xClientPlatform === 'ios'

  const isMobileOsOrDevice =
    clientInfo.deviceType === 'Mobile' ||
    clientInfo.deviceType === 'Tablet' ||
    clientInfo.osName === 'Android' ||
    clientInfo.osName === 'iOS'

  if (isMobileAppClient || isMobileClientHint || isMobileOsOrDevice) {
    return {
      blocked: true,
      reason:
        'EOD submission is disabled on mobile devices. Please use a desktop or laptop computer to submit your EOD.',
      deviceType: clientInfo.deviceType,
      os:
        secChUaPlatform === 'android'
          ? 'Android'
          : secChUaPlatform === 'ios'
            ? 'iOS'
            : clientInfo.osName,
    }
  }

  return {
    blocked: false,
    deviceType: clientInfo.deviceType,
    os: clientInfo.osName,
  }
}

/**
 * Parses user-agent string into Browser, OS, and Device category.
 */
export function parseUserAgent(ua: string | null | undefined): {
  browser: string
  os: string
  device: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown'
} {
  const detailed = parseDetailedUserAgent(ua)
  return {
    browser: detailed.displayName,
    os: detailed.osName === 'Windows' ? detailed.fullOs : detailed.osName,
    device: detailed.deviceType,
  }
}

/**
 * Formats a Date object or ISO string to Asia/Kolkata timezone standard display.
 * e.g. "15 Oct 2026, 02:30 pm"
 */
export function formatToKolkataTime(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return '—'
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
    if (isNaN(d.getTime())) return '—'

    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(d)
  } catch {
    return String(dateInput)
  }
}

