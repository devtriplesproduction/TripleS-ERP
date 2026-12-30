'use client'

import React, { useState, useMemo } from 'react'
import { cn } from '@/lib/utils'
import {
  RulebookCategory,
  CompanyRule,
  PolicyVersion,
  PolicyAcknowledgmentCount,
  PolicyAcknowledgmentStatusResult,
  acknowledgeRule,
  getRuleHistory,
  getPolicyAcknowledgmentStatus,
  sendPolicyAcknowledgmentReminder,
} from '@/lib/actions/rulebook'
import { broadcastNotificationUpdate } from '@/lib/notifications-client'
import { toast } from 'sonner'
import {
  FileText,
  Shield,
  Calendar,
  CalendarCheck,
  Users,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  FileCheck,
  SlidersHorizontal,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Plus,
  History,
  Edit,
  Trash2,
  Clock,
  BookOpen,
  ArrowUpDown,
  Bell,
  ChevronLeft,
  ChevronRight,
  Loader2
} from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/PageHeader'

export interface RuleAcknowledgment {
  id?: string
  rule_id: string
  version: string | number
  version_id?: string | null
  acknowledged_at?: string
}

interface RulebookClientProps {
  initialRules: CompanyRule[]
  userRole: 'Admin' | 'HR' | 'Employee'
  employeeId: string
  acknowledgedRules: RuleAcknowledgment[]
  initialAckCounts?: Record<string, PolicyAcknowledgmentCount>
}

const CATEGORIES: RulebookCategory[] = [
  'Work Policy',
  'Security & IT',
  'Leave & PTO',
  'Attendance',
  'Human Resources'
]

const CATEGORY_META: Record<RulebookCategory, { title: string; subtitle: string; icon: React.ElementType }> = {
  'Work Policy': {
    title: 'Work Policies',
    subtitle: 'Workplace standards and employee guidelines',
    icon: FileText
  },
  'Security & IT': {
    title: 'Security & IT Policies',
    subtitle: 'Security protocols and IT compliance',
    icon: Shield
  },
  'Leave & PTO': {
    title: 'Leave & PTO Policies',
    subtitle: 'Leave entitlements and PTO regulations',
    icon: Calendar
  },
  'Attendance': {
    title: 'Attendance Policies',
    subtitle: 'Working hours and attendance regulations',
    icon: CalendarCheck
  },
  'Human Resources': {
    title: 'Human Resources Policies',
    subtitle: 'Code of conduct and HR policies',
    icon: Users
  }
}

type SortOption = 'latest' | 'oldest' | 'title-asc' | 'title-desc' | 'pending-first' | 'acknowledged-first'

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'latest', label: 'Latest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'title-asc', label: 'Title (A-Z)' },
  { value: 'title-desc', label: 'Title (Z-A)' },
  { value: 'pending-first', label: 'Pending First' },
  { value: 'acknowledged-first', label: 'Acknowledged First' },
]

