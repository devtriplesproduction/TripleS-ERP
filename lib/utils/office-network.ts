import { normalizeIp } from '@/lib/utils/device-parser'

export const DEFAULT_OFFICE_WIFI_IPV4S = ['223.233.87.106'] as const
export const DEFAULT_OFFICE_WIFI_IPV6_PREFIXES = ['2401:4900:1c43:7d91:'] as const

/**
 * 10:15 AM IST = 10 * 60 + 15 = 615 minutes from midnight IST.
 * Clock-ins strictly after 10:15 AM (i.e. >= 10:16 AM, > 615 minutes) are marked late.
 */
export const OFFICE_LATE_THRESHOLD_MINUTES = 10 * 60 + 15

export interface LateClockInEvaluation {
  isOfficeWifi: boolean
  clockInIso: string
  clockInTimeIST: string
  isLateEntry: boolean
  lateByMinutes: number
}

function parseCsvEnv(value: string | undefined): string[] {
  if (!value) return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function getConfiguredOfficeIpv4s(): string[] {
  const envIps = parseCsvEnv(process.env.OFFICE_WIFI_IPS)
  const merged = [...DEFAULT_OFFICE_WIFI_IPV4S, ...envIps]
  return Array.from(
    new Set(
      merged
        .map((ip) => normalizeIp(ip) ?? ip.trim())
        .filter(Boolean)
    )
  )
}

function normalizeIpv6Prefix(prefix: string): string {
  const lower = prefix.trim().toLowerCase()
  if (lower.includes('/') || !lower.includes(':')) return lower
  const trailingColon = lower.endsWith(':')
  const groups = lower
    .split(':')
    .filter((g) => g.length > 0)
    .map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? g.padStart(4, '0') : g))
  return groups.join(':') + (trailingColon ? ':' : '')
}

function getConfiguredOfficeIpv6Prefixes(): string[] {
  const envPrefixes = parseCsvEnv(process.env.OFFICE_WIFI_IPV6_PREFIXES)
  const merged = [...DEFAULT_OFFICE_WIFI_IPV6_PREFIXES, ...envPrefixes]
  return Array.from(
    new Set(
      merged
        .map((prefix) => normalizeIpv6Prefix(prefix))
        .filter(Boolean)
    )
  )
}

/**
 * Expand compressed IPv6 into 8 lowercase 4-hex-digit groups when possible
 * so prefix/CIDR matching works reliably even for compressed forms like ::.
 */
function expandIpv6(ip: string): string | null {
  const lower = ip.toLowerCase()
  if (!lower.includes(':')) return null
  const halves = lower.split('::')
  if (halves.length > 2) return null

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : []
  const right = halves[1] ? halves[1].split(':').filter(Boolean) : []

  const missing = 8 - (left.length + right.length)
  if (halves.length === 1 && left.length !== 8) return null
  if (halves.length === 2 && missing < 0) return null

  const middle = halves.length === 2 ? Array(missing).fill('0000') : []
  const groups = [...left, ...middle, ...right].map((g) => g.padStart(4, '0'))
  if (groups.length !== 8) return null
  return groups.join(':')
}

function matchIpv6Cidr(expandedIp: string, cidr: string): boolean {
  const [rawNet, rawBits] = cidr.split('/')
  const bits = Number(rawBits)
  if (!rawNet || !Number.isInteger(bits) || bits < 0 || bits > 128) return false

  const expandedNet = expandIpv6(rawNet)
  if (!expandedNet) return false

  const ipHex = expandedIp.replace(/:/g, '')
  const netHex = expandedNet.replace(/:/g, '')
  const fullNibbles = Math.floor(bits / 4)
  if (ipHex.slice(0, fullNibbles) !== netHex.slice(0, fullNibbles)) return false

  const remBits = bits % 4
  if (remBits === 0) return true
  const mask = (0xf << (4 - remBits)) & 0xf
  const ipNibble = parseInt(ipHex[fullNibbles], 16)
  const netNibble = parseInt(netHex[fullNibbles], 16)
  return (ipNibble & mask) === (netNibble & mask)
}

