import { describe, it, expect, afterEach } from 'vitest'
import {
  isOfficeWifiIp,
  evaluateLateClockInIST,
  formatClockInIST,
} from '@/lib/utils/office-network'

describe('Office Wi-Fi IP Detection & Late Entry Evaluation', () => {
  const originalIps = process.env.OFFICE_WIFI_IPS
  const originalPrefixes = process.env.OFFICE_WIFI_IPV6_PREFIXES

  afterEach(() => {
    if (originalIps === undefined) delete process.env.OFFICE_WIFI_IPS
    else process.env.OFFICE_WIFI_IPS = originalIps

    if (originalPrefixes === undefined) delete process.env.OFFICE_WIFI_IPV6_PREFIXES
    else process.env.OFFICE_WIFI_IPV6_PREFIXES = originalPrefixes
  })

  it('matches default Office Wi-Fi IPv4 and IPv6 /64 prefix', () => {
    expect(isOfficeWifiIp('223.233.87.106')).toBe(true)
    expect(isOfficeWifiIp('::ffff:223.233.87.106')).toBe(true)
    expect(isOfficeWifiIp('223.233.87.106:54321')).toBe(true)
    expect(isOfficeWifiIp('2401:4900:1c43:7d91:e1f0:8629:6698:fed9')).toBe(true)
    expect(isOfficeWifiIp('2401:4900:1c43:7d91::1')).toBe(true)
  })

  it('rejects non-office IPs and empty values', () => {
    expect(isOfficeWifiIp('49.36.120.45')).toBe(false)
    expect(isOfficeWifiIp('2401:4900:1c43:9999::1')).toBe(false)
    expect(isOfficeWifiIp('127.0.0.1')).toBe(false)
    expect(isOfficeWifiIp(null)).toBe(false)
    expect(isOfficeWifiIp(undefined)).toBe(false)
    expect(isOfficeWifiIp('')).toBe(false)
  })

  it('supports OFFICE_WIFI_IPS and OFFICE_WIFI_IPV6_PREFIXES env overrides', () => {
    process.env.OFFICE_WIFI_IPS = '198.51.100.25'
    process.env.OFFICE_WIFI_IPV6_PREFIXES = '2001:db8:abcd:0012:'

    expect(isOfficeWifiIp('198.51.100.25')).toBe(true)
    expect(isOfficeWifiIp('2001:db8:abcd:12::42')).toBe(true)
    // Defaults remain active
    expect(isOfficeWifiIp('223.233.87.106')).toBe(true)
  })

  it('treats 10:15 AM IST on Office Wi-Fi as on-time (not late)', () => {
    // 10:15 AM IST = 04:45 UTC
    const clockIn1015 = '2026-12-23T04:45:00.000Z'
    const res = evaluateLateClockInIST(clockIn1015, '223.233.87.106')
    expect(res.isOfficeWifi).toBe(true)
    expect(res.isLateEntry).toBe(false)
    expect(res.lateByMinutes).toBe(0)
    expect(res.clockInTimeIST).toBe('10:15 AM')
  })

  it('marks 10:16 AM IST on Office Wi-Fi as Late Entry (+1m)', () => {
    // 10:16 AM IST = 04:46 UTC
    const clockIn1016 = '2026-12-23T04:46:00.000Z'
    const res = evaluateLateClockInIST(clockIn1016, '223.233.87.106')
    expect(res.isOfficeWifi).toBe(true)
    expect(res.isLateEntry).toBe(true)
    expect(res.lateByMinutes).toBe(1)
    expect(res.clockInTimeIST).toBe('10:16 AM')
  })

  it('marks 10:24 AM IST on Office IPv6 as Late Entry (+9m)', () => {
    // 10:24 AM IST = 04:54 UTC
    const clockIn1024 = '2026-12-23T04:54:00.000Z'
    const res = evaluateLateClockInIST(clockIn1024, '2401:4900:1c43:7d91:e1f0:8629:6698:fed9')
    expect(res.isOfficeWifi).toBe(true)
    expect(res.isLateEntry).toBe(true)
    expect(res.lateByMinutes).toBe(9)
    expect(res.clockInTimeIST).toBe('10:24 AM')
  })

  it('does not mark 10:45 AM IST on non-office IP as Late Entry', () => {
    // 10:45 AM IST = 05:15 UTC
    const clockIn1045 = '2026-12-23T05:15:00.000Z'
    const res = evaluateLateClockInIST(clockIn1045, '49.36.120.45')
    expect(res.isOfficeWifi).toBe(false)
    expect(res.isLateEntry).toBe(false)
    expect(res.lateByMinutes).toBe(0)
    expect(res.clockInTimeIST).toBe('10:45 AM')
    expect(formatClockInIST(clockIn1045)).toBe('10:45 AM')
  })
})
