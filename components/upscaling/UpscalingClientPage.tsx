'use client'

import { useState, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  GraduationCap,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { MonthYearPicker, type MonthYearValue } from '@/components/common/MonthYearPicker'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Dropdown } from '@/components/ui/Dropdown'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { formatMinutesToDuration } from '@/lib/utils/upscaling'
import {
  deleteUpscalingItemAction,
  getMyUpscalingItemsAction,
  getOrganizationUpscalingAuditAction,
  updateUpscalingProgressAction,
} from '@/lib/actions/upscaling'
import {
  ADMIN_AUDIT_STATUSES,
  HR_AUDIT_STATUSES,
  UPSCALING_STATUSES,
  type UpscalingAuditItem,
  type UpscalingAuditResult,
  type UpscalingEmployeeMeta,
  type UpscalingItem,
  type UpscalingWindowInfo,
} from '@/types/upscaling'
import type { AppRole } from '@/config/rbac'
import { UpscalingTopicModal } from './UpscalingTopicModal'
import { UpscalingProgressModal } from './UpscalingProgressModal'
import { UpscalingAuditModal } from './UpscalingAuditModal'

interface UpscalingClientPageProps {
  userRole: AppRole
  currentUserId: string
  initialMyItems: UpscalingItem[]
  initialWindow: UpscalingWindowInfo
  initialAuditData: UpscalingAuditResult | null
  assignableEmployees: UpscalingEmployeeMeta[]
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
    case 'In Progress':
      return 'bg-blue-500/15 text-blue-500 border-blue-500/30'
    case 'Carried Forward':
      return 'bg-amber-500/15 text-amber-500 border-amber-500/30'
    default:
      return 'bg-slate-500/15 text-slate-400 border-slate-500/30'
  }
}

function getAuditBadgeClass(status: string): string {
  switch (status) {
    case 'Approved':
    case 'Verified':
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
    case 'Reviewed':
      return 'bg-blue-500/15 text-blue-500 border-blue-500/30'
    case 'Needs Follow-up':
    case 'Needs Attention':
      return 'bg-rose-500/15 text-rose-500 border-rose-500/30'
    default:
      return 'bg-muted text-muted-foreground border-border/60'
  }
}