function matchIpv4Cidr(ip: string, cidr: string): boolean {
  const [net, rawBits] = cidr.split('/')
  const bits = Number(rawBits)
  if (!net || !Number.isInteger(bits) || bits < 0 || bits > 32) return false
  const toInt = (addr: string) => {
    const parts = addr.split('.').map(Number)
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null
    return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0)
  }
  const ipInt = toInt(ip)
  const netInt = toInt(net)
  if (ipInt === null || netInt === null) return false
  if (bits === 0) return true
  const mask = (~((1 << (32 - bits)) - 1)) >>> 0
  return (ipInt & mask) === (netInt & mask)
}

/**
 * Checks whether an IP address belongs to the Office Wi-Fi network
 * (`Airtel_Triple S Production` public IPv4 or /64 IPv6 prefix, plus optional env overrides).
 */
export function isOfficeWifiIp(ip?: string | null): boolean {
  const normalized = normalizeIp(ip)
  if (!normalized) return false

  const lowerIp = normalized.toLowerCase()
  const ipv4Entries = getConfiguredOfficeIpv4s()
  for (const entry of ipv4Entries) {
    if (entry.includes('/')) {
      if (!lowerIp.includes(':') && matchIpv4Cidr(lowerIp, entry)) return true
    } else if (lowerIp === entry.toLowerCase()) {
      return true
    }
  }

  if (lowerIp.includes(':')) {
    const expanded = expandIpv6(lowerIp)
    const ipv6Prefixes = getConfiguredOfficeIpv6Prefixes()
    for (const prefix of ipv6Prefixes) {
      if (prefix.includes('/')) {
        if (expanded && matchIpv6Cidr(expanded, prefix)) return true
      } else {
        const normalizedPrefix = prefix.endsWith(':') ? prefix : prefix
        if (lowerIp.startsWith(normalizedPrefix)) return true
        if (expanded && expanded.startsWith(normalizedPrefix)) return true
      }
    }
  }

  return false
}

/**
 * Extracts minutes from midnight in Asia/Kolkata (0..1439) for an ISO timestamp.
 */
export function getClockInISTMinutes(clockInIso: string): number | null {
  if (!clockInIso) return null
  const date = new Date(clockInIso)
  if (Number.isNaN(date.getTime())) return null

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(date)

  const rawHour = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10)
  const minute = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10)
  const hour = rawHour === 24 ? 0 : rawHour
  return hour * 60 + minute
}

/**
 * Formats an ISO timestamp as a crisp 12-hour IST string, e.g. "10:24 AM".
 */
export function formatClockInIST(clockInIso?: string | null): string {
  if (!clockInIso) return ''
  const date = new Date(clockInIso)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

/**
 * Evaluates whether a clock-in timestamp is a Late Entry under the Office Wi-Fi rule:
 * - Only applies when connected to Office Wi-Fi (`isOfficeWifi === true`).
 * - Strictly after 10:15 AM IST (i.e. 10:16 AM onward, > 615 minutes from midnight IST)
 *   marks `isLateEntry = true` and computes `lateByMinutes = istMinutes - 615`.
 */
export function evaluateLateClockInIST(
  clockInIso: string,
  ip?: string | null
): LateClockInEvaluation {
  const isOfficeWifi = isOfficeWifiIp(ip)
  const clockInTimeIST = formatClockInIST(clockInIso)
  const istMinutes = getClockInISTMinutes(clockInIso)

  if (!isOfficeWifi || istMinutes === null) {
    return {
      isOfficeWifi,
      clockInIso,
      clockInTimeIST,
      isLateEntry: false,
      lateByMinutes: 0,
    }
  }

  const diff = istMinutes - OFFICE_LATE_THRESHOLD_MINUTES
  const isLateEntry = diff > 0

  return {
    isOfficeWifi,
    clockInIso,
    clockInTimeIST,
    isLateEntry,
    lateByMinutes: isLateEntry ? diff : 0,
  }
}
