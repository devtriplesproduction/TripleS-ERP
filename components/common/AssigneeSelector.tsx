'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  User,
  Plus,
  X,
  Search,
  Check,
  Loader2,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { AssignableEmployee, getAssignableEmployees } from '@/lib/actions/team'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { formatRemainingHoursBadge, type MemberAvailabilityInfo } from '@/lib/utils/task-hours'
import { cn } from '@/lib/utils'

export interface AssignablePerson {
  id: string
  name: string
  employee_id?: string | null
  department?: string | null
  designation?: string | null
  profile_photo?: string | null
  employment_status?: string | null
  employment_type?: string | null
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  role?: string | null
}

export interface AssigneeSelectorProps {
  /** List of assignable employees / members. If omitted, loads via getAssignableEmployees() */
  employees?: AssignablePerson[]
  /** Whether to operate in single-selection mode */
  single?: boolean
  /** Single-select value (convenience prop) */
  value?: string
  /** Single-select change handler (convenience prop) */
  onValueChange?: (value: string) => void
  /** Multi-select values (or single array value) */
  selectedAssignees?: string[]
  /** Multi-select change handler */
  onChange?: (selected: string[]) => void
  disabled?: boolean
  disableAddButton?: boolean
  isLoading?: boolean
  label?: string
  subLabel?: string
  required?: boolean
  hideLabel?: boolean
  compact?: boolean
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  popoverAlign?: 'start' | 'center' | 'end'
  className?: string
  /** Optional ID of the project manager to display a Manager badge on their chip */
  managerId?: string | null
  /** Optional per-member daily availability info keyed by user ID */
  memberAvailability?: Record<string, MemberAvailabilityInfo>
  /** Optional callback when selecting a member is blocked due to capacity limit */
  onBlockedSelect?: (emp: AssignablePerson, info: MemberAvailabilityInfo) => void
  /** Optional fallback for edit mode where existing task assignees or project members may not be in employees list */
  taskAssigneesFallback?: Array<{
    user_id: string
    profile?: { first_name?: string | null; last_name?: string | null; profile_photo?: string | null; designation?: string | null; department?: string | null } | null
    employee_name?: string | null
    avatar_url?: string | null
  }>
  membersFallback?: Array<{
    user_id: string
    profile?: { first_name?: string | null; last_name?: string | null; profile_photo?: string | null; designation?: string | null; department?: string | null } | null
    employee_name?: string | null
    avatar_url?: string | null
  }>
}

