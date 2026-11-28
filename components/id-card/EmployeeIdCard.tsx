'use client'

import React, { useState } from 'react'
import Image from 'next/image'
import { cn } from '@/lib/utils'

export interface EmployeeIdCardData {
  id?: string
  firstName?: string
  lastName?: string
  fullName?: string
  employeeId?: string
  designation?: string
  department?: string
  division?: string
  dob?: string
  joiningDate?: string
  bloodGroup?: string
  phone?: string
  email?: string
  emergencyContact?: string
  profilePhoto?: string | null
  status?: string
  workLocation?: string
  role?: string
}

export interface CompanyCardSettings {
  companyName?: string
  companyAddress?: string
  contactEmail?: string
  contactPhone?: string
  website?: string
  logoUrl?: string
}

interface EmployeeIdCardProps {
  employee: EmployeeIdCardData
  company?: CompanyCardSettings
  theme?: 'dark' | 'light'
  isFlipped?: boolean
  onFlip?: () => void
  interactive?: boolean
  className?: string
  staticFace?: 'front' | 'back'
}

export const DEFAULT_COMPANY: CompanyCardSettings = {
  companyName: 'Triple S Production',
  companyAddress: 'Industrial Area Phase II, Okhla, New Delhi 110020, India',
  contactEmail: 'hr@triplesproduction.com',
  contactPhone: '+91 8956183973',
  website: 'www.triplesproduction.com',
  logoUrl: '/logo.png',
}

/**
 * Robust Emergency Contact parser
 */
export function parseEmergencyContactDetails(contactInput?: unknown) {
  const fallback = { name: 'HR Desk', relation: 'Office', phone: '+91 8956183973' }
  if (!contactInput) return fallback

  // If already an object (e.g. parsed object)
  if (typeof contactInput === 'object') {
    const obj = contactInput as Record<string, any>
    const name = String(obj.name || obj.emergency_name || obj.contact_name || obj.fullName || '').trim()
    const relation = String(obj.relationship || obj.relation || obj.emergency_relationship || '').trim()
    const phone = String(obj.phone || obj.emergency_phone || obj.mobile || obj.phoneNumber || obj.contact_number || '').trim()

    if (name || relation || phone) {
      return {
        name: name || fallback.name,
        relation: relation || fallback.relation,
        phone: phone && !phone.includes('{') ? phone : fallback.phone,
      }
    }
    return fallback
  }

  if (typeof contactInput !== 'string') return fallback

  const trimmed = contactInput.trim()
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined' || trimmed === '{}') {
    return fallback
  }

  // Handle JSON string (e.g. '{"name":"Ramesh Sawant","relationship":"Father","phone":"9834009467"}')
  if (trimmed.startsWith('{') || (trimmed.startsWith('"{') && trimmed.endsWith('}"'))) {
    try {
      let unescaped = trimmed
      if (unescaped.startsWith('"{') && unescaped.endsWith('}"')) {
        unescaped = JSON.parse(unescaped)
      }
      const parsed = typeof unescaped === 'string' ? JSON.parse(unescaped) : unescaped
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const name = String(parsed.name || parsed.emergency_name || parsed.contact_name || parsed.fullName || '').trim()
        const relation = String(parsed.relationship || parsed.relation || parsed.emergency_relationship || '').trim()
        const phone = String(parsed.phone || parsed.emergency_phone || parsed.mobile || parsed.phoneNumber || parsed.contact_number || '').trim()

        if (name || relation || phone) {
          return {
            name: name || fallback.name,
            relation: relation || fallback.relation,
            phone: phone && !phone.includes('{') ? phone : fallback.phone,
          }
        }
        return fallback
      }
    } catch {
      // Regex fallback for malformed JSON strings containing key-value pairs
      const nameMatch = trimmed.match(/"(?:name|emergency_name|contact_name)"\s*:\s*"([^"]+)"/i)
      const relMatch = trimmed.match(/"(?:relationship|relation|emergency_relationship)"\s*:\s*"([^"]+)"/i)
      const phoneMatch = trimmed.match(/"(?:phone|emergency_phone|mobile|phoneNumber|contact_number)"\s*:\s*"([^"]+)"/i)
      if (nameMatch || relMatch || phoneMatch) {
        return {
          name: nameMatch ? nameMatch[1].trim() : fallback.name,
          relation: relMatch ? relMatch[1].trim() : fallback.relation,
          phone: phoneMatch && !phoneMatch[1].includes('{') ? phoneMatch[1].trim() : fallback.phone,
        }
      }
    }
  }

  // Handle delimiter ' - '
  if (trimmed.includes(' - ')) {
    const parts = trimmed.split(' - ').map((p) => p.trim())
    if (parts.length >= 3) {
      return {
        name: parts[0] || fallback.name,
        relation: parts[1] || fallback.relation,
        phone: parts.slice(2).join(' - ') || fallback.phone,
      }
    } else if (parts.length === 2) {
      const isFirstMobile = /^[+\d\s()-]+$/.test(parts[0])
      if (isFirstMobile) {
        return { name: fallback.name, relation: parts[1] || fallback.relation, phone: parts[0] }
      }
      return { name: parts[0], relation: fallback.relation, phone: parts[1] }
    }
  }

  // Handle delimiter '-'
  const parts = trimmed.split('-').map((p) => p.trim())
  if (parts.length >= 3 && !trimmed.startsWith('+')) {
    return {
      name: parts[0] || fallback.name,
      relation: parts[1] || fallback.relation,
      phone: parts.slice(2).join('-') || fallback.phone,
    }
  }

  // Avoid placing raw JSON curly braces into phone
  const cleanPhone = (trimmed.includes('{') || trimmed.includes('}')) ? fallback.phone : trimmed

  return { name: fallback.name, relation: fallback.relation, phone: cleanPhone || fallback.phone }
}

