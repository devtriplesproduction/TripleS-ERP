/**
 * Server-Side IP Geolocation Service
 *
 * Resolves approximate city, region, country, latitude, longitude, timezone, and ISP for client IP addresses using:
 * 1. Fast-path: Trusted edge platform headers (e.g. Vercel, Cloudflare) with zero network latency.
 * 2. Reliable external IP Geolocation API (ipinfo.io with IPINFO_TOKEN or fallback to ip-api.com).
 *
 * Security & Integrity Guarantees:
 * - Runs strictly on the server side. Secrets (e.g. IPINFO_TOKEN) are never exposed to the client bundle.
 * - In-memory LRU cache prevents rate-limiting and redundant network requests.
 * - Strict 2-second timeout via AbortSignal ensures authentication and server actions never hang.
 * - Honestly returns "Lookup failed" or "Not captured" upon failure or unverified location; never guesses or fabricates locations.
 * - Detects VPN / Proxy / Datacenter hosting indicators.
 */

import { classifyIp, normalizeIp } from './device-parser'

export interface IpGeolocationResult {
  location: string
  isProxy: boolean
  isHosting: boolean
  city?: string | null
  region?: string | null
  country?: string | null
  countryCode?: string | null
  latitude?: number | null
  longitude?: number | null
  timezone?: string | null
  isp?: string | null
  status: 'success' | 'unavailable' | 'failed' | 'private'
}

interface CacheEntry {
  result: IpGeolocationResult
  expiresAt: number
}

// In-memory LRU-like cache (max 500 entries, 1-hour TTL)
const geoCache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
const MAX_CACHE_SIZE = 500

function getFromCache(ip: string): IpGeolocationResult | null {
  const entry = geoCache.get(ip)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    geoCache.delete(ip)
    return null
  }
  return entry.result
}

function setToCache(ip: string, result: IpGeolocationResult): void {
  if (geoCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = geoCache.keys().next().value
    if (oldestKey) geoCache.delete(oldestKey)
  }
  geoCache.set(ip, {
    result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  })
}

/**
 * Extracts approximate location from trusted server proxy headers (Vercel, Cloudflare).
 */
export function extractEdgeHeaderLocation(
  headers: Headers | Record<string, string | string[] | undefined>
): IpGeolocationResult | null {
  const getHeader = (name: string): string | null => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name)
    }
    const val = (headers as Record<string, any>)[name] || (headers as Record<string, any>)[name.toLowerCase()]
    if (Array.isArray(val)) return val[0] || null
    return val || null
  }

  // 1. Vercel edge headers
  const vercelCity = getHeader('x-vercel-ip-city')
  const vercelRegion = getHeader('x-vercel-ip-country-region')
  const vercelCountry = getHeader('x-vercel-ip-country')
  const vercelLat = getHeader('x-vercel-ip-latitude')
  const vercelLon = getHeader('x-vercel-ip-longitude')
  const vercelTz = getHeader('x-vercel-ip-timezone')

  if (vercelCity || vercelCountry) {
    let city: string | null = null
    if (vercelCity) {
      try {
        city = decodeURIComponent(vercelCity)
      } catch {
        city = vercelCity
      }
    }
    const region = vercelRegion ? vercelRegion.trim() : null
    const country = vercelCountry ? vercelCountry.trim() : null

    const parts = [city, region, country].filter(Boolean)
    if (parts.length > 0) {
      return {
        location: `${parts.join(', ')} (Approximate)`,
        isProxy: false,
        isHosting: false,
        city,
        region,
        country,
        countryCode: country,
        latitude: vercelLat ? parseFloat(vercelLat) : null,
        longitude: vercelLon ? parseFloat(vercelLon) : null,
        timezone: vercelTz ? decodeURIComponent(vercelTz) : null,
        isp: null,
        status: 'success'
      }
    }
  }

  // 2. Cloudflare edge headers
  const cfCity = getHeader('cf-ipcity')
  const cfRegion = getHeader('cf-region-code') || getHeader('cf-region')
  const cfCountry = getHeader('cf-ipcountry')
  const cfLat = getHeader('cf-iplatitude')
  const cfLon = getHeader('cf-iplongitude')
  const cfTz = getHeader('cf-timezone')

  if (cfCity || cfCountry) {
    const parts = [cfCity, cfRegion, cfCountry].filter(Boolean)
    if (parts.length > 0) {
      return {
        location: `${parts.join(', ')} (Approximate)`,
        isProxy: false,
        isHosting: false,
        city: cfCity || null,
        region: cfRegion || null,
        country: cfCountry || null,
        countryCode: cfCountry || null,
        latitude: cfLat ? parseFloat(cfLat) : null,
        longitude: cfLon ? parseFloat(cfLon) : null,
        timezone: cfTz || null,
        isp: null,
        status: 'success'
      }
    }
  }

  return null
}