const SORT_LABELS: Record<SortOption, string> = Object.fromEntries(
  SORT_OPTIONS.map((o) => [o.value, o.label])
) as Record<SortOption, string>

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [year, month, day] = dateStr.split('-').map(Number)
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const formattedDay = day < 10 ? `0${day}` : `${day}`
      return `${formattedDay} ${months[month - 1]} ${year}`
    }
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return '-'
    const day = d.getDate() < 10 ? `0${d.getDate()}` : `${d.getDate()}`
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`
  } catch {
    return '-'
  }
}

function normalizeVersion(v: string | number | undefined | null) {
  if (!v) return '1.0'
  const str = String(v).trim()
  return str.includes('.') ? str : `${str}.0`
}

function getNextVersionLabel(currentVersion: string | number | undefined | null, changeType: 'Minor' | 'Major'): string {
  const norm = normalizeVersion(currentVersion)
  const parts = norm.split('.').map(Number)
  let major = parts[0] || 1
  let minor = parts[1] || 0
  if (changeType === 'Major') {
    major += 1
    minor = 0
  } else {
    minor += 1
  }
  return `${major}.${minor}`
}

function formatISTDateTime(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return '-'
    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d)
    return `${formatted} IST`
  } catch {
    return '-'
  }
}

export function RulebookClient({ initialRules, userRole, employeeId, acknowledgedRules, initialAckCounts = {} }: RulebookClientProps) {
  const [activeCategory, setActiveCategory] = useState<RulebookCategory>('Leave & PTO')
  const [rules, setRules] = useState<CompanyRule[]>(initialRules)
  const [acks, setAcks] = useState<RuleAcknowledgment[]>(acknowledgedRules)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('latest')

  // Modals state
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [newRule, setNewRule] = useState<Partial<CompanyRule>>({ status: 'Draft', category: 'Leave & PTO' })
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null)
  const [changeType, setChangeType] = useState<'Minor' | 'Major'>('Minor')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittingAckId, setSubmittingAckId] = useState<string | null>(null)

  // History Modal
  const [historyRule, setHistoryRule] = useState<CompanyRule | null>(null)
  const [historyList, setHistoryList] = useState<PolicyVersion[]>([])
  const [selectedHistoryVersion, setSelectedHistoryVersion] = useState<PolicyVersion | null>(null)
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)

  // Publish new version confirmation
  const [isPublishConfirmOpen, setIsPublishConfirmOpen] = useState(false)

  // Acknowledgments Tracker Modal (Admin / HR only)
  const [ackCounts, setAckCounts] = useState<Record<string, PolicyAcknowledgmentCount>>(initialAckCounts)
  const [ackModalRule, setAckModalRule] = useState<CompanyRule | null>(null)
  const [ackModalVersion, setAckModalVersion] = useState<string>('')
  const [ackFilter, setAckFilter] = useState<'all' | 'acknowledged' | 'pending'>('all')
  const [ackSearch, setAckSearch] = useState('')
  const [ackDepartment, setAckDepartment] = useState('all')
  const [ackPage, setAckPage] = useState(1)
  const [ackStatusData, setAckStatusData] = useState<PolicyAcknowledgmentStatusResult | null>(null)
  const [isLoadingAckStatus, setIsLoadingAckStatus] = useState(false)
  const [isReminderConfirmOpen, setIsReminderConfirmOpen] = useState(false)
  const [isSendingReminder, setIsSendingReminder] = useState(false)

  // Expanded cards state for description toggle
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({})

  const toggleExpand = (ruleId: string) => {
    setExpandedCardIds(prev => (prev[ruleId] ? {} : { [ruleId]: true }))
  }

  const getAck = (ruleId: string, version: string | number) => {
    return acks.find(a => a.rule_id === ruleId && normalizeVersion(a.version) === normalizeVersion(version))
  }

  const hasAcknowledged = (ruleId: string, version: string | number) => {
    return !!getAck(ruleId, version)
  }

  const handleAcknowledge = async (ruleId: string, version: string, versionId?: string | null) => {
    setSubmittingAckId(ruleId)
    try {
      await acknowledgeRule(employeeId, ruleId, version, versionId)
      const nowIso = new Date().toISOString()
      setAcks(prev => [
        ...prev.filter(a => !(a.rule_id === ruleId && normalizeVersion(a.version) === normalizeVersion(version))),
        { rule_id: ruleId, version, version_id: versionId || null, acknowledged_at: nowIso }
      ])
      toast.success("Policy acknowledged successfully.")
    } catch {
      toast.error("Failed to acknowledge policy.")
    } finally {
      setSubmittingAckId(null)
    }
  }

  const handleDelete = async (ruleId: string) => {
    try {
      const { deleteRule } = await import('@/lib/actions/rulebook')
      await deleteRule(ruleId)
      setRules(rules.filter(r => r.id !== ruleId))
      toast.success("Rule deleted successfully.")
      broadcastNotificationUpdate()
    } catch (e: any) {
      toast.error(e.message || "Failed to delete rule.")
    }
  }

  const handleOpenEdit = (rule: CompanyRule) => {
    setEditingRuleId(rule.id)
    setNewRule(rule)
    setChangeType('Minor')
    setIsAddOpen(true)
  }

  const loadAckStatus = async (
    policyId: string,
    opts?: {
      versionNumber?: string
      filter?: 'all' | 'acknowledged' | 'pending'
      search?: string
      department?: string
      page?: number
    }
  ) => {
    setIsLoadingAckStatus(true)
    try {
      const res = await getPolicyAcknowledgmentStatus({
        policyId,
        versionNumber: opts?.versionNumber ?? ackModalVersion,
        filter: opts?.filter ?? ackFilter,
        search: opts?.search ?? ackSearch,
        department: opts?.department ?? ackDepartment,
        page: opts?.page ?? ackPage,
        pageSize: 20,
      })
      setAckStatusData(res)
      // Keep current-version card badge in sync
      const currentVer = res.versions.find(v => v.is_current)?.version_number
      if (currentVer && res.versionNumber === currentVer) {
        setAckCounts(prev => ({
          ...prev,
          [policyId]: { acknowledged: res.summary.acknowledged, total: res.summary.total },
        }))
      }
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load acknowledgments.')
    } finally {
      setIsLoadingAckStatus(false)
    }
  }

  const handleOpenAcknowledgments = (rule: CompanyRule) => {
    const defaultVer = normalizeVersion(rule.version)
    setAckModalRule(rule)
    setAckModalVersion(defaultVer)
    setAckFilter('all')
    setAckSearch('')
    setAckDepartment('all')
    setAckPage(1)
    setAckStatusData(null)
    loadAckStatus(rule.id, {
      versionNumber: defaultVer,
      filter: 'all',
      search: '',
      department: 'all',
      page: 1,
    })
  }

  const handleSendReminder = async () => {
    if (!ackModalRule) return
    setIsSendingReminder(true)
    try {
      const res = await sendPolicyAcknowledgmentReminder(ackModalRule.id, ackModalVersion)
      setIsReminderConfirmOpen(false)
      if (res.sentCount === 0) {
        toast.info('All required employees have already acknowledged this version.')
      } else {
        toast.success(`Reminder sent to ${res.sentCount} pending employee${res.sentCount === 1 ? '' : 's'}.`)
        broadcastNotificationUpdate()
      }
    } catch (e: any) {
      toast.error(e?.message || 'Failed to send reminder.')
    } finally {
      setIsSendingReminder(false)
    }
  }

  const handleOpenHistory = async (rule: CompanyRule) => {
      setHistoryRule(rule)
      setSelectedHistoryVersion(null)
      setIsLoadingHistory(true)
      try {
        const history = await getRuleHistory(rule.id)
        setHistoryList(history)
      } catch {
        toast.error("Failed to load history.")
        setHistoryList([])
      } finally {
        setIsLoadingHistory(false)
      }
    }

  const editingExistingRule = editingRuleId ? rules.find(r => r.id === editingRuleId) : null
  const isPublishingNewVersion =
    Boolean(editingRuleId) &&
    editingExistingRule?.status === 'Published' &&
    newRule.status === 'Published'
  const nextVersionLabel = getNextVersionLabel(editingExistingRule?.version, changeType)

  const executeSaveRule = async () => {
    setIsSubmitting(true)
    try {
      if (editingRuleId) {
        const createNewVersion = isPublishingNewVersion

        const { updateRule } = await import('@/lib/actions/rulebook')
        const updated = await updateRule(editingRuleId, {
          title: newRule.title,
          category: newRule.category as RulebookCategory,
          description: newRule.description,
          status: newRule.status as any,
          created_by: employeeId,
          effective_date: newRule.effective_date || undefined
        }, createNewVersion, changeType)

        // Always update the single policy card in place (never create a separate card)
        setRules(rules.map(r => r.id === editingRuleId ? updated : r))
        toast.success(
          createNewVersion
            ? `Published as v${normalizeVersion(updated.version)}!`
            : "Rule updated successfully!"
        )
        broadcastNotificationUpdate()
      } else {
        const { createRule } = await import('@/lib/actions/rulebook')
        const created = await createRule({
          title: newRule.title!,
          category: newRule.category as RulebookCategory,
          description: newRule.description!,
          status: newRule.status as any,
          created_by: employeeId,
          published_at: newRule.status === 'Published' ? new Date().toISOString() : undefined,
          effective_date: newRule.effective_date || undefined
        })
        setRules([created, ...rules])
        toast.success("Rule created successfully!")
        broadcastNotificationUpdate()
      }
      setIsPublishConfirmOpen(false)
      setIsAddOpen(false)
      setNewRule({ status: 'Draft', category: activeCategory })
      setEditingRuleId(null)
      setChangeType('Minor')
    } catch (e: any) {
      toast.error(e.message || "Failed to save rule")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCreateRule = async () => {
        if (!newRule.title || !newRule.description || !newRule.category) {
          toast.error("Please fill all required fields.")
          return
        }
        if (isPublishingNewVersion) {
          setIsPublishConfirmOpen(true)
          return
        }
        await executeSaveRule()
      }

      // Filter & Sort
      const filteredRules = useMemo(() => {
        let list = rules.filter(r => r.category === activeCategory)

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim()
          list = list.filter(r =>
            r.title?.toLowerCase().includes(q) ||
            r.description?.toLowerCase().includes(q) ||
            String(r.version)?.toLowerCase().includes(q)
          )
        }

        return [...list].sort((a, b) => {
          if (sortBy === 'latest') {
            const dateA = new Date(a.published_at || a.effective_date || a.created_at).getTime()
            const dateB = new Date(b.published_at || b.effective_date || b.created_at).getTime()
            return dateB - dateA
          }
          if (sortBy === 'oldest') {
            const dateA = new Date(a.published_at || a.effective_date || a.created_at).getTime()
            const dateB = new Date(b.published_at || b.effective_date || b.created_at).getTime()
            return dateA - dateB
          }
          if (sortBy === 'title-asc') {
            return a.title.localeCompare(b.title)
          }
          if (sortBy === 'title-desc') {
            return b.title.localeCompare(a.title)
          }
          if (sortBy === 'pending-first') {
            const ackA = hasAcknowledged(a.id, a.version) ? 1 : 0
            const ackB = hasAcknowledged(b.id, b.version) ? 1 : 0
            return ackA - ackB
          }
          if (sortBy === 'acknowledged-first') {
            const ackA = hasAcknowledged(a.id, a.version) ? 1 : 0
            const ackB = hasAcknowledged(b.id, b.version) ? 1 : 0
            return ackB - ackA
          }
          return 0
        })
      }, [rules, activeCategory, searchQuery, sortBy, acks])

      const currentMeta = CATEGORY_META[activeCategory]
      const ActiveCategoryIcon = currentMeta.icon

      return (
        <div className="space-y-6">
          <PageHeader
            title="Company Rulebook"
            subtitle="Company policies, guidelines, and rules"
            icon={BookOpen}
            actions={
              (userRole === 'Admin' || userRole === 'HR') ? (
                <Button
                  onClick={() => {
                    setEditingRuleId(null)
                    setNewRule({ status: 'Draft', category: activeCategory })
                    setIsAddOpen(true)
                  }}
                  className="h-9 w-full sm:w-auto px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 transition-colors shrink-0 shadow-xs"
                >
                  <Plus className="h-4 w-4" /> Add Rule
                </Button>
              ) : null
            }
          />

          {/* Category Tabs */}
          <div className="border-b border-border overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 sm:gap-2 min-w-max pb-0">
              {CATEGORIES.map(cat => {
                const Icon = CATEGORY_META[cat].icon
                const isActive = activeCategory === cat

                return (
                  <button
                    key={cat}
                    onClick={() => {
                      setActiveCategory(cat)
                      setSearchQuery('')
                    }}
                    className={cn(
                      "relative flex items-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-4 sm:py-2.5 rounded-t-lg text-xs sm:text-sm font-medium transition-all shrink-0",
                      isActive
                        ? "bg-card border border-border border-b-transparent text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50 border border-transparent"
                    )}
                  >
                    <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-foreground" : "text-muted-foreground")} />
                    <span>{cat}</span>
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-t-sm" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Header & Filter Panel */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* Left: Category Icon, Title, Subtitle */}
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-secondary/50 dark:bg-zinc-900/80 border border-border flex items-center justify-center shrink-0 shadow-xs">
                  <ActiveCategoryIcon className="w-5 h-5 text-foreground" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
                    {currentMeta.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    {currentMeta.subtitle}
                  </p>
                </div>
              </div>

              {/* Right: Search and Sorting controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                {/* Search Input */}
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Policies..."
                    className="w-full h-9 pl-10 pr-8 rounded-lg bg-background border border-border text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring transition-colors"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Sorting Dropdown */}
                <div className="shrink-0 w-full sm:w-auto">
                  <Select value={sortBy} onValueChange={(val) => setSortBy(val as SortOption)}>
                    <SelectTrigger className="w-full sm:w-[155px] !h-9 px-3.5 bg-background border border-border text-foreground text-xs sm:text-sm font-medium rounded-lg gap-2 hover:bg-muted/50 transition-colors">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{SORT_LABELS[sortBy]}</span>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border border-border text-popover-foreground">
                      {SORT_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>

          {/* Policy Cards List Container */}
          <div className="space-y-3 sm:space-y-3.5">
            {filteredRules.length === 0 ? (
              <div className="text-center py-16 px-4 border border-dashed border-border rounded-2xl bg-card">
                <BookOpen className="w-10 h-10 text-muted-foreground/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-foreground">No policies found</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  {searchQuery
                    ? "No policies match your search query. Try searching for something else or clear the search filter."
                    : `No policies have been published under ${activeCategory} yet.`}
                </p>
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="mt-4 px-3 py-1.5 text-xs text-foreground bg-muted hover:bg-muted/80 rounded-md transition-colors border border-border"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              filteredRules.map(rule => {
                const ack = getAck(rule.id, rule.version)
                const isAcked = !!ack
                const isDraft = rule.status === 'Draft'
                const isExpanded = !!expandedCardIds[rule.id]

                const effectiveDateStr = isDraft && !rule.effective_date ? '-' : formatDate(rule.effective_date)
                const publishedDateStr = isDraft && !rule.published_at ? '-' : formatDate(rule.published_at || rule.created_at)

                return (
                  <div
                    key={rule.id}
                    className="rounded-2xl border border-border bg-card hover:border-border/80 transition-all p-4 sm:p-5 shadow-xs"
                  >
                    {/* Horizontal Card Row */}
                    <div
                      onClick={() => toggleExpand(rule.id)}
                      className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 cursor-pointer select-none group"
                    >
                      {/* Left: Document Icon & Details */}
                      <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                        {/* Document Icon Box */}
                        <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-secondary/50 dark:bg-zinc-900/80 border border-border flex items-center justify-center shrink-0 group-hover:border-foreground/30 transition-colors">
                          <FileText className="w-4 h-4 sm:w-6 sm:h-6 text-muted-foreground group-hover:text-foreground transition-colors" />
                        </div>

                        {/* Content Details */}
                        <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-1">
                          {/* Title + Badges horizontally beside it */}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                            <h3 className="text-sm sm:text-base font-bold text-foreground tracking-tight group-hover:text-foreground/90 transition-colors">
                              {rule.title}
                            </h3>

                            {/* Published / Draft badge */}
                            {rule.status === 'Published' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 leading-tight">
                                Published
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 leading-tight">
                                Draft
                              </span>
                            )}

                            {/* Version badge */}
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs tabular-nums font-medium text-muted-foreground border border-border bg-secondary/30 dark:bg-zinc-800/40 leading-tight">
                              v{normalizeVersion(rule.version)}
                            </span>
                          </div>

                          {/* Dates below title with calendar icon */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-muted-foreground">
                            <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="whitespace-nowrap">Effective: {effectiveDateStr}</span>
                            <span className="text-muted-foreground/60">•</span>
                            <span className="whitespace-nowrap">Published: {publishedDateStr}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Status Badge & Expand Chevron */}
                      <div className="flex items-center justify-between md:justify-end gap-2 sm:gap-3 shrink-0 w-full md:w-auto pt-2 md:pt-0 border-t border-border/50 md:border-t-0">
                        {/* Status Pill */}
                        {isDraft ? (
                          <div className="h-7 sm:h-9 px-2.5 sm:px-4 rounded-lg sm:rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-center gap-1.5 sm:gap-2 text-amber-600 dark:text-amber-400 text-[11px] sm:text-sm font-medium shrink-0">
                            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>Pending</span>
                          </div>
                        ) : isAcked ? (
                          <div className="h-7 sm:h-9 px-2.5 sm:px-4 rounded-lg sm:rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-1.5 sm:gap-2 text-emerald-600 dark:text-emerald-400 text-[11px] sm:text-sm font-medium shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Acknowledged</span>
                          </div>
                        ) : (
                          <div className="h-7 sm:h-9 px-2.5 sm:px-4 rounded-lg sm:rounded-xl border border-border bg-secondary/30 dark:bg-zinc-800/30 flex items-center gap-1.5 sm:gap-2 text-muted-foreground text-[11px] sm:text-sm font-medium shrink-0">
                            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-muted-foreground shrink-0" />
                            <span>Not Acknowledged</span>
                          </div>
                        )}

                        {/* Expand Chevron Button */}
                        <div
                          className="p-1 sm:p-2 text-muted-foreground group-hover:text-foreground transition-colors rounded-lg shrink-0"
                          aria-label={isExpanded ? "Collapse policy description" : "Expand policy description"}
                        >
                          <ChevronDown className={cn("w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-200", isExpanded && "rotate-180")} />
                        </div>
                      </div>
                    </div>

                    {/* Inline Expanded Description Section */}
                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-border space-y-3 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between gap-3">
                          <h4 className="text-xs sm:text-sm font-semibold text-foreground tracking-wide">
                            Policy Description
                          </h4>

                          {/* Controls: History for all roles; Acknowledgments, Edit & Delete for Admin / HR */}
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleOpenHistory(rule)
                              }}
                              className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <History className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>History</span>
                            </button>
                            {(userRole === 'Admin' || userRole === 'HR') && (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleOpenAcknowledgments(rule)
                                  }}
                                  className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
                                >
                                  <Users className="w-3.5 h-3.5 text-muted-foreground" />
                                  <span>Acknowledgments</span>
                                  {ackCounts[rule.id] && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[10px] tabular-nums font-semibold bg-secondary text-foreground border border-border">
                                      {ackCounts[rule.id].acknowledged} / {ackCounts[rule.id].total}
                                    </span>
                                  )}
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleOpenEdit(rule)
                                  }}
                                  className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
                                >
                                  <Edit className="w-3.5 h-3.5 text-muted-foreground" />
                                  <span>Edit</span>
                                </button>
                                <div className="h-3.5 w-[1px] bg-border" />
                                <ConfirmModal
                                  title="Delete Policy"
                                  description="Are you sure you want to delete this policy? This will permanently remove the policy and all of its versions and acknowledgments. This action cannot be undone."
                                  confirmText="Delete Policy"
                                  onConfirm={() => handleDelete(rule.id)}
                                >
                                  <button
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex items-center gap-1.5 text-red-500 hover:text-red-400 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                    <span>Delete</span>
                                  </button>
                                </ConfirmModal>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Plain text directly inside the card */}
                        <div className="text-xs sm:text-sm text-foreground/85 leading-relaxed whitespace-pre-wrap py-1">
                          {rule.description || 'No description provided.'}
                        </div>

                        {/* Acknowledgement Action / Status Banner */}
                        {!isDraft && !isAcked && (
                          <div className="mt-3 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border/60">
                            <p className="text-xs text-muted-foreground">
                              Please review and acknowledge that you have read and understood this policy version.
                            </p>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleAcknowledge(rule.id, String(rule.version), rule.current_version_id)
                              }}
                              disabled={submittingAckId === rule.id}
                              className="h-9 px-4 rounded-xl btn-primary-glow font-medium text-xs flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
                            >
                              {submittingAckId === rule.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>Acknowledge Policy (v{normalizeVersion(rule.version)})</span>
                            </button>
                          </div>
                        )}

                        {!isDraft && isAcked && (
                          <div className="mt-2 pt-2.5 flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 border-t border-border/50">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Acknowledged v{normalizeVersion(rule.version)}{ack?.acknowledged_at ? ` on ${formatDate(ack.acknowledged_at)}` : ''}</span>
                          </div>
                        )}

                        {isDraft && (
                          <div className="mt-2 pt-2.5 flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 border-t border-border/50">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>This policy is currently in Draft status. It will require employee acknowledgement once published.</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>

          {/* History Dialog */}
          <Dialog
            open={!!historyRule}
            onOpenChange={(open) => {
              if (!open) {
                setHistoryRule(null)
                setSelectedHistoryVersion(null)
              }
            }}
          >
            <DialogContent
              showCloseButton={false}
              className="w-[calc(100vw-2rem)] sm:max-w-[620px] max-h-[85vh] overflow-y-auto overflow-x-hidden pb-4 bg-card border-border text-foreground"
            >
              <DialogHeader className="flex flex-row items-start justify-between gap-3 bg-transparent pb-2 pr-0 min-w-0">
                <div className="space-y-1 min-w-0 flex-1">
                  <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2 min-w-0">
                    <History className="w-5 h-5 text-foreground shrink-0" />
                    <span className="truncate">Version History</span>
                  </DialogTitle>
                  {historyRule?.title && (
                    <p className="text-xs font-medium text-muted-foreground break-words">
                      {historyRule.title}
                    </p>
                  )}
                  <DialogDescription className="text-xs text-muted-foreground break-words">
                    {selectedHistoryVersion
                      ? `Viewing v${normalizeVersion(selectedHistoryVersion.version_number)} (${selectedHistoryVersion.is_current ? 'Current' : 'Previous version'})`
                      : 'Select any version to view its read-only content and acknowledgment record'}
                  </DialogDescription>
                </div>
                <DialogClose
                  render={
                    <Button
                      variant="ghost"
                      className="flex items-center justify-center h-8 w-8 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 shrink-0 transition-all cursor-pointer"
                      size="icon"
                      aria-label="Close dialog"
                    />
                  }
                >
                  <X className="h-4 w-4" />
                  <span className="sr-only">Close</span>
                </DialogClose>
              </DialogHeader>

              <div className="pt-2 pb-1 space-y-3 min-w-0 overflow-x-hidden">
                {isLoadingHistory ? (
                  <div className="text-center py-8 text-muted-foreground text-xs">
                    Loading version history...
                  </div>
                ) : historyList.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground text-xs">
                    No version history found.
                  </div>
                ) : selectedHistoryVersion ? (
                  <div className="space-y-4 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border min-w-0">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="tabular-nums font-semibold text-sm text-foreground">
                          v{normalizeVersion(selectedHistoryVersion.version_number)}
                        </span>
                        {selectedHistoryVersion.is_current ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Current
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            Previous version
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedHistoryVersion(null)}
                          className="text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
                        >
                          All versions
                        </button>
                        {!selectedHistoryVersion.is_current && (
                          <button
                            type="button"
                            onClick={() => {
                              const currentVer = historyList.find(v => v.is_current) || historyList[0]
                              if (currentVer) setSelectedHistoryVersion(currentVer)
                            }}
                            className="text-primary hover:text-primary/80 font-medium underline underline-offset-2 transition-colors"
                          >
                            Back to current
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-muted-foreground bg-muted/30 p-3 rounded-lg border border-border min-w-0">
                      <div className="min-w-0 break-words">
                        <span className="font-medium text-foreground">Effective:</span>{' '}
                        {formatDate(selectedHistoryVersion.effective_date)}
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="font-medium text-foreground">Published:</span>{' '}
                        {formatDate(selectedHistoryVersion.published_at || selectedHistoryVersion.created_at)}
                      </div>
                      <div className="min-w-0 break-words">
                        <span className="font-medium text-foreground">Published by:</span>{' '}
                        {selectedHistoryVersion.published_by_name || 'HR / Management'}
                      </div>
                    </div>

                    {/* Read-only content (cannot be acknowledged or edited) */}
                    <div className="p-4 rounded-lg bg-muted/20 border border-border text-xs sm:text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap break-words min-w-0">
                      {selectedHistoryVersion.content || 'No content provided.'}
                    </div>

                    {historyRule && (
                      <div className="pt-2 border-t border-border/60 text-xs min-w-0">
                        {(() => {
                          const verAck = getAck(historyRule.id, selectedHistoryVersion.version_number)
                          if (verAck) {
                            return (
                              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                Acknowledged on {formatDate(verAck.acknowledged_at)}
                              </span>
                            )
                          }
                          return (
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              Not acknowledged
                            </span>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative pl-6 space-y-3 min-w-0 before:absolute before:left-[5px] before:top-2.5 before:bottom-2.5 before:w-[1px] before:bg-border">
                    {historyList.map((ver) => {
                      const verAck = historyRule ? getAck(historyRule.id, ver.version_number) : undefined
                      return (
                        <div key={ver.id} className="relative min-w-0">
                          <div className={cn(
                            "absolute left-[-24px] top-3.5 w-3 h-3 rounded-full border-2",
                            ver.is_current ? "bg-emerald-500 border-emerald-500/40" : "bg-muted border-border"
                          )} />
                          <div className="w-full min-w-0 p-3.5 rounded-lg bg-muted/40 border border-border space-y-2.5">
                            {/* Top row: version tag + Current badge on left, acknowledgment status on right */}
                            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="tabular-nums font-semibold text-xs text-foreground">
                                  v{normalizeVersion(ver.version_number)}
                                </span>
                                {ver.is_current && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                    Current
                                  </span>
                                )}
                              </div>
                              {verAck ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                  Acknowledged on {formatDate(verAck.acknowledged_at)}
                                </span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">
                                  Not acknowledged
                                </span>
                              )}
                            </div>

                            {/* Second row: two aligned columns for dates, then Published by */}
                            <div className="space-y-1 text-[11px] text-muted-foreground min-w-0">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 min-w-0">
                                <span className="min-w-0 break-words">
                                  Effective: {formatDate(ver.effective_date)}
                                </span>
                                <span className="min-w-0 break-words">
                                  Published: {formatDate(ver.published_at || ver.created_at)}
                                </span>
                              </div>
                              <div className="min-w-0 break-words">
                                Published by: {ver.published_by_name || 'HR / Management'}
                              </div>
                            </div>

                            {/* Thin divider + 2-line preview + View full link */}
                            <div className="pt-2.5 border-t border-border/60 space-y-1.5 min-w-0">
                              <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                                {ver.content}
                              </p>
                              <button
                                type="button"
                                onClick={() => setSelectedHistoryVersion(ver)}
                                className="text-[11px] font-medium text-primary hover:text-primary/80 underline underline-offset-2 transition-colors cursor-pointer"
                              >
                                View full
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>

                  {/* Publish New Version Confirmation Dialog */}
                  <Dialog open={isPublishConfirmOpen} onOpenChange={setIsPublishConfirmOpen}>
                    <DialogContent showCloseButton={false} className="w-[calc(100vw-2rem)] sm:max-w-[440px] bg-card border-border text-foreground">
                      <DialogHeader className="bg-transparent">
                        <DialogTitle className="text-base font-bold text-foreground">
                          Publish as v{nextVersionLabel}?
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground pt-1">
                          This will add version v{nextVersionLabel} to &ldquo;{newRule.title}&rdquo; and set it as the current version. Employees will be required to acknowledge this new version.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter className="flex flex-row items-center justify-end gap-2 pt-3">
                        <Button
                          variant="outline"
                          onClick={() => setIsPublishConfirmOpen(false)}
                          disabled={isSubmitting}
                          className="text-xs h-9 px-4"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={executeSaveRule}
                          disabled={isSubmitting}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs h-9 px-4"
                        >
                          {isSubmitting ? "Publishing..." : `Publish v${nextVersionLabel}`}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Acknowledgments Tracker Dialog (Admin / HR only) */}
                  <Dialog
                    open={!!ackModalRule}
                    onOpenChange={(open) => {
                      if (!open) {
                        setAckModalRule(null)
                        setAckStatusData(null)
                        setIsReminderConfirmOpen(false)
                      }
                    }}
                  >
                    <DialogContent
                      showCloseButton={false}
                      className="w-[calc(100vw-2rem)] sm:max-w-[740px] h-[84vh] max-h-[700px] flex flex-col overflow-hidden bg-card border-border text-foreground"
                    >
                      <DialogHeader className="flex flex-row items-center justify-between gap-3 bg-transparent pb-3 border-b border-border pr-0 shrink-0">
                        <div className="min-w-0 flex-1">
                          <DialogTitle className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2 truncate">
                            <Users className="w-5 h-5 text-foreground shrink-0" />
                            <span className="truncate">
                              Acknowledgments: {ackModalRule?.title} (v{ackStatusData?.versionNumber || ackModalVersion})
                            </span>
                          </DialogTitle>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {ackStatusData && ackStatusData.versions.length > 0 && (
                            <Select
                              value={ackModalVersion}
                              onValueChange={(val) => {
                                if (!ackModalRule || !val) return
                                setAckModalVersion(val)
                                setAckPage(1)
                                loadAckStatus(ackModalRule.id, { versionNumber: val, page: 1 })
                              }}
                            >
                              <SelectTrigger className="!h-8 w-auto min-w-[74px] px-2.5 text-xs bg-background border-border">
                                <span className="tabular-nums">v{ackModalVersion}</span>
                              </SelectTrigger>
                              <SelectContent className="bg-popover border-border text-popover-foreground">
                                {ackStatusData.versions.map((v) => (
                                  <SelectItem key={v.id} value={v.version_number} className="text-xs">
                                    v{v.version_number}{v.is_current ? ' (Current)' : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}

                          <DialogClose
                            render={
                              <Button
                                variant="ghost"
                                className="flex items-center justify-center h-8 w-8 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 shrink-0 transition-all cursor-pointer"
                                size="icon"
                                aria-label="Close dialog"
                              />
                            }
                          >
                            <X className="h-4 w-4" />
                            <span className="sr-only">Close</span>
                          </DialogClose>
                        </div>
                      </DialogHeader>

                      {/* Filters */}
                      {ackStatusData && (
                        <div className="pt-3 pb-1 shrink-0">
                          {/* Filters Row */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            {/* All / Acknowledged / Pending Toggle */}
                            <div className="inline-flex h-9 items-center rounded-lg border border-border bg-muted/40 p-0.5 shrink-0">
                              {(['all', 'pending', 'acknowledged'] as const).map((tab) => (
                                <button
                                  key={tab}
                                  type="button"
                                  onClick={() => {
                                    if (!ackModalRule) return
                                    setAckFilter(tab)
                                    setAckPage(1)
                                    loadAckStatus(ackModalRule.id, { filter: tab, page: 1 })
                                  }}
                                  className={cn(
                                    "h-full px-2.5 rounded-md text-xs font-medium capitalize transition-colors flex items-center justify-center",
                                    ackFilter === tab
                                      ? "bg-background text-foreground shadow-xs"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {tab}
                                </button>
                              ))}
                            </div>

                            {/* Search by name */}
                            <div className="relative flex-1 min-w-0">
                              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                              <input
                                type="text"
                                value={ackSearch}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setAckSearch(val)
                                  setAckPage(1)
                                  if (ackModalRule) {
                                    loadAckStatus(ackModalRule.id, { search: val, page: 1 })
                                  }
                                }}
                                placeholder="Search Employee..."
                                className="w-full h-9 pl-8 pr-3 rounded-lg bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-ring"
                              />
                            </div>

                            {/* Department filter */}
                            <Select
                              value={ackDepartment}
                              onValueChange={(val) => {
                                if (!ackModalRule || !val) return
                                setAckDepartment(val)
                                setAckPage(1)
                                loadAckStatus(ackModalRule.id, { department: val, page: 1 })
                              }}
                            >
                              <SelectTrigger className="!h-9 w-full sm:w-[155px] text-xs bg-background border-border">
                                <span className="truncate">
                                  {ackDepartment === 'all' ? 'All Departments' : ackDepartment}
                                </span>
                              </SelectTrigger>
                              <SelectContent className="bg-popover border-border text-popover-foreground">
                                <SelectItem value="all" className="text-xs">All Departments</SelectItem>
                                {ackStatusData.departments.map((dept) => (
                                  <SelectItem key={dept} value={dept} className="text-xs">
                                    {dept}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}

                      {/* Internal Scrollable List */}
                      <div className="flex-1 overflow-y-auto min-h-0 py-2 space-y-2 pr-1">
                        {isLoadingAckStatus && !ackStatusData ? (
                          <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Loading acknowledgments...</span>
                          </div>
                        ) : !ackStatusData || ackStatusData.rows.length === 0 ? (
                          <div className="text-center py-12 text-xs text-muted-foreground">
                            No employees match the current filters.
                          </div>
                        ) : (
                          ackStatusData.rows.map((emp) => {
                            const initials = emp.name
                              .split(' ')
                              .filter(Boolean)
                              .slice(0, 2)
                              .map((p) => p[0]?.toUpperCase())
                              .join('') || 'E'
                            return (
                              <div
                                key={emp.userId}
                                className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-border bg-muted/20"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {emp.profilePhoto ? (
                                    <img
                                      src={emp.profilePhoto}
                                      alt={emp.name}
                                      className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                                    />
                                  ) : (
                                    <div className="w-9 h-9 rounded-full bg-secondary border border-border flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
                                      {initials}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs sm:text-sm font-medium text-foreground truncate">
                                      {emp.name}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {emp.department}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  {emp.status === 'Acknowledged' ? (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Acknowledged
                                      </span>
                                      <p className="text-[10px] text-muted-foreground">
                                        {formatISTDateTime(emp.acknowledgedAt)}
                                      </p>
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                                      <Clock className="w-3 h-3" />
                                      Not acknowledged
                                    </span>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>

                      {/* Footer: Pagination + Export Excel + Send Reminder */}
                      <DialogFooter className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-border pt-3 shrink-0">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {ackStatusData && ackStatusData.totalFiltered > ackStatusData.pageSize && (
                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                disabled={ackPage <= 1 || isLoadingAckStatus}
                                onClick={() => {
                                  if (!ackModalRule) return
                                  const next = ackPage - 1
                                  setAckPage(next)
                                  loadAckStatus(ackModalRule.id, { page: next })
                                }}
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </Button>
                              <span className="text-[11px] tabular-nums">
                                {ackPage} / {Math.ceil(ackStatusData.totalFiltered / ackStatusData.pageSize)}
                              </span>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                disabled={
                                  ackPage >= Math.ceil(ackStatusData.totalFiltered / ackStatusData.pageSize) ||
                                  isLoadingAckStatus
                                }
                                onClick={() => {
                                  if (!ackModalRule) return
                                  const next = ackPage + 1
                                  setAckPage(next)
                                  loadAckStatus(ackModalRule.id, { page: next })
                                }}
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button
                            onClick={() => setIsReminderConfirmOpen(true)}
                            disabled={!ackStatusData || ackStatusData.summary.pending === 0 || isSendingReminder}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-8 px-3 gap-1.5"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>Send reminder</span>
                          </Button>
                        </div>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Send Reminder Confirmation Dialog */}
                  <Dialog open={isReminderConfirmOpen} onOpenChange={setIsReminderConfirmOpen}>
                    <DialogContent showCloseButton={false} className="w-[calc(100vw-2rem)] sm:max-w-[420px] bg-card border-border text-foreground">
                      <DialogHeader className="bg-transparent">
                        <DialogTitle className="text-base font-bold text-foreground">
                          Send acknowledgment reminder?
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground pt-1">
                          This will send one notification to the {ackStatusData?.summary.pending || 0} pending employee
                          {ackStatusData?.summary.pending === 1 ? '' : 's'} for &ldquo;{ackModalRule?.title}&rdquo; (v{ackModalVersion}).
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter className="flex flex-row items-center justify-end gap-2 pt-3">
                        <Button
                          variant="outline"
                          onClick={() => setIsReminderConfirmOpen(false)}
                          disabled={isSendingReminder}
                          className="text-xs h-9 px-4"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleSendReminder}
                          disabled={isSendingReminder}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs h-9 px-4"
                        >
                          {isSendingReminder ? 'Sending...' : 'Send reminder'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Add / Edit Rule Dialog */}
                  <Dialog open={isAddOpen} onOpenChange={(val) => {
                    setIsAddOpen(val)
                    if (!val) {
                      setEditingRuleId(null)
                      setNewRule({ status: 'Draft', category: activeCategory })
                      setChangeType('Minor')
                    }
                  }}>
                    <DialogContent showCloseButton={false} className="w-[calc(100vw-1.5rem)] sm:max-w-[600px] max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border-border text-foreground">
                      <DialogHeader className="flex flex-row items-center justify-between gap-3 bg-transparent pb-2 pr-0">
                        <div className="space-y-1 min-w-0">
                          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-bold text-foreground">
                            <BookOpen className="h-5 w-5 text-foreground shrink-0" />
                            {editingRuleId ? 'Edit Rule' : 'Add New Rule'}
                          </DialogTitle>
                          <DialogDescription className="hidden sm:block text-xs text-muted-foreground">
                            {editingRuleId
                              ? 'Update rule details or create a new version.'
                              : 'Create a new company policy for employees to view and acknowledge.'}
                          </DialogDescription>
                        </div>
                        <DialogClose
                          render={
                            <Button
                              variant="ghost"
                              className="flex items-center justify-center h-8 w-8 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 shrink-0 transition-all cursor-pointer"
                              size="icon"
                              aria-label="Close dialog"
                            />
                          }
                        >
                          <X className="h-4 w-4" />
                          <span className="sr-only">Close</span>
                        </DialogClose>
                      </DialogHeader>

                      <div className="grid gap-3 sm:gap-4 py-3 sm:py-4">
                        {/* Title */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 items-start sm:items-center gap-1.5 sm:gap-4">
                          <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground">Title</Label>
                          <Input
                            className="col-span-1 sm:col-span-3 min-h-[40px] text-xs sm:text-sm"
                            value={newRule.title || ''}
                            onChange={e => setNewRule({ ...newRule, title: e.target.value })}
                            placeholder="Rule title"
                          />
                        </div>

                        {/* Category & Status (2-col on mobile, separate rows on sm+) */}
                        <div className="grid grid-cols-2 sm:contents gap-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-4 items-start sm:items-center gap-1.5 sm:gap-4">
                            <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground">Category</Label>
                            <div className="col-span-1 sm:col-span-3 w-full">
                              <Select
                                value={newRule.category}
                                onValueChange={(val) => setNewRule({ ...newRule, category: val as any })}
                              >
                                <SelectTrigger className="min-h-[40px] w-full text-xs sm:text-sm">
                                  <SelectValue placeholder="Select Category" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover border-border text-popover-foreground">
                                  {CATEGORIES.map(c => (
                                    <SelectItem key={c} value={c}>{c}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 items-start sm:items-center gap-1.5 sm:gap-4">
                            <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground">Status</Label>
                            <div className="col-span-1 sm:col-span-3 w-full">
                              <Select
                                value={newRule.status}
                                onValueChange={(val) => setNewRule({ ...newRule, status: val as any })}
                              >
                                <SelectTrigger className="min-h-[40px] w-full text-xs sm:text-sm">
                                  <SelectValue placeholder="Select Status" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover border-border text-popover-foreground">
                                  <SelectItem value="Draft">Draft</SelectItem>
                                  <SelectItem value="Published">Published</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        {/* Change Type (if editing published rule) */}
                        {editingRuleId && (
                          <div className="grid grid-cols-1 sm:grid-cols-4 items-start sm:items-center gap-1.5 sm:gap-4">
                            <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground">Change Type</Label>
                            <div className="col-span-1 sm:col-span-3">
                              <Select
                                value={changeType}
                                onValueChange={(val) => setChangeType(val as any)}
                              >
                                <SelectTrigger className="min-h-[40px] w-full text-xs sm:text-sm">
                                  <span>
                                    {changeType === 'Major' ? 'Major (e.g. v1.0 → v2.0)' : 'Minor (e.g. v1.0 → v1.1)'}
                                  </span>
                                </SelectTrigger>
                                <SelectContent className="bg-popover border-border text-popover-foreground">
                                  <SelectItem value="Minor">Minor (e.g. v1.0 → v1.1)</SelectItem>
                                  <SelectItem value="Major">Major (e.g. v1.0 → v2.0)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        )}

                        {/* Effective Date */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 items-start sm:items-center gap-1.5 sm:gap-4">
                          <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground">Effective Date</Label>
                          <div className="col-span-1 sm:col-span-3">
                            <DatePicker
                              value={newRule.effective_date || ''}
                              onChange={val => setNewRule({ ...newRule, effective_date: val })}
                              placeholder="Select Date"
                            />
                          </div>
                        </div>

                        {/* Description */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 items-start gap-1.5 sm:gap-4">
                          <Label className="text-left sm:text-right text-xs sm:text-sm text-foreground mt-1 sm:mt-3">Description</Label>
                          <Textarea
                            className="col-span-1 sm:col-span-3 min-h-[140px]"
                            value={newRule.description || ''}
                            onChange={e => setNewRule({ ...newRule, description: e.target.value })}
                            placeholder="Rule details & procedures..."
                          />
                        </div>
                      </div>

                      <DialogFooter className="grid grid-cols-2 sm:flex sm:flex-row sm:items-center sm:justify-center gap-2.5 sm:gap-3 border-t border-border pt-3 w-full">
                        <Button
                          variant="outline"
                          onClick={() => setIsAddOpen(false)}
                          className="w-full sm:w-auto text-xs h-11 sm:h-9 px-4 rounded-xl sm:rounded-lg"
                        >
                          Cancel
                        </Button>
                        <Button
                          disabled={isSubmitting}
                          onClick={handleCreateRule}
                          className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs h-11 sm:h-9 px-4 rounded-xl sm:rounded-lg transition-colors"
                        >
                          {isSubmitting ? "Saving..." : "Save Rule"}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
                )
}