export function formatBadgeDate(dateStr?: string) {
  if (!dateStr || dateStr === '-' || dateStr === 'N/A') return 'N/A'
  try {
    const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
    let d: Date
    if (isoMatch) {
      d = new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10))
    } else {
      d = new Date(dateStr)
    }
    if (isNaN(d.getTime())) return dateStr
    const month = d.getMonth() + 1
    const day = d.getDate()
    const year = d.getFullYear()
    return `${month}/${day}/${year}`
  } catch {
    return dateStr
  }
}

export function calculateExpiryDate(joiningDateStr?: string) {
  try {
    let base = new Date()
    if (joiningDateStr) {
      const isoMatch = joiningDateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (isoMatch) {
        base = new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10))
      } else {
        base = new Date(joiningDateStr)
      }
    }
    const validBase = isNaN(base.getTime()) ? new Date() : base
    const exp = new Date(validBase)
    exp.setFullYear(exp.getFullYear() + 4)
    const month = (exp.getMonth() + 1).toString().padStart(2, '0')
    const year = exp.getFullYear()
    return `${month}/${year}`
  } catch {
    return '12/2030'
  }
}

/**
 * Modern stylized QR Code Matrix (Matching reference design)
 */
function IdBadgeQRCode({ className }: { className?: string }) {
  return (
    <div className={cn('w-10 h-10 flex items-center justify-center shrink-0', className)}>
      <svg viewBox="0 0 40 40" className="w-full h-full fill-current">
        {/* Top-left position marker */}
        <rect x="2" y="2" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="7" cy="7" r="2" />
        {/* Top-right position marker */}
        <rect x="28" y="2" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="33" cy="7" r="2" />
        {/* Bottom-left position marker */}
        <rect x="2" y="28" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="7" cy="33" r="2" />
        {/* Dot pattern */}
        <circle cx="17.5" cy="7" r="1.8" />
        <circle cx="20" cy="20" r="2.2" />
        <circle cx="33" cy="20" r="1.8" />
        <circle cx="20" cy="33" r="1.8" />
        <circle cx="33" cy="33" r="1.8" />
      </svg>
    </div>
  )
}