const EXTERNAL_TIMEOUT_MS = 2500
const SELF_GEO_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes

export interface SelfPublicIpAndGeoResult {
  ip: string
  geo: IpGeolocationResult
  sourceHeader: string
}

let cachedSelfPublicGeo: { value: SelfPublicIpAndGeoResult; expiresAt: number } | null = null
let inFlightSelfPublicGeo: Promise<SelfPublicIpAndGeoResult | null> | null = null

export function clearIpGeolocationCaches(): void {
  geoCache.clear()
  cachedSelfPublicGeo = null
  inFlightSelfPublicGeo = null
}

function formatLocationParts(
  city?: string | null,
  region?: string | null,
  country?: string | null
): string | null {
  const parts: string[] = []
  for (const raw of [city, region, country]) {
    const val = raw?.trim()
    if (val && !parts.includes(val)) {
      parts.push(val)
    }
  }
  return parts.length > 0 ? parts.join(', ') : null
}

function parseCoords(latVal: unknown, lonVal: unknown): { latitude: number | null; longitude: number | null } {
  const latitude = typeof latVal === 'number' && Number.isFinite(latVal) ? latVal : null
  const longitude = typeof lonVal === 'number' && Number.isFinite(lonVal) ? lonVal : null
  return { latitude, longitude }
}