export function UpscalingClientPage({
  userRole,
  currentUserId,
  initialMyItems,
  initialWindow,
  initialAuditData,
  assignableEmployees,
}: UpscalingClientPageProps) {
  const isAdmin = userRole === 'Admin'
  const isHR = userRole === 'HR'
  const isAuditor = isAdmin || isHR

  const [period, setPeriod] = useState<MonthYearValue>({
    year: initialWindow.targetYear,
    month: initialWindow.targetMonth,
  })
  const [windowInfo, setWindowInfo] = useState<UpscalingWindowInfo>(initialWindow)
  const [myItems, setMyItems] = useState<UpscalingItem[]>(initialMyItems)
  const [auditData, setAuditData] = useState<UpscalingAuditResult | null>(initialAuditData)
  const [activeTab, setActiveTab] = useState<string>(isAdmin ? 'org-audit' : 'my-upscaling')
  const [loadingPeriod, setLoadingPeriod] = useState(false)

  // Modals
  const [topicModalOpen, setTopicModalOpen] = useState(false)
  const [progressModalItem, setProgressModalItem] = useState<UpscalingItem | null>(null)
  const [auditModalItem, setAuditModalItem] = useState<UpscalingAuditItem | null>(null)

  // Audit Filters
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('All')
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [auditStatusFilter, setAuditStatusFilter] = useState('All')
  const [showMissingOnly, setShowMissingOnly] = useState(false)

  const refreshData = useCallback(
    async (nextPeriod: MonthYearValue = period) => {
      setLoadingPeriod(true)
      try {
        const myPromise = getMyUpscalingItemsAction(nextPeriod.year, nextPeriod.month)
        const auditPromise = isAuditor
          ? getOrganizationUpscalingAuditAction({
              year: nextPeriod.year,
              month: nextPeriod.month,
            })
          : Promise.resolve(null)

        const [myRes, auditRes] = await Promise.all([myPromise, auditPromise])

        if (myRes.success && myRes.data) {
          setMyItems(myRes.data.items)
          setWindowInfo(myRes.data.window)
        }
        if (auditRes && auditRes.success && auditRes.data) {
          setAuditData(auditRes.data)
        }
      } finally {
        setLoadingPeriod(false)
      }
    },
    [isAuditor, period]
  )

  function handlePeriodChange(next: MonthYearValue) {
    setPeriod(next)
    refreshData(next)
  }

  async function handleQuickLog(itemId: string, minutes: number) {
    const res = await updateUpscalingProgressAction(itemId, { add_minutes: minutes })
    if (!res.success || !res.data) {
      toast.error(res.error || 'Failed to log time')
      return
    }
    toast.success(`Logged +${formatMinutesToDuration(minutes)}`)
    setMyItems((prev) => prev.map((it) => (it.id === itemId ? res.data! : it)))
    if (isAuditor) refreshData(period)
  }

  async function handleDeleteItem(itemId: string) {
    const res = await deleteUpscalingItemAction(itemId)
    if (!res.success) {
      toast.error(res.error || 'Could not delete topic')
      return
    }
    toast.success('Topic removed')
    setMyItems((prev) => prev.filter((it) => it.id !== itemId))
    if (isAuditor) refreshData(period)
  }

  // Personal KPIs
  const myStats = useMemo(() => {
    const total = myItems.length
    const completed = myItems.filter((i) => i.status === 'Completed').length
    const totalMinutes = myItems.reduce((acc, i) => acc + (i.time_spent_minutes || 0), 0)
    const totalEst = myItems.reduce((acc, i) => acc + Number(i.estimated_hours || 0), 0)
    const avgProgress =
      total > 0
        ? Math.round(myItems.reduce((acc, i) => acc + (i.progress_percent || 0), 0) / total)
        : 0
    return { total, completed, totalMinutes, totalEst, avgProgress }
  }, [myItems])

  // Filtered Audit Items (client-side instant filtering over current month's org dataset)
  const filteredAuditItems = useMemo(() => {
    if (!auditData) return []
    const q = search.trim().toLowerCase()
    return auditData.items.filter((item) => {
      if (departmentFilter !== 'All' && (item.department || '') !== departmentFilter) return false
      if (roleFilter !== 'All' && item.employee_role !== roleFilter) return false
      if (statusFilter !== 'All' && item.status !== statusFilter) return false
      if (auditStatusFilter !== 'All') {
        const currentAudit = isAdmin ? item.admin_audit_status : item.hr_audit_status
        if (currentAudit !== auditStatusFilter) return false
      }
      if (q) {
        const hay = [
          item.employee_name,
          item.employee_code || '',
          item.title,
          item.category,
          item.department || '',
          item.designation || '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [auditData, departmentFilter, roleFilter, statusFilter, auditStatusFilter, search, isAdmin])

  const groupedByEmployee = useMemo(() => {
    const map = new Map<
      string,
      {
        user_id: string
        employee_name: string
        employee_code: string | null
        employee_role: AppRole
        department: string | null
        designation: string | null
        totalMinutes: number
        totalEstimated: number
        items: UpscalingAuditItem[]
      }
    >()

    for (const item of filteredAuditItems) {
      const existing = map.get(item.user_id)
      if (existing) {
        existing.items.push(item)
        existing.totalMinutes += item.time_spent_minutes || 0
        existing.totalEstimated += Number(item.estimated_hours || 0)
      } else {
        map.set(item.user_id, {
          user_id: item.user_id,
          employee_name: item.employee_name,
          employee_code: item.employee_code,
          employee_role: item.employee_role,
          department: item.department,
          designation: item.designation,
          totalMinutes: item.time_spent_minutes || 0,
          totalEstimated: Number(item.estimated_hours || 0),
          items: [item],
        })
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.employee_name.localeCompare(b.employee_name)
    )
  }, [filteredAuditItems])

  function handleExportCsv() {
    if (!filteredAuditItems.length) {
      toast.error('No records to export')
      return
    }
    const headers = [
      'Employee',
      'Code',
      'Role',
      'Department',
      'Topic',
      'Category',
      'Status',
      'Progress %',
      'Estimated Hours',
      'Logged Time (mins)',
      'HR Audit Status',
      'HR Audit Note',
      'Admin Audit Status',
      'Admin Audit Note',
    ]
    const escape = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""')
      return `"${s}"`
    }
    const rows = filteredAuditItems.map((i) =>
      [
        i.employee_name,
        i.employee_code || '',
        i.employee_role,
        i.department || '',
        i.title,
        i.category,
        i.status,
        i.progress_percent,
        i.estimated_hours,
        i.time_spent_minutes,
        i.hr_audit_status,
        i.hr_audit_note || '',
        i.admin_audit_status,
        i.admin_audit_note || '',
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `upscaling-audit-${period.year}-${String(period.month).padStart(2, '0')}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success('Exported CSV summary')
  }

  const canAddPersonalTopic = isAdmin || windowInfo.isFirstWeekOpen

  const roleFilterOptions = [
    { label: 'All Roles', value: 'All' },
    { label: 'Employee', value: 'Employee' },
    { label: 'Manager', value: 'Manager' },
    ...(isAdmin ? [{ label: 'HR', value: 'HR' }] : []),
  ]

  const departmentOptions = [
    { label: 'All Departments', value: 'All' },
    ...(auditData?.departments || []).map((d) => ({ label: d, value: d })),
  ]

  const statusOptions = [
    { label: 'All Statuses', value: 'All' },
    ...UPSCALING_STATUSES.map((s) => ({ label: s, value: s })),
  ]

  const auditFilterOptions = [
    { label: 'All Audit States', value: 'All' },
    ...(isAdmin ? ADMIN_AUDIT_STATUSES : HR_AUDIT_STATUSES).map((s) => ({
      label: s,
      value: s,
    })),
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      <PageHeader
        title="Upscaling"
        subtitle="Monthly skill growth plans, learning hours, and audit"
        icon={GraduationCap}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {windowInfo.isFirstWeekOpen ? (
              <Badge className="bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-2.5 py-1 h-auto">
                <Sparkles className="h-3.5 w-3.5 mr-1" />
                Open: {windowInfo.remainingDays} day{windowInfo.remainingDays === 1 ? '' : 's'} left to add goals
              </Badge>
            ) : (
              <Badge className="bg-amber-500/15 text-amber-500 border border-amber-500/30 px-2.5 py-1 h-auto">
                <Lock className="h-3.5 w-3.5 mr-1" />
                Goal window closed (updates active)
              </Badge>
            )}
            <MonthYearPicker value={period} onChange={handlePeriodChange} />
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        {isAuditor && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="glass-card border border-border/60 p-1">
              {isAdmin ? (
                <>
                  <TabsTrigger value="org-audit" className="gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Org Audit (All + HR)
                  </TabsTrigger>
                  <TabsTrigger value="my-upscaling" className="gap-1.5">
                    <BookOpen className="h-4 w-4" />
                    My Upscaling
                  </TabsTrigger>
                </>
              ) : (
                <>
                  <TabsTrigger value="my-upscaling" className="gap-1.5">
                    <BookOpen className="h-4 w-4" />
                    My Upscaling
                  </TabsTrigger>
                  <TabsTrigger value="org-audit" className="gap-1.5">
                    <Users className="h-4 w-4" />
                    Team Audit (Employees)
                  </TabsTrigger>
                </>
              )}
            </TabsList>

            {activeTab === 'org-audit' && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setTopicModalOpen(true)}
                  className="gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  Add for Employee
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportCsv}
                  className="gap-1.5"
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
              </div>
            )}
          </div>
        )}

        {/* MY UPSCALING TAB */}
        <TabsContent value="my-upscaling" className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card rounded-xl p-4 border border-border/60">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Planned Topics</span>
                <BookOpen className="h-4 w-4 text-primary" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.total}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {period.year}-{String(period.month).padStart(2, '0')}
              </p>
            </div>

            <div className="glass-card rounded-xl p-4 border border-border/60">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Completed</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.completed}</p>
              <p className="text-xs text-muted-foreground mt-1">
                of {myStats.total} topic{myStats.total === 1 ? '' : 's'}
              </p>
            </div>

            <div className="glass-card rounded-xl p-4 border border-border/60">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Total Learning Time</span>
                <Clock className="h-4 w-4 text-blue-500" />
              </div>
              <p className="text-2xl font-bold mt-2">
                {formatMinutesToDuration(myStats.totalMinutes)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                vs {myStats.totalEst}h estimated
              </p>
            </div>

            <div className="glass-card rounded-xl p-4 border border-border/60">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Avg Progress</span>
                <TrendingUp className="h-4 w-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.avgProgress}%</p>
              <Progress value={myStats.avgProgress} className="h-1.5 mt-2" />
            </div>
          </div>

          {/* Action Bar + Window Notice */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 glass-card rounded-xl p-4 border border-border/60">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Monthly Learning Goals</p>
              <p className="text-xs text-muted-foreground">
                {canAddPersonalTopic
                  ? 'Add your skill topics during the 1st–7th of each month (IST). Log time and progress anytime.'
                  : 'New monthly topics can only be added during the 1st–7th of each month. You can still log time and update progress on existing topics.'}
              </p>
            </div>
            <Button
              onClick={() => setTopicModalOpen(true)}
              disabled={!canAddPersonalTopic || loadingPeriod}
              className="gap-1.5 shrink-0"
              title={
                canAddPersonalTopic
                  ? 'Add a new learning topic'
                  : 'New monthly topics can only be added during the 1st–7th of each month'
              }
            >
              {canAddPersonalTopic ? <Plus className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              Add Learning Topic
            </Button>
          </div>

          {/* Topics List */}
          {myItems.length === 0 ? (
            <div className="glass-card rounded-xl p-10 text-center border border-border/60 space-y-2">
              <GraduationCap className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
              <p className="text-sm font-medium">No Upscaling topics planned for this month</p>
              <p className="text-xs text-muted-foreground">
                {canAddPersonalTopic
                  ? 'Click "Add Learning Topic" to set your monthly learning goals.'
                  : 'The 1st–7th planning window for this month is closed.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myItems.map((item) => {
                const canDelete =
                  isAdmin ||
                  (isHR && item.user_id === currentUserId) ||
                  (windowInfo.isFirstWeekOpen && item.status !== 'Completed')

                return (
                  <div
                    key={item.id}
                    className="glass-card rounded-xl p-5 border border-border/60 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[11px]">
                              {item.category}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={cn('text-[11px]', getStatusBadgeClass(item.status))}
                            >
                              {item.status}
                            </Badge>
                          </div>
                          <h3 className="text-base font-semibold leading-snug">{item.title}</h3>
                        </div>

                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                            onClick={() => handleDeleteItem(item.id)}
                            title="Delete topic"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>

                      {item.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {item.description}
                        </p>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            Logged:{' '}
                            <strong className="text-foreground">
                              {formatMinutesToDuration(item.time_spent_minutes)}
                            </strong>{' '}
                            / {item.estimated_hours}h est
                          </span>
                          <span className="font-semibold text-primary">
                            {item.progress_percent}%
                          </span>
                        </div>
                        <Progress value={item.progress_percent} className="h-2" />
                      </div>

                      {item.learning_notes && (
                        <p className="text-xs bg-muted/40 rounded-lg p-2.5 text-foreground/85 line-clamp-2">
                          {item.learning_notes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {item.hr_audit_status !== 'Pending' && (
                          <Badge
                            variant="outline"
                            className={cn('text-[11px]', getAuditBadgeClass(item.hr_audit_status))}
                          >
                            HR: {item.hr_audit_status}
                          </Badge>
                        )}
                        {item.admin_audit_status !== 'Pending' && (
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[11px]',
                              getAuditBadgeClass(item.admin_audit_status)
                            )}
                          >
                            Admin: {item.admin_audit_status}
                          </Badge>
                        )}
                        {item.resource_url && (
                          <a
                            href={item.resource_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline ml-auto"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Resource
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/50">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleQuickLog(item.id, 30)}
                        >
                          +30m
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleQuickLog(item.id, 60)}
                        >
                          +1h
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setProgressModalItem(item)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Update Progress
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </TabsContent>

        {/* HR / ADMIN AUDIT TAB */}
        {isAuditor && (
          <TabsContent value="org-audit" className="space-y-5">
            {auditData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="glass-card rounded-xl p-4 border border-border/60">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Plans Submitted</span>
                      <BookOpen className="h-4 w-4 text-primary" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.totalPlansSubmitted}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {auditData.summary.completedCount} completed
                    </p>
                  </div>

                  <div className="glass-card rounded-xl p-4 border border-border/60">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Active Learners</span>
                      <UserCheck className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.activeLearners}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">With monthly plans</p>
                  </div>

                  <div
                    className="glass-card rounded-xl p-4 border border-border/60 cursor-pointer hover:border-amber-500/40 transition-colors"
                    onClick={() => setShowMissingOnly((v) => !v)}
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Missing This Month</span>
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2 text-amber-500">
                      {auditData.summary.missingThisMonthCount}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click to {showMissingOnly ? 'hide' : 'view'} list
                    </p>
                  </div>

                  <div className="glass-card rounded-xl p-4 border border-border/60">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Total Hours Logged</span>
                      <Clock className="h-4 w-4 text-blue-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.totalHoursLogged}h
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      vs {auditData.summary.totalEstimatedHours}h est
                    </p>
                  </div>

                  <div className="glass-card rounded-xl p-4 border border-border/60">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Pending Audit</span>
                      <Award className="h-4 w-4 text-rose-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.pendingAuditCount}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {isAdmin ? 'Admin review' : 'HR review'}
                    </p>
                  </div>
                </div>

                {/* Filters */}
                <div className="glass-card rounded-xl p-4 border border-border/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="relative">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      placeholder="Search employee or topic..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <Dropdown
                    options={departmentOptions}
                    value={departmentFilter}
                    onChange={setDepartmentFilter}
                  />
                  <Dropdown
                    options={roleFilterOptions}
                    value={roleFilter}
                    onChange={setRoleFilter}
                  />
                  <Dropdown
                    options={statusOptions}
                    value={statusFilter}
                    onChange={setStatusFilter}
                  />
                  <Dropdown
                    options={auditFilterOptions}
                    value={auditStatusFilter}
                    onChange={setAuditStatusFilter}
                  />
                </div>

                {/* Missing Plans Compliance Panel */}
                {showMissingOnly && (
                  <div className="glass-card rounded-xl p-4 border border-amber-500/30 bg-amber-500/5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold flex items-center gap-2 text-amber-500">
                        <AlertTriangle className="h-4 w-4" />
                        Employees Without Upscaling Plans ({auditData.missingEmployees.length})
                      </h3>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowMissingOnly(false)}
                      >
                        Close
                      </Button>
                    </div>
                    {auditData.missingEmployees.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        All active employees have submitted at least one Upscaling goal this month!
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {auditData.missingEmployees.map((emp) => (
                          <div
                            key={emp.user_id}
                            className="flex items-center justify-between rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate">{emp.employee_name}</p>
                              <p className="text-muted-foreground truncate">
                                {emp.role}
                                {emp.department ? ` • ${emp.department}` : ''}
                              </p>
                            </div>
                            <Badge variant="outline" className="text-[10px] shrink-0">
                              0 topics
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Grouped Employee Audit List */}
                {groupedByEmployee.length === 0 ? (
                  <div className="glass-card rounded-xl p-10 text-center border border-border/60 space-y-2">
                    <Users className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
                    <p className="text-sm font-medium">No matching Upscaling records found</p>
                    <p className="text-xs text-muted-foreground">
                      Try adjusting your filters or selecting another month.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedByEmployee.map((group) => {
                      const canHrAuditGroup =
                        isAdmin ||
                        (isHR &&
                          group.employee_role !== 'HR' &&
                          group.employee_role !== 'Admin' &&
                          group.user_id !== currentUserId)

                      return (
                        <div
                          key={group.user_id}
                          className="glass-card rounded-xl border border-border/60 overflow-hidden"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-muted/30 border-b border-border/50">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm">
                                    {group.employee_name}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[10px]',
                                      group.employee_role === 'HR'
                                        ? 'bg-purple-500/15 text-purple-400 border-purple-500/30'
                                        : group.employee_role === 'Manager'
                                          ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                                          : ''
                                    )}
                                  >
                                    {group.employee_role}
                                  </Badge>
                                  {group.employee_code && (
                                    <span className="text-xs text-muted-foreground">
                                      {group.employee_code}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {[group.department, group.designation].filter(Boolean).join(' • ') ||
                                    'General'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 text-xs">
                              <span className="text-muted-foreground">
                                Topics: <strong className="text-foreground">{group.items.length}</strong>
                              </span>
                              <span className="text-muted-foreground">
                                Time:{' '}
                                <strong className="text-foreground">
                                  {formatMinutesToDuration(group.totalMinutes)}
                                </strong>{' '}
                                / {group.totalEstimated}h est
                              </span>
                            </div>
                          </div>

                          <div className="divide-y divide-border/40">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                              >
                                <div className="space-y-1.5 flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium text-sm">{item.title}</span>
                                    <Badge variant="outline" className="text-[10px]">
                                      {item.category}
                                    </Badge>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px]',
                                        getStatusBadgeClass(item.status)
                                      )}
                                    >
                                      {item.status} ({item.progress_percent}%)
                                    </Badge>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                    <span>
                                      Logged: {formatMinutesToDuration(item.time_spent_minutes)} /{' '}
                                      {item.estimated_hours}h est
                                    </span>
                                    {item.resource_url && (
                                      <a
                                        href={item.resource_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-primary hover:underline"
                                      >
                                        <ExternalLink className="h-3 w-3" />
                                        Proof
                                      </a>
                                    )}
                                    {item.added_by_reason && (
                                      <span className="text-amber-500">
                                        Note: {item.added_by_reason}
                                      </span>
                                    )}
                                  </div>

                                  {item.learning_notes && (
                                    <p className="text-xs text-foreground/80 line-clamp-2">
                                      {item.learning_notes}
                                    </p>
                                  )}

                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px]',
                                        getAuditBadgeClass(item.hr_audit_status)
                                      )}
                                    >
                                      HR: {item.hr_audit_status}
                                    </Badge>
                                    {item.hr_audit_note && (
                                      <span className="text-xs text-muted-foreground">
                                        “{item.hr_audit_note}”
                                      </span>
                                    )}
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px]',
                                        getAuditBadgeClass(item.admin_audit_status)
                                      )}
                                    >
                                      Admin: {item.admin_audit_status}
                                    </Badge>
                                    {item.admin_audit_note && (
                                      <span className="text-xs text-muted-foreground">
                                        “{item.admin_audit_note}”
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {canHrAuditGroup && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="gap-1.5 text-xs"
                                      onClick={() => setAuditModalItem(item)}
                                    >
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                      Audit / Review
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </TabsContent>
        )}
      </Tabs>

      {/* Modals */}
      <UpscalingTopicModal
        open={topicModalOpen}
        onOpenChange={setTopicModalOpen}
        planYear={period.year}
        planMonth={period.month}
        isFirstWeekOpen={windowInfo.isFirstWeekOpen}
        allowOnBehalf={isAuditor && activeTab === 'org-audit'}
        assignableEmployees={assignableEmployees}
        onCreated={() => refreshData(period)}
      />

      <UpscalingProgressModal
        open={Boolean(progressModalItem)}
        onOpenChange={(open) => {
          if (!open) setProgressModalItem(null)
        }}
        item={progressModalItem}
        onUpdated={(updated) => {
          setMyItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
          if (isAuditor) refreshData(period)
        }}
      />

      {isAuditor && (
        <UpscalingAuditModal
          open={Boolean(auditModalItem)}
          onOpenChange={(open) => {
            if (!open) setAuditModalItem(null)
          }}
          item={auditModalItem}
          viewerRole={isAdmin ? 'Admin' : 'HR'}
          onAudited={() => refreshData(period)}
        />
      )}
    </div>
  )
}