export function AssigneeSelector({
  employees: propEmployees,
  single = false,
  value,
  onValueChange,
  selectedAssignees: propSelectedAssignees,
  onChange,
  disabled = false,
  disableAddButton = false,
  isLoading: propIsLoading,
  label = 'ASSIGN MEMBERS',
  subLabel,
  required = false,
  hideLabel = false,
  compact = false,
  placeholder,
  searchPlaceholder = 'Search members...',
  emptyMessage = 'No team members found.',
  popoverAlign = 'start',
  className,
  managerId,
  memberAvailability,
  onBlockedSelect,
  taskAssigneesFallback,
  membersFallback,
}: AssigneeSelectorProps) {
  const effectiveFallback = membersFallback || taskAssigneesFallback
  const [internalEmployees, setInternalEmployees] = useState<AssignablePerson[]>([])
  const [isFetchingInternal, setIsFetchingInternal] = useState(false)
  const [isPopoverOpen, setIsPopoverOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  // Compute selected IDs taking into account single value or selectedAssignees array
  const effectiveSelected = useMemo<string[]>(() => {
    if (value !== undefined) {
      return value ? [value] : []
    }
    if (propSelectedAssignees !== undefined) {
      return Array.from(new Set(propSelectedAssignees.filter(Boolean)))
    }
    return []
  }, [value, propSelectedAssignees])

  // If employees prop is not provided (undefined), load from getAssignableEmployees.
  // CRITICAL: If propEmployees is provided (even if []), DO NOT fetch org-wide employees to prevent project data leakage.
  useEffect(() => {
    if (propEmployees !== undefined) {
      setInternalEmployees(propEmployees)
    } else {
      setIsFetchingInternal(true)
      getAssignableEmployees()
        .then((res) => {
          if (res.success && res.data) {
            setInternalEmployees(res.data)
          }
        })
        .finally(() => {
          setIsFetchingInternal(false)
        })
    }
  }, [propEmployees])

  // Listen for employee status changes across the ERP if using internal employees
  useEffect(() => {
    if (propEmployees !== undefined) return

    const handleStatusChanged = () => {
      getAssignableEmployees().then((res) => {
        if (res.success && res.data) {
          setInternalEmployees(res.data)
        }
      })
    }
    window.addEventListener('employee-status-changed', handleStatusChanged)
    return () => {
      window.removeEventListener('employee-status-changed', handleStatusChanged)
    }
  }, [propEmployees])

  const effectiveEmployees = propEmployees !== undefined ? propEmployees : internalEmployees
  const isLoading = propIsLoading !== undefined ? propIsLoading : isFetchingInternal

  // Filtered employees by search query
  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return effectiveEmployees
    return effectiveEmployees.filter((emp) => {
      const name = (emp.name || '').toLowerCase()
      const designation = (emp.designation || '').toLowerCase()
      const department = (emp.department || '').toLowerCase()
      const empId = (emp.employee_id || '').toLowerCase()
      const email = (emp.email || '').toLowerCase()
      return (
        name.includes(q) ||
        designation.includes(q) ||
        department.includes(q) ||
        empId.includes(q) ||
        email.includes(q)
      )
    })
  }, [effectiveEmployees, searchQuery])

  // Selection handler
  const handleToggleAssignee = (empId: string) => {
    if (disabled) return

    const isAlreadySelected = effectiveSelected.includes(empId)
    if (!isAlreadySelected && memberAvailability && memberAvailability[empId]?.exceedsLimit) {
      const emp = effectiveEmployees.find((e) => e.id === empId)
      if (emp) {
        onBlockedSelect?.(emp, memberAvailability[empId])
      }
      return
    }

    if (single) {
      const next = isAlreadySelected ? [] : [empId]
      const nextVal = isAlreadySelected ? '' : empId

      onChange?.(next)
      onValueChange?.(nextVal)
      setIsPopoverOpen(false)
    } else {
      const next = isAlreadySelected
        ? effectiveSelected.filter((id) => id !== empId)
        : Array.from(new Set([...effectiveSelected, empId]))

      onChange?.(next)
      onValueChange?.(next[0] || '')
    }
  }

  const handleSelectAllFiltered = () => {
    if (disabled || single) return
    const idsToAdd = filteredEmployees.map((e) => e.id)
    const next = Array.from(new Set([...effectiveSelected, ...idsToAdd]))
    onChange?.(next)
    onValueChange?.(next[0] || '')
  }

  const handleDeselectAll = () => {
    if (disabled) return
    if (!single && searchQuery.trim()) {
      const idsToRemove = new Set(filteredEmployees.map((e) => e.id))
      const next = effectiveSelected.filter((id) => !idsToRemove.has(id))
      onChange?.(next)
      onValueChange?.(next[0] || '')
    } else {
      onChange?.([])
      onValueChange?.('')
    }
  }

  const removeAssignee = (e: React.MouseEvent, empId: string) => {
    e.stopPropagation()
    if (disabled) return
    const next = effectiveSelected.filter((id) => id !== empId)
    onChange?.(next)
    onValueChange?.(next[0] || '')
  }

  const defaultPlaceholder = single ? 'Select team member...' : 'No members assigned'
  const effectivePlaceholder = placeholder || defaultPlaceholder

  return (
    <div className={cn('space-y-1.5 select-none', className)}>
      {!hideLabel && (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <User className="h-3.5 w-3.5 text-muted-foreground" />
          <span>{label}</span>
          {required && <span className="text-destructive">*</span>}
          {subLabel && (
            <span className="text-[11px] font-normal text-muted-foreground">
              {subLabel}
            </span>
          )}
          {!single && effectiveSelected.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-foreground text-background font-bold lowercase">
              {effectiveSelected.length}
            </span>
          )}
        </div>
      )}

      {/* Main trigger container */}
      <div
        ref={containerRef}
        onClick={() => {
          if (!disabled && !disableAddButton && !isLoading && !isPopoverOpen) {
            setIsPopoverOpen(true)
          }
        }}
        className={cn(
          'w-full rounded-md border border-border/80 bg-background flex items-center gap-1.5 transition-colors focus-within:border-foreground/50',
          compact ? 'h-10 px-2.5 py-1 overflow-x-auto no-scrollbar' : 'min-h-[46px] p-2 sm:p-2.5 flex-wrap',
          disabled && 'opacity-60 cursor-not-allowed',
          !disabled && disableAddButton && 'cursor-not-allowed',
          !disabled && !disableAddButton && !isLoading && 'cursor-pointer hover:border-foreground/40'
        )}
      >
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-1 px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
            <span>Loading members...</span>
          </div>
        ) : (
          <>
            {/* If Single-Select mode and an item is selected */}
            {single && effectiveSelected.length > 0 && (
              (() => {
                const empId = effectiveSelected[0]
                const emp = effectiveEmployees.find((e) => e.id === empId)
                const fallback = effectiveFallback?.find((a) => a.user_id === empId)
                const name =
                  emp?.name ||
                  (fallback?.profile
                    ? `${fallback.profile.first_name || ''} ${fallback.profile.last_name || ''}`.trim()
                    : fallback?.employee_name) ||
                  'Team Member'
                const rawPhoto = emp?.profile_photo || fallback?.profile?.profile_photo || fallback?.avatar_url
                const photoUrl = getProfilePhotoUrl(rawPhoto)
                const initials = name.substring(0, 2).toUpperCase()
                const subtitle = emp?.designation || emp?.department || ''
                const isInactive = !emp && !!fallback

                return (
                  <div
                    key={empId}
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      'inline-flex items-center rounded-full border font-medium shadow-xs animate-in fade-in-50 zoom-in-95 duration-150 shrink-0 max-w-full',
                      isInactive
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-secondary/90 border-border text-foreground',
                      compact ? 'gap-1.5 pl-1 pr-2 py-0.5 text-[11px] h-6' : 'gap-2 pl-1.5 pr-2.5 py-1 text-xs'
                    )}
                  >
                    <Avatar
                      className={cn(
                        'border border-border/70 shrink-0',
                        compact ? 'w-4.5 h-4.5 text-[8px]' : 'w-6 h-6 text-[10px]'
                      )}
                    >
                      {photoUrl && <AvatarImage src={photoUrl} alt={name} className="object-cover" />}
                      <AvatarFallback className="bg-background text-foreground font-semibold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <span className={cn('truncate font-medium', isInactive ? 'text-amber-700 dark:text-amber-300' : 'text-foreground')}>
                      {name}
                    </span>
                    {subtitle && (
                      <span className="text-[10px] text-muted-foreground truncate hidden sm:inline max-w-[120px]">
                        • {subtitle}
                      </span>
                    )}
                    {isInactive && (
                      <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/20 px-1 py-0.2 rounded shrink-0">
                        Reassign
                      </span>
                    )}
                    {!disabled && (
                      <button
                        type="button"
                        onClick={(e) => removeAssignee(e, empId)}
                        className="text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted/60 transition-colors cursor-pointer ml-0.5"
                        title={`Remove ${name}`}
                        aria-label={`Remove ${name}`}
                      >
                        <X className={cn(compact ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
                      </button>
                    )}
                  </div>
                )
              })()
            )}

            {/* If Multi-Select mode */}
            {!single &&
              effectiveSelected.map((empId, index) => {
                const emp = effectiveEmployees.find((e) => e.id === empId)
                const fallback = effectiveFallback?.find((a) => a.user_id === empId)
                const name =
                  emp?.name ||
                  (fallback?.profile
                    ? `${fallback.profile.first_name || ''} ${fallback.profile.last_name || ''}`.trim()
                    : fallback?.employee_name) ||
                  'Team Member'
                const rawPhoto = emp?.profile_photo || fallback?.profile?.profile_photo || fallback?.avatar_url
                const photoUrl = getProfilePhotoUrl(rawPhoto)
                const initials = name.substring(0, 2).toUpperCase()
                const isInactive = !emp && !!fallback

                const isManager = !!managerId && empId === managerId
                const avail = memberAvailability?.[empId]
                const hasAvailability = avail !== undefined
                const chipHoursValue = avail
                  ? avail.exceedsLimit
                    ? avail.remainingHours
                    : (avail.afterTaskRemainingHours ?? avail.remainingHours)
                  : undefined
                const chipHoursLabel = chipHoursValue !== undefined
                  ? avail?.exceedsLimit
                    ? `Exceeds (${formatRemainingHoursBadge(avail.remainingHours)})`
                    : formatRemainingHoursBadge(chipHoursValue)
                  : null

                // 1st selected employee, Project Manager, or when capacity badges are enabled: show full pill chip
                if (index === 0 || isManager || hasAvailability) {
                  return (
                    <div
                      key={empId}
                      onClick={(e) => e.stopPropagation()}
                      className={cn(
                        'inline-flex items-center rounded-full border font-medium shadow-xs animate-in fade-in-50 zoom-in-95 duration-150 shrink-0',
                        avail?.exceedsLimit
                          ? 'bg-destructive/10 border-destructive/40 text-destructive'
                          : isInactive
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          : 'bg-secondary/90 border-border text-foreground',
                        compact ? 'gap-1.5 pl-1 pr-2 py-0.5 text-[11px] h-6' : 'gap-2 pl-1.5 pr-2.5 py-1 text-xs'
                      )}
                    >
                      <Avatar
                        className={cn(
                          'border border-border/70 shrink-0',
                          compact ? 'w-4.5 h-4.5 text-[8px]' : 'w-6 h-6 text-[10px]'
                        )}
                      >
                        {photoUrl && <AvatarImage src={photoUrl} alt={name} className="object-cover" />}
                        <AvatarFallback className="bg-background text-foreground font-semibold">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <span
                        className={cn(
                          'truncate font-medium',
                          avail?.exceedsLimit
                            ? 'text-destructive'
                            : isInactive
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-foreground',
                          compact ? 'max-w-[100px]' : 'max-w-[140px]'
                        )}
                      >
                        {name}
                      </span>
                      {chipHoursLabel && (
                        <span
                          className={cn(
                            'text-[9px] font-semibold px-1.5 py-0.2 rounded-full border shrink-0',
                            avail?.exceedsLimit
                              ? 'bg-destructive/15 text-destructive border-destructive/30'
                              : (chipHoursValue ?? 0) <= 0
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          )}
                        >
                          {chipHoursLabel}
                        </span>
                      )}
                      {isManager && (
                        <span className="text-[9px] font-semibold bg-primary/15 text-primary border border-primary/30 px-1.5 py-0.2 rounded-full shrink-0">
                          Manager
                        </span>
                      )}
                      {isInactive && (
                        <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/20 px-1 py-0.2 rounded shrink-0">
                          Reassign
                        </span>
                      )}
                      {!disabled && (
                        <button
                          type="button"
                          onClick={(e) => removeAssignee(e, empId)}
                          className="text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted/60 transition-colors cursor-pointer ml-0.5"
                          title={`Remove ${name}`}
                          aria-label={`Remove ${name}`}
                        >
                          <X className={cn(compact ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
                        </button>
                      )}
                    </div>
                  )
                }

                // From 2nd employee onwards: show ONLY profile picture
                return (
                  <div
                    key={empId}
                    onClick={(e) => e.stopPropagation()}
                    className="relative group inline-flex items-center justify-center shrink-0 animate-in fade-in-50 zoom-in-95 duration-150"
                    title={name}
                  >
                    <Avatar
                      className={cn(
                        'border shrink-0 shadow-xs transition-transform group-hover:scale-105',
                        isInactive ? 'border-amber-500/80 ring-1 ring-amber-500/40' : 'border-border/80',
                        compact ? 'w-6 h-6 text-[9px]' : 'w-7 h-7 text-[10px]'
                      )}
                    >
                      {photoUrl && <AvatarImage src={photoUrl} alt={name} className="object-cover" />}
                      <AvatarFallback className="bg-secondary text-foreground font-semibold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={(e) => removeAssignee(e, empId)}
                        className="absolute -top-1 -right-1 bg-background text-muted-foreground hover:text-destructive border border-border/80 rounded-full p-0.5 shadow-xs transition-all cursor-pointer z-10 opacity-70 sm:opacity-0 group-hover:opacity-100"
                        title={`Remove ${name}`}
                        aria-label={`Remove ${name}`}
                      >
                        <X className={cn(compact ? 'h-2 w-2' : 'h-2.5 w-2.5')} />
                      </button>
                    )}
                  </div>
                )
              })}

            {/* Empty placeholder text if no member is selected */}
            {effectiveSelected.length === 0 && (
              <span className="text-xs text-muted-foreground italic px-1">
                {effectivePlaceholder}
              </span>
            )}

            {/* Circular + / Change Trigger Button & Popover */}
            {!disabled && (
              <Popover
                open={isPopoverOpen && !disableAddButton}
                onOpenChange={(nextOpen) => {
                  if (!disableAddButton) setIsPopoverOpen(nextOpen)
                }}
              >
                <PopoverTrigger
                  type="button"
                  disabled={disableAddButton}
                  onClick={(e) => {
                    if (disableAddButton) {
                      e.preventDefault()
                      e.stopPropagation()
                    }
                  }}
                  className={cn(
                    'rounded-full border border-dashed flex items-center justify-center transition-all outline-hidden shrink-0 ml-auto',
                    compact ? 'w-6 h-6' : 'w-7 h-7',
                    disableAddButton
                      ? 'border-border/50 text-muted-foreground/40 cursor-not-allowed opacity-50'
                      : isPopoverOpen
                      ? 'border-foreground text-foreground bg-foreground/10 shadow-xs cursor-pointer'
                      : 'border-border text-muted-foreground hover:border-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer'
                  )}
                  aria-label={single ? 'Select member' : 'Add members'}
                  title={disableAddButton ? effectivePlaceholder : (single ? 'Select member' : 'Add members')}
                >
                  <Plus className={cn(compact ? 'h-3 w-3' : 'h-3.5 w-3.5')} />
                </PopoverTrigger>

                <PopoverContent
                  anchor={containerRef}
                  align={popoverAlign}
                  side="top"
                  sideOffset={8}
                  className="w-72 sm:w-80 p-3 bg-popover/95 backdrop-blur-md border border-border/90 rounded-xl shadow-2xl z-[120]"
                >
                  {/* Search Input */}
                  <div className="relative mb-2">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder={searchPlaceholder}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-8 h-8 text-xs bg-background border-border rounded-lg"
                      autoFocus
                    />
                  </div>

                  {/* Single-select clear action */}
                  {single && effectiveSelected.length > 0 && (
                    <div className="flex items-center justify-end pb-2 px-1 text-[11px] text-muted-foreground border-b border-border/40 mb-1.5">
                      <button
                        type="button"
                        onClick={handleDeselectAll}
                        className="hover:text-foreground font-medium cursor-pointer text-muted-foreground"
                      >
                        Clear selection
                      </button>
                    </div>
                  )}

                  {/* Member List */}
                  <div className="max-h-56 overflow-y-auto space-y-1 pr-1 overscroll-contain">
                    {filteredEmployees.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted-foreground italic">
                        {emptyMessage}
                      </div>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const isSelected = effectiveSelected.includes(emp.id)
                        const initials = (emp.name || 'U').substring(0, 2).toUpperCase()
                        const photoUrl = getProfilePhotoUrl(emp.profile_photo)
                        const avail = memberAvailability?.[emp.id]
                        const isBlocked = !isSelected && Boolean(avail?.exceedsLimit)
                        const availLabel = avail ? formatRemainingHoursBadge(avail.remainingHours) : null
                        return (
                          <div
                            key={emp.id}
                            onClick={() => handleToggleAssignee(emp.id)}
                            aria-disabled={isBlocked || undefined}
                            className={cn(
                              'flex items-center justify-between p-2 rounded-lg transition-colors text-left gap-2',
                              isBlocked
                                ? 'opacity-60 cursor-not-allowed border border-destructive/20 bg-destructive/5 text-foreground'
                                : isSelected
                                ? 'bg-secondary border border-border text-foreground font-medium cursor-pointer'
                                : 'hover:bg-secondary/60 border border-transparent text-foreground cursor-pointer'
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Avatar className="w-8 h-8 border border-border/80 shrink-0 text-xs">
                                {photoUrl && <AvatarImage src={photoUrl} alt={emp.name} className="object-cover" />}
                                <AvatarFallback className="bg-secondary text-foreground font-semibold text-xs">
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-semibold text-foreground text-xs truncate leading-tight">
                                    {emp.name}
                                  </p>
                                  {((emp.employment_type || '').toLowerCase() === 'part time' || avail?.dailyLimitHours === 6) && (
                                    <span className="text-[9px] font-semibold px-1 py-0 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 shrink-0">
                                      6h limit
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">
                                  {emp.designation || emp.department || 'Team Member'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {availLabel && (
                                <span
                                  className={cn(
                                    'text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0',
                                    avail?.exceedsLimit || (avail?.remainingHours ?? 0) <= 0
                                      ? 'bg-destructive/10 text-destructive border-destructive/30'
                                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                  )}
                                >
                                  {availLabel}
                                </span>
                              )}
                              {isSelected && <Check className="h-4 w-4 text-foreground shrink-0 stroke-[2.5]" />}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>

                  {/* Done Button */}
                  <div className="flex items-center justify-between pt-2.5 border-t border-border/50 mt-2">
                    <span className="text-[11px] text-muted-foreground">
                      {effectiveSelected.length} {single ? 'selected' : 'selected'}
                    </span>
                    <Button
                      type="button"
                      onClick={() => setIsPopoverOpen(false)}
                      className="bg-foreground text-background hover:bg-foreground/90 text-xs px-4 h-7 rounded-md font-medium shadow-sm cursor-pointer"
                    >
                      Done
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export const TaskAssigneeSelector = AssigneeSelector
export const ProjectMemberSelector = AssigneeSelector