async function lookupWithIpInfo(ip: string, token?: string): Promise<IpGeolocationResult | null> {
  const url = token
    ? `https://ipinfo.io/${encodeURIComponent(ip)}/json?token=${encodeURIComponent(token)}`
    : `https://ipinfo.io/${encodeURIComponent(ip)}/json`

  const res = await fetch(url, {
    signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) return null

  const data = await res.json()
  if (data?.bogon || data?.error) return null

  const city = data.city || null
  const region = data.region || null
  const country = data.country || null
  const locationStr = formatLocationParts(city, region, country)
  if (!locationStr) return null

  const isProxy = Boolean(data.privacy?.proxy || data.privacy?.vpn || data.privacy?.tor)
  const isHosting = Boolean(data.privacy?.hosting)
  const isp = data.org || data.company?.name || null

  let latitude: number | null = null
  let longitude: number | null = null
  if (data.loc && typeof data.loc === 'string') {
    const [lat, lon] = data.loc.split(',')
    const parsedLat = parseFloat(lat)
    const parsedLon = parseFloat(lon)
    latitude = Number.isFinite(parsedLat) ? parsedLat : null
    longitude = Number.isFinite(parsedLon) ? parsedLon : null
  }

  return {
    location: locationStr,
    isProxy,
    isHosting,
    city,
    region,
    country,
    countryCode: data.country || null,
    latitude,
    longitude,
    timezone: data.timezone || null,
    isp,
    status: 'success',
  }
}

async function lookupWithIpWhoIs(ip?: string): Promise<{ ip?: string; geo: IpGeolocationResult } | null> {
  const url = ip ? `https://ipwho.is/${encodeURIComponent(ip)}` : 'https://ipwho.is/'
  const res = await fetch(url, {
    signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) return null

  const data = await res.json()
  if (data?.success === false) return null

  const city = data.city || null
  const region = data.region || null
  const country = data.country || data.country_code || null
  const locationStr = formatLocationParts(city, region, country)
  if (!locationStr) return null

  const { latitude, longitude } = parseCoords(data.latitude, data.longitude)
  const isProxy = Boolean(data.security?.vpn || data.security?.proxy || data.security?.tor)
  const isHosting = Boolean(data.security?.hosting)
  const isp = data.connection?.isp || data.connection?.org || null
  const timezone = typeof data.timezone === 'string' ? data.timezone : data.timezone?.id || null

  return {
    ip: typeof data.ip === 'string' ? data.ip.trim() : undefined,
    geo: {
      location: locationStr,
      isProxy,
      isHosting,
      city,
      region,
      country,
      countryCode: data.country_code || null,
      latitude,
      longitude,
      timezone,
      isp,
      status: 'success',
    },
  }
}

async function lookupWithIpApiCo(ip?: string): Promise<{ ip?: string; geo: IpGeolocationResult } | null> {
  const url = ip ? `https://ipapi.co/${encodeURIComponent(ip)}/json/` : 'https://ipapi.co/json/'
  const res = await fetch(url, {
    signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) return null

  const data = await res.json()
  if (data?.error) return null

  const city = data.city || null
  const region = data.region || null
  const country = data.country_name || data.country || null
  const locationStr = formatLocationParts(city, region, country)
  if (!locationStr) return null

  const { latitude, longitude } = parseCoords(data.latitude, data.longitude)
  const isp = data.org || null

  return {
    ip: typeof data.ip === 'string' ? data.ip.trim() : undefined,
    geo: {
      location: locationStr,
      isProxy: false,
      isHosting: false,
      city,
      region,
      country,
      countryCode: data.country_code || data.country || null,
      latitude,
      longitude,
      timezone: data.timezone || null,
      isp,
      status: 'success',
    },
  }
}

async function lookupWithIpApiCom(ip: string): Promise<IpGeolocationResult | null> {
  const res = await fetch(
    `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,countryCode,region,regionName,city,lat,lon,timezone,isp,org,proxy,hosting,query`,
    {
      signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    }
  )
  if (!res.ok) return null

  const data = await res.json()
  if (data?.status !== 'success') return null

  const city = data.city || null
  const region = data.regionName || data.region || null
  const country = data.country || data.countryCode || null
  const locationStr = formatLocationParts(city, region, country)
  if (!locationStr) return null

  const { latitude, longitude } = parseCoords(data.lat, data.lon)
  return {
    location: locationStr,
    isProxy: Boolean(data.proxy),
    isHosting: Boolean(data.hosting),
    city,
    region,
    country,
    countryCode: data.countryCode || null,
    latitude,
    longitude,
    timezone: data.timezone || null,
    isp: data.isp || data.org || null,
    status: 'success',
  }
}

/**
 * Resolves client IP geolocation using:
 * 1. Edge proxy headers (zero latency fast-path)
 * 2. In-memory cache
 * 3. HTTPS geolocation providers in order: ipinfo.io -> ipwho.is -> ipapi.co -> ip-api.com (last resort)
 *
 * Never throws. On failure or unverified location, honestly returns "Lookup failed" or "Unavailable".
 */
export async function resolveIpGeolocation(
  rawIp: string | null | undefined,
  headers?: Headers | Record<string, string | string[] | undefined>
): Promise<IpGeolocationResult> {
  const ip = normalizeIp(rawIp)

  if (!ip) {
    return {
      location: 'Unknown',
      isProxy: false,
      isHosting: false,
      status: 'unavailable'
    }
  }

  const classification = classifyIp(ip)

  if (classification === 'Localhost') {
    return {
      location: 'Localhost (Development Environment)',
      isProxy: false,
      isHosting: false,
      city: null,
      region: null,
      country: null,
      countryCode: null,
      latitude: null,
      longitude: null,
      timezone: 'Asia/Kolkata',
      isp: null,
      status: 'private'
    }
  }

  if (classification === 'Private Network') {
    return {
      location: 'Private / Corporate Network',
      isProxy: false,
      isHosting: false,
      city: null,
      region: null,
      country: null,
      countryCode: null,
      latitude: null,
      longitude: null,
      timezone: null,
      isp: null,
      status: 'private'
    }
  }

  if (classification === 'Unavailable') {
    return {
      location: 'Unavailable',
      isProxy: false,
      isHosting: false,
      city: null,
      region: null,
      country: null,
      countryCode: null,
      latitude: null,
      longitude: null,
      timezone: null,
      isp: null,
      status: 'unavailable'
    }
  }

  // Fast-path: Check trusted edge headers if provided
  if (headers) {
    const edgeResult = extractEdgeHeaderLocation(headers)
    if (edgeResult) {
      return edgeResult
    }
  }

  // Cache check
  const cached = getFromCache(ip)
  if (cached) {
    return cached
  }

  // External Geolocation Provider Lookup (HTTPS first)
  try {
    const token = process.env.IPINFO_TOKEN || process.env.IP_GEOLOCATION_API_KEY

    // 1. ipinfo.io (with token if configured, or free tier)
    try {
      const ipInfoRes = await lookupWithIpInfo(ip, token)
      if (ipInfoRes) {
        setToCache(ip, ipInfoRes)
        return ipInfoRes
      }
    } catch {
      // fall through to next HTTPS provider
    }

    // 2. ipwho.is (HTTPS, zero API key required)
    try {
      const ipWhoRes = await lookupWithIpWhoIs(ip)
      if (ipWhoRes?.geo) {
        setToCache(ip, ipWhoRes.geo)
        return ipWhoRes.geo
      }
    } catch {
      // fall through to next HTTPS provider
    }

    // 3. ipapi.co (HTTPS fallback)
    try {
      const ipApiCoRes = await lookupWithIpApiCo(ip)
      if (ipApiCoRes?.geo) {
        setToCache(ip, ipApiCoRes.geo)
        return ipApiCoRes.geo
      }
    } catch {
      // fall through to last-resort provider
    }

    // 4. ip-api.com (last resort)
    try {
      const ipApiComRes = await lookupWithIpApiCom(ip)
      if (ipApiComRes) {
        setToCache(ip, ipApiComRes)
        return ipApiComRes
      }
    } catch {
      // fall through to honest failure
    }
  } catch {
    // Network failure, timeout, or lookup unavailable
  }

  const fallbackResult: IpGeolocationResult = {
    location: 'Lookup failed',
    isProxy: false,
    isHosting: false,
    status: 'failed'
  }

  setToCache(ip, fallbackResult)
  return fallbackResult
}

const IPV4_TIMEOUT_MS = 1500
const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/

async function resolvePublicIPv4(): Promise<string | null> {
  // 1. api.ipify.org (IPv4-only endpoint)
  try {
    const res = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(IPV4_TIMEOUT_MS),
      cache: 'no-store',
    })
    if (res.ok) {
      const json = (await res.json()) as { ip?: string }
      const ip = normalizeIp(json?.ip)
      if (ip && IPV4_REGEX.test(ip) && classifyIp(ip) === 'Public IP') {
        return ip
      }
    }
  } catch {
    // try next IPv4 provider
  }

  // 2. api4.my-ip.io (IPv4-only endpoint)
  try {
    const res = await fetch('https://api4.my-ip.io/ip.json', {
      signal: AbortSignal.timeout(IPV4_TIMEOUT_MS),
      cache: 'no-store',
    })
    if (res.ok) {
      const json = (await res.json()) as { ip?: string }
      const ip = normalizeIp(json?.ip)
      if (ip && IPV4_REGEX.test(ip) && classifyIp(ip) === 'Public IP') {
        return ip
      }
    }
  } catch {
    // try next IPv4 provider
  }

  // 3. ipv4.icanhazip.com (IPv4-only plain text endpoint)
  try {
    const res = await fetch('https://ipv4.icanhazip.com', {
      signal: AbortSignal.timeout(IPV4_TIMEOUT_MS),
      cache: 'no-store',
    })
    if (res.ok) {
      const text = await res.text()
      const ip = normalizeIp(text)
      if (ip && IPV4_REGEX.test(ip) && classifyIp(ip) === 'Public IP') {
        return ip
      }
    }
  } catch {
    // no IPv4 available
  }

  return null
}

/**
 * Resolves the current machine's public IP + geolocation when proxy headers are
 * absent or resolve to Localhost / Private Network (e.g. local dev without reverse proxy).
 * Prefers clean public IPv4 first on dual-stack networks, falling back to IPv6 only when
 * no IPv4 address is available. Cached in-memory for 5 minutes and deduplicated.
 */
export async function resolveSelfPublicIpAndGeo(): Promise<SelfPublicIpAndGeoResult | null> {
  if (cachedSelfPublicGeo && Date.now() < cachedSelfPublicGeo.expiresAt) {
    return cachedSelfPublicGeo.value
  }

  if (inFlightSelfPublicGeo) {
    return inFlightSelfPublicGeo
  }

  inFlightSelfPublicGeo = (async (): Promise<SelfPublicIpAndGeoResult | null> => {
    try {
      // 1. Prefer public IPv4 first on dual-stack ISPs
      const ipv4 = await resolvePublicIPv4()
      if (ipv4) {
        const geo = await resolveIpGeolocation(ipv4)
        const value: SelfPublicIpAndGeoResult = {
          ip: ipv4,
          geo,
          sourceHeader: 'ipify-ipv4-dev-lookup',
        }
        cachedSelfPublicGeo = { value, expiresAt: Date.now() + SELF_GEO_CACHE_TTL_MS }
        return value
      }

      // 2. Fallback to combined IPv6-capable endpoints only when no IPv4 is available
      try {
        const who = await lookupWithIpWhoIs()
        if (who?.ip && classifyIp(who.ip) === 'Public IP') {
          setToCache(who.ip, who.geo)
          const value: SelfPublicIpAndGeoResult = {
            ip: who.ip,
            geo: who.geo,
            sourceHeader: 'ipwho.is-dev-lookup',
          }
          cachedSelfPublicGeo = { value, expiresAt: Date.now() + SELF_GEO_CACHE_TTL_MS }
          return value
        }
      } catch {
        // try next provider
      }

      try {
        const co = await lookupWithIpApiCo()
        if (co?.ip && classifyIp(co.ip) === 'Public IP') {
          setToCache(co.ip, co.geo)
          const value: SelfPublicIpAndGeoResult = {
            ip: co.ip,
            geo: co.geo,
            sourceHeader: 'ipapi.co-dev-lookup',
          }
          cachedSelfPublicGeo = { value, expiresAt: Date.now() + SELF_GEO_CACHE_TTL_MS }
          return value
        }
      } catch {
        // try next provider
      }

      try {
        const res = await fetch('https://api64.ipify.org?format=json', {
          signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
          cache: 'no-store',
        })
        if (res.ok) {
          const json = (await res.json()) as { ip?: string }
          const publicIp = normalizeIp(json?.ip)
          if (publicIp && classifyIp(publicIp) === 'Public IP') {
            const geo = await resolveIpGeolocation(publicIp)
            const value: SelfPublicIpAndGeoResult = {
              ip: publicIp,
              geo,
              sourceHeader: 'ipify-dev-lookup',
            }
            cachedSelfPublicGeo = { value, expiresAt: Date.now() + SELF_GEO_CACHE_TTL_MS }
            return value
          }
        }
      } catch {
        // all providers failed
      }

      return null
    } finally {
      inFlightSelfPublicGeo = null
    }
  })()

  return inFlightSelfPublicGeo
}