export function EmployeeIdCard({
  employee,
  company = DEFAULT_COMPANY,
  theme,
  isFlipped: controlledFlipped,
  onFlip,
  interactive = true,
  className,
  staticFace,
}: EmployeeIdCardProps) {
  const [internalFlipped, setInternalFlipped] = useState(false)
  const [imageError, setImageError] = useState(false)
  const isFlipped = controlledFlipped !== undefined ? controlledFlipped : internalFlipped

  React.useEffect(() => {
    setImageError(false)
  }, [employee.profilePhoto])

  const handleCardClick = () => {
    if (!interactive || staticFace) return
    if (onFlip) {
      onFlip()
    } else {
      setInternalFlipped(!internalFlipped)
    }
  }

  const fullName =
    employee.fullName ||
    [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||
    'Staff Member'

  const employeeCode = employee.employeeId || employee.id || 'EMP-007'
  const department = employee.department || 'Development'
  const joinedDate = formatBadgeDate(employee.joiningDate) || '6/14/2026'
  const location = employee.workLocation || 'OFFICE'
  const expiryDate = calculateExpiryDate(employee.joiningDate)
  const emergency = parseEmergencyContactDetails(employee.emergencyContact || employee.phone)

  // Reference alphanumeric token
  const refCode = (employee.id || employeeCode)
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 8)
    .toUpperCase() || 'B9EFCBDA'

  const initials = fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()

  // Theme-responsive styling for light (white theme) and dark (black theme)
  const isDark = theme === 'dark'
  const isLight = theme === 'light'

  // Card background & borders
  const cardContainerClass = isDark
    ? 'bg-[#121316] text-white border border-zinc-800/90 shadow-2xl'
    : isLight
    ? 'bg-white text-zinc-900 border border-zinc-200 shadow-xl'
    : 'bg-white dark:bg-[#121316] text-zinc-900 dark:text-white border border-zinc-200/90 dark:border-zinc-800/90 shadow-xl dark:shadow-2xl'

  // Top header bar: black header in light theme, white header in dark theme
  const headerClass = isDark
    ? 'h-12 bg-white text-black px-5 flex items-center justify-between shrink-0 border-b border-zinc-200'
    : isLight
    ? 'h-12 bg-black text-white px-5 flex items-center justify-between shrink-0 border-b border-zinc-800'
    : 'h-12 bg-black text-white dark:bg-white dark:text-black px-5 flex items-center justify-between shrink-0 border-b border-zinc-800 dark:border-zinc-200 transition-colors'

  const headerTitleClass = isDark
    ? 'text-black'
    : isLight
    ? 'text-white'
    : 'text-white dark:text-black'

  const headerBadgeClass = isDark
    ? 'text-zinc-700'
    : isLight
    ? 'text-zinc-300'
    : 'text-zinc-300 dark:text-zinc-700'

  // Photo frame
  const photoFrameClass = isDark
    ? 'border-zinc-700/60 bg-zinc-850 shadow-md'
    : isLight
    ? 'border-zinc-200 bg-zinc-100 shadow-sm'
    : 'border-zinc-200 dark:border-zinc-700/60 bg-zinc-100 dark:bg-zinc-850 shadow-sm dark:shadow-md'

  const photoInitialsClass = isDark
    ? 'text-zinc-300 bg-gradient-to-br from-zinc-800 to-zinc-900'
    : isLight
    ? 'text-zinc-700 bg-zinc-100'
    : 'text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-gradient-to-br dark:from-zinc-800 dark:to-zinc-900'

  // Text values and labels
  const textPrimaryClass = isDark
    ? 'text-white'
    : isLight
    ? 'text-zinc-900'
    : 'text-zinc-900 dark:text-white'

  const textMutedClass = isDark
    ? 'text-zinc-400'
    : isLight
    ? 'text-zinc-500'
    : 'text-zinc-500 dark:text-zinc-400'

  const textSubtleClass = isDark
    ? 'text-zinc-300'
    : isLight
    ? 'text-zinc-700'
    : 'text-zinc-700 dark:text-zinc-300'

  const employeeBadgeClass = isDark
    ? 'text-emerald-400'
    : isLight
    ? 'text-emerald-600'
    : 'text-emerald-600 dark:text-emerald-400'

  // Bottom strips
  const bottomStripClass = isDark
    ? 'bg-[#0c0d10] border-zinc-800/80'
    : isLight
    ? 'bg-zinc-50 border-zinc-200'
    : 'bg-zinc-50 dark:bg-[#0c0d10] border-zinc-200 dark:border-zinc-800/80'

  const qrColorClass = isDark
    ? 'text-white'
    : isLight
    ? 'text-zinc-900'
    : 'text-zinc-900 dark:text-white'

  const validThruPillClass = isDark
    ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
    : isLight
    ? 'bg-white border-zinc-200 text-zinc-600 shadow-2xs'
    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 shadow-2xs dark:shadow-none'

  const signatureCardClass = isDark
    ? 'bg-white text-zinc-900'
    : isLight
    ? 'bg-white border border-zinc-200 text-zinc-900 shadow-xs'
    : 'bg-white border border-zinc-200 dark:border-transparent text-zinc-900 shadow-xs dark:shadow-sm'

  // Back side styling
  const sectionTitleClass = isDark
    ? 'text-xs font-bold uppercase tracking-wider text-zinc-300 block'
    : isLight
    ? 'text-xs font-bold uppercase tracking-wider text-zinc-500 block'
    : 'text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-300 block'

  const digitalSigStripClass = isDark
    ? 'bg-white text-zinc-600 border-zinc-200 shadow-sm'
    : isLight
    ? 'bg-zinc-50 text-zinc-600 border-zinc-200 shadow-xs'
    : 'bg-zinc-50 dark:bg-white text-zinc-600 border-zinc-200 shadow-xs dark:shadow-sm'

  const renderFrontContent = () => (
    <>
      {/* Top Brand Header Bar: Theme-Responsive Monochrome */}
      <div className={headerClass}>
        <div className="flex items-center gap-2">
          <span className={cn('text-lg font-black tracking-tight leading-none', headerTitleClass)}>
            {company.companyName || 'Triple S Production'}
          </span>
        </div>
        <span className={cn('text-[10px] font-mono font-bold tracking-[0.22em] uppercase', headerBadgeClass)}>
          AGENCY PERSONNEL
        </span>
      </div>

      {/* Main Body (Left Photo, Right Grid) */}
      <div className="flex-1 px-5 pt-4 pb-2 flex items-start gap-5">
        {/* Photo Container */}
        <div className={cn('w-[100px] h-[112px] rounded-2xl overflow-hidden shrink-0 border', photoFrameClass)}>
          {employee.profilePhoto && !imageError ? (
            <img
              src={employee.profilePhoto}
              alt={fullName}
              onError={() => setImageError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className={cn('w-full h-full flex items-center justify-center font-bold text-2xl tracking-wider', photoInitialsClass)}>
              <span>{initials}</span>
            </div>
          )}
        </div>

        {/* Information Core */}
        <div className="flex-1 min-w-0 text-left">
          <h2 className={cn('text-xl font-bold tracking-tight leading-tight truncate', textPrimaryClass)}>
            {fullName}
          </h2>
          <span className={cn('inline-block text-[11px] font-extrabold tracking-wider uppercase mt-0.5', employeeBadgeClass)}>
            EMPLOYEE
          </span>

          {/* 2x2 Details Grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 mt-2.5 text-left">
            {/* ID Number */}
            <div className="min-w-0">
              <span className={cn('text-[8.5px] uppercase font-bold tracking-wider block', textMutedClass)}>
                ID NUMBER
              </span>
              <span className={cn('text-xs font-bold font-mono break-all block leading-tight mt-0.5 truncate', textPrimaryClass)}>
                {employeeCode}
              </span>
            </div>

            {/* Department */}
            <div className="min-w-0">
              <span className={cn('text-[8.5px] uppercase font-bold tracking-wider block', textMutedClass)}>
                DEPARTMENT
              </span>
              <span className={cn('text-xs font-semibold block mt-0.5 truncate', textPrimaryClass)}>
                {department}
              </span>
            </div>

            {/* Joined */}
            <div className="min-w-0">
              <span className={cn('text-[8.5px] uppercase font-bold tracking-wider block', textMutedClass)}>
                JOINED
              </span>
              <span className={cn('text-xs font-semibold block mt-0.5', textPrimaryClass)}>
                {joinedDate}
              </span>
            </div>

            {/* Location */}
            <div className="min-w-0">
              <span className={cn('text-[8.5px] uppercase font-bold tracking-wider block', textMutedClass)}>
                LOCATION
              </span>
              <span className={cn('text-xs font-semibold uppercase block mt-0.5', textPrimaryClass)}>
                {location}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Lower Strip: QR Code, Valid Thru, and Authorized Signature */}
      <div className={cn('h-16 px-5 border-t flex items-center justify-between shrink-0', bottomStripClass)}>
        {/* Left QR Pattern */}
        <IdBadgeQRCode className={qrColorClass} />

        {/* Right Meta (Valid Thru + White Signature Box) */}
        <div className="flex items-center gap-3">
          {/* Valid Thru Pill */}
          <div className={cn('px-3 py-1 rounded-md border text-[10.5px] font-mono flex items-center gap-1.5', validThruPillClass)}>
            <span>VALID THRU</span>
            <span className={cn('font-bold', textPrimaryClass)}>{expiryDate}</span>
          </div>

          {/* White Signature Card */}
          <div className={cn('rounded-lg px-5 py-1.5 text-center', signatureCardClass)}>
            <span className="font-serif italic text-base font-bold text-zinc-900 leading-tight block">
              Triple S Admin
            </span>
            <span className="text-[7.5px] font-black uppercase tracking-wider text-zinc-600 block mt-0.5">
              AUTHORIZED SIGNATURE
            </span>
          </div>
        </div>
      </div>
    </>
  )

  const renderBackContent = () => (
    <>
      {/* Top Brand Header Bar: Theme-Responsive Monochrome */}
      <div className={headerClass}>
        <div className="flex items-center gap-2">
          <span className={cn('text-lg font-black tracking-tight leading-none', headerTitleClass)}>
            {company.companyName || 'Triple S Production'}
          </span>
        </div>
        <span className={cn('text-[10px] font-mono font-bold tracking-[0.22em] uppercase', headerBadgeClass)}>
          AGENCY PERSONNEL
        </span>
      </div>

      {/* Back Core Body */}
      <div className="flex-1 px-5 py-3.5 flex flex-col justify-between text-left">
        {/* Section Header */}
        <div>
          <span className={sectionTitleClass}>
            EMERGENCY CONTACT
          </span>

          {/* Emergency Contact Data */}
          <div className="mt-2.5">
            <div className="min-w-0">
              <span className={cn('text-[8.5px] uppercase font-bold tracking-wider block', textMutedClass)}>
                CONTACT NAME / PHONE
              </span>
              {emergency.name && emergency.name !== 'HR Desk' ? (
                <div className="mt-0.5">
                  <span className={cn('text-xs font-bold block truncate', textPrimaryClass)}>
                    {emergency.name}
                    {emergency.relation && emergency.relation !== 'Office' ? (
                      <span className={cn('font-normal ml-1', textMutedClass)}>({emergency.relation})</span>
                    ) : null}
                  </span>
                  <span className={cn('text-[11px] font-mono font-semibold block', textSubtleClass)}>
                    {emergency.phone || company.contactPhone || '+91 8956183973'}
                  </span>
                </div>
              ) : (
                <span className={cn('text-xs font-bold block mt-0.5 font-mono', textPrimaryClass)}>
                  {emergency.phone || company.contactPhone || '+91 8956183973'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Digital Signature Strip */}
        <div className={cn('w-full rounded-md py-2 px-3 text-center text-xs font-medium italic', digitalSigStripClass)}>
          Authorizing Digital Signature...
        </div>

        {/* Legal / Property Disclaimer */}
        <p className={cn('text-[9.5px] leading-relaxed text-left', textMutedClass)}>
          This ID remains property of {company.companyName || 'Triple S Production'}. If found, please return to HR or contact{' '}
          {emergency.phone || company.contactPhone || '+91 8956183973'}. Unauthorized use is prohibited.
        </p>
      </div>

      {/* Lower Strip: QR Code & Reference Code */}
      <div className={cn('h-14 px-5 border-t flex items-center justify-between shrink-0', bottomStripClass)}>
        {/* Left QR Pattern */}
        <IdBadgeQRCode className={qrColorClass} />

        {/* Right Reference Token */}
        <span className="text-xs font-mono font-bold tracking-widest text-zinc-500 uppercase">
          REF: {refCode}
        </span>
      </div>
    </>
  )

  // Standalone flat front card (used for direct printing / export)
  if (staticFace === 'front') {
    return (
      <div
        className={cn(
          'relative rounded-[22px] overflow-hidden flex flex-col justify-between shrink-0 select-none',
          cardContainerClass,
          className
        )}
        style={{ width: '540px', maxWidth: '100%', height: '330px' }}
      >
        {renderFrontContent()}
      </div>
    )
  }

  // Standalone flat back card (used for direct printing / export - NEVER mirrored!)
  if (staticFace === 'back') {
    return (
      <div
        className={cn(
          'relative rounded-[22px] overflow-hidden flex flex-col justify-between shrink-0 select-none',
          cardContainerClass,
          className
        )}
        style={{ width: '540px', maxWidth: '100%', height: '330px' }}
      >
        {renderBackContent()}
      </div>
    )
  }

  return (
    <div
      onClick={handleCardClick}
      className={cn(
        'relative select-none [perspective:1200px] shrink-0',
        interactive ? 'cursor-pointer' : 'cursor-default',
        className
      )}
      style={{ width: '540px', maxWidth: '100%', height: '330px' }}
      title={interactive ? 'Click to flip card' : undefined}
    >
      <div
        className={cn(
          'relative w-full h-full duration-700 [transform-style:preserve-3d] transition-transform rounded-[22px]',
          isFlipped ? '[transform:rotateY(180deg)]' : ''
        )}
      >
        {/* ================================================================= */}
        {/* FRONT SIDE (LANDSCAPE)                                            */}
        {/* ================================================================= */}
        <div
          className={cn(
            'absolute inset-0 w-full h-full rounded-[22px] overflow-hidden flex flex-col justify-between',
            cardContainerClass
          )}
          style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
        >
          {renderFrontContent()}
        </div>

        {/* ================================================================= */}
        {/* BACK SIDE (LANDSCAPE)                                             */}
        {/* ================================================================= */}
        <div
          className={cn(
            'absolute inset-0 w-full h-full rounded-[22px] overflow-hidden flex flex-col justify-between [transform:rotateY(180deg)]',
            cardContainerClass
          )}
          style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
        >
          {renderBackContent()}
        </div>
      </div>
    </div>
  )
}
