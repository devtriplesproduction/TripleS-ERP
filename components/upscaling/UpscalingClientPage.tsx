'use client'

import { useState, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  GraduationCap,
  ListChecks,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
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
import {
  deleteUpscalingItemAction,
  getMyUpscalingItemsAction,
  getOrganizationUpscalingAuditAction,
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
    case 'Verified':
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
    case 'Unverified':
      return 'bg-rose-500/15 text-rose-500 border-rose-500/30'
    default:
      return 'bg-muted text-muted-foreground border-border'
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
  const [auditModalReadOnly, setAuditModalReadOnly] = useState(false)

  // Audit Filters
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('All')
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [auditStatusFilter, setAuditStatusFilter] = useState('All')
  const [showMissingOnly, setShowMissingOnly] = useState(false)
  const [expandedEmployees, setExpandedEmployees] = useState<Set<string>>(new Set())

  function toggleEmployeeExpand(userId: string) {
    setExpandedEmployees((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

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

  // Personal KPIs
  const myStats = useMemo(() => {
    const total = myItems.length
    const inProgress = myItems.filter((i) => i.status === 'In Progress').length
    const completed = myItems.filter((i) => i.status === 'Completed').length
    const avgProgress =
      total > 0
        ? Math.round(myItems.reduce((acc, i) => acc + (i.progress_percent || 0), 0) / total)
        : 0
    return { total, inProgress, completed, avgProgress }
  }, [myItems])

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
        totalProgress: number
        items: UpscalingAuditItem[]
      }
    >()

    for (const item of filteredAuditItems) {
      const existing = map.get(item.user_id)
      if (existing) {
        existing.items.push(item)
        existing.totalProgress += item.progress_percent || 0
      } else {
        map.set(item.user_id, {
          user_id: item.user_id,
          employee_name: item.employee_name,
          employee_code: item.employee_code,
          employee_role: item.employee_role,
          department: item.department,
          designation: item.designation,
          totalProgress: item.progress_percent || 0,
          items: [item],
        })
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.employee_name.localeCompare(b.employee_name)
    )
  }, [filteredAuditItems])

  const orgAvgProgress = useMemo(() => {
    if (!auditData?.items.length) return 0
    return Math.round(
      auditData.items.reduce((acc, i) => acc + (i.progress_percent || 0), 0) /
        auditData.items.length
    )
  }, [auditData])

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
    <Tabs value={activeTab} onValueChange={setActiveTab} className="max-w-7xl mx-auto space-y-6 pb-12">
      <PageHeader
        title="Skill Upscaling"
        icon={GraduationCap}
        actions={
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
            {isHR && (
              <TabsList className="bg-card border border-border p-1 max-w-full overflow-x-auto no-scrollbar">
                <TabsTrigger value="my-upscaling" className="gap-1.5">
                  <BookOpen className="h-4 w-4" />
                  My Upscaling
                </TabsTrigger>
                <TabsTrigger value="org-audit" className="gap-1.5">
                  <Users className="h-4 w-4" />
                  Team Audit (Employees)
                </TabsTrigger>
              </TabsList>
            )}
            {isAuditor && activeTab === 'org-audit' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setTopicModalOpen(true)}
                className="gap-1.5 h-9 px-3 text-xs sm:text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Assign Topic</span>
                <span className="hidden sm:inline">Assign Learning Topic</span>
              </Button>
            )}
            <MonthYearPicker value={period} onChange={handlePeriodChange} />
          </div>
        }
      />

        {/* MY UPSCALING TAB (Employee, Manager, HR only) */}
        {!isAdmin && (
          <TabsContent value="my-upscaling" className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Planned Topics</span>
                <BookOpen className="h-4 w-4 text-primary" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.total}</p>
            </div>

            <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Completed</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.completed}</p>
            </div>

            <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>In Progress</span>
                <SlidersHorizontal className="h-4 w-4 text-blue-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.inProgress}</p>
            </div>

            <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Avg Progress</span>
                <TrendingUp className="h-4 w-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{myStats.avgProgress}%</p>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card rounded-xl p-4 border border-border">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Monthly Learning Goals</p>
              <p className="text-xs text-muted-foreground">
                Add your skill topics and update your learning progress anytime.
              </p>
            </div>
            <Button
              onClick={() => setTopicModalOpen(true)}
              disabled={loadingPeriod}
              className="gap-1.5 shrink-0"
            >
              <Plus className="h-4 w-4" />
              Add Learning Topic
            </Button>
          </div>

          {/* Topics List */}
          {myItems.length === 0 ? (
            <div className="bg-card rounded-xl p-10 text-center border border-border space-y-2">
              <GraduationCap className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
              <p className="text-sm font-medium">No Upscaling topics planned for this month</p>
              <p className="text-xs text-muted-foreground">
                Click &quot;Add Learning Topic&quot; to set your monthly learning goals.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {myItems.map((item) => {
                const canDelete =
                  isAdmin ||
                  (isHR && item.user_id === currentUserId) ||
                  item.status !== 'Completed'

                return (
                  <div
                    key={item.id}
                    className="bg-card rounded-xl p-4 border border-border flex flex-col justify-between gap-3"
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
                          <span className="text-muted-foreground">Progress</span>
                          <span className="font-semibold text-primary">
                            {item.progress_percent}%
                          </span>
                        </div>
                        <Progress value={item.progress_percent} className="h-2" />
                      </div>

                      {item.learning_notes && (
                        <p className="text-xs bg-card-nested rounded-lg p-2.5 text-foreground/85 line-clamp-2">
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

                    <div className="flex items-center justify-end pt-3 border-t border-border/50">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setProgressModalItem(item)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Update Progress
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </TabsContent>
        )}

        {/* HR / ADMIN AUDIT TAB */}
        {isAuditor && (
          <TabsContent value="org-audit" className="space-y-5">
            {auditData && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
                  <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Plans Submitted</span>
                      <BookOpen className="h-4 w-4 text-primary" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.totalPlansSubmitted}
                    </p>
                  </div>

                  <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Active Learners</span>
                      <UserCheck className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2">
                      {auditData.summary.activeLearners}
                    </p>
                  </div>

                  <div
                    className="bg-card rounded-xl p-3 sm:p-4 border border-border cursor-pointer hover:border-amber-500/40 transition-colors"
                    onClick={() => setShowMissingOnly((v) => !v)}
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Missing This Month</span>
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2 text-amber-500">
                      {auditData.summary.missingThisMonthCount}
                    </p>
                  </div>

                  <div className="bg-card rounded-xl p-3 sm:p-4 border border-border">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Avg Progress</span>
                      <TrendingUp className="h-4 w-4 text-blue-500" />
                    </div>
                    <p className="text-2xl font-bold mt-2">{orgAvgProgress}%</p>
                  </div>

                  <div className="bg-card rounded-xl p-3 sm:p-4 border border-border col-span-2 lg:col-span-1 flex items-center justify-between lg:block">
                    <div className="flex items-center gap-2 lg:justify-between text-xs text-muted-foreground">
                      <Award className="h-4 w-4 text-rose-500 lg:order-2 shrink-0" />
                      <span className="lg:order-1">Pending Audit</span>
                    </div>
                    <p className="text-2xl font-bold lg:mt-2">
                      {auditData.summary.pendingAuditCount}
                    </p>
                  </div>
                </div>

                {/* Filters */}
                <div className="bg-card rounded-xl p-2 border border-border grid grid-cols-2 lg:grid-cols-5 gap-2 items-center">
                  <div className="relative col-span-2 lg:col-span-1">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      placeholder="Search employee or topic..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9 h-9"
                    />
                  </div>
                  <Dropdown
                    options={departmentOptions}
                    value={departmentFilter}
                    onChange={setDepartmentFilter}
                    className="space-y-0"
                  />
                  <Dropdown
                    options={roleFilterOptions}
                    value={roleFilter}
                    onChange={setRoleFilter}
                    className="space-y-0"
                  />
                  <Dropdown
                    options={statusOptions}
                    value={statusFilter}
                    onChange={setStatusFilter}
                    className="space-y-0"
                  />
                  <Dropdown
                    options={auditFilterOptions}
                    value={auditStatusFilter}
                    onChange={setAuditStatusFilter}
                    className="space-y-0"
                  />
                </div>

                {/* Missing Plans Compliance Panel */}
                {showMissingOnly && (
                  <div className="bg-card rounded-xl p-4 border border-amber-500/30 bg-amber-500/5 space-y-3">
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
                            className="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2 text-xs"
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
                  <div className="bg-card rounded-xl p-10 text-center border border-border space-y-2">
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
                      const isExpanded = expandedEmployees.has(group.user_id)

                      return (
                        <div
                          key={group.user_id}
                          className="bg-card rounded-xl border border-border overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => toggleEmployeeExpand(group.user_id)}
                            className={cn(
                              'w-full text-left flex items-center justify-between gap-2.5 sm:gap-3 px-4 py-3 sm:px-5 sm:py-3.5 bg-muted/30 hover:bg-muted/50 transition-colors cursor-pointer',
                              isExpanded && 'border-b border-border/50'
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                              )}
                              <div className="min-w-0 flex-1 sm:space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                                  <span className="font-semibold text-sm leading-snug truncate sm:whitespace-normal">
                                    {group.employee_name}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'hidden sm:inline-flex text-[10px] shrink-0 whitespace-nowrap',
                                      group.employee_role === 'HR'
                                        ? 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30'
                                        : group.employee_role === 'Manager'
                                          ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30'
                                          : ''
                                    )}
                                  >
                                    {group.employee_role}
                                  </Badge>
                                  {group.employee_code && (
                                    <span className="hidden sm:inline text-xs text-muted-foreground whitespace-nowrap shrink-0">
                                      {group.employee_code}
                                    </span>
                                  )}
                                </div>
                                <p className="hidden sm:block text-xs text-muted-foreground truncate">
                                  {[group.department, group.designation].filter(Boolean).join(' • ') ||
                                    'General'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-3 text-xs shrink-0 whitespace-nowrap">
                              <span className="hidden sm:inline text-muted-foreground">
                                Topics: <strong className="text-foreground">{group.items.length}</strong>
                              </span>
                              <span className="text-muted-foreground">
                                <span className="hidden sm:inline">Avg Progress: </span>
                                <strong className="text-foreground">
                                  {group.items.length > 0
                                    ? Math.round(group.totalProgress / group.items.length)
                                    : 0}
                                  %
                                </strong>
                              </span>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="divide-y divide-border/40">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className="px-4 py-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-4"
                              >
                                <div className="space-y-2 flex-1 min-w-0">
                                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAuditModalReadOnly(!canHrAuditGroup)
                                        setAuditModalItem(item)
                                      }}
                                      className="font-semibold text-sm text-left leading-snug hover:text-primary hover:underline cursor-pointer"
                                    >
                                      {item.title}
                                    </button>
                                    <div className="flex flex-wrap items-center gap-1.5">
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
                                      {(item.checklist?.length || 0) > 0 && (
                                        <Badge variant="outline" className="text-[10px] gap-1">
                                          <ListChecks className="h-3 w-3 text-primary" />
                                          {(item.checklist || []).filter((c) => c.is_completed).length}/
                                          {(item.checklist || []).length} Checklist
                                        </Badge>
                                      )}
                                    </div>
                                  </div>

                                  {item.description && (
                                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                                      {item.description}
                                    </p>
                                  )}

                                  {(item.resource_url || item.added_by_reason) && (
                                    <div className={cn(
                                      'flex-wrap items-center gap-3 text-xs text-muted-foreground',
                                      item.added_by_reason ? 'flex' : 'hidden sm:flex'
                                    )}>
                                      {item.resource_url && (
                                        <a
                                          href={item.resource_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="hidden sm:inline-flex items-center gap-1 text-primary hover:underline"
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
                                  )}

                                  {item.learning_notes && (
                                    <p className="hidden sm:line-clamp-2 text-xs text-foreground/80">
                                      {item.learning_notes}
                                    </p>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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

                                    {item.resource_url && (
                                      <a
                                        href={item.resource_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="sm:hidden inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0"
                                      >
                                        <ExternalLink className="h-3 w-3" />
                                        Proof
                                      </a>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 pt-0.5 lg:pt-0">
                                  {canHrAuditGroup ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="w-full sm:w-auto justify-center gap-1.5 h-9 sm:h-8 text-xs"
                                      onClick={() => {
                                        setAuditModalReadOnly(false)
                                        setAuditModalItem(item)
                                      }}
                                    >
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                      View Checklist & Audit
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="w-full sm:w-auto justify-center gap-1.5 h-9 sm:h-8 text-xs"
                                      onClick={() => {
                                        setAuditModalReadOnly(true)
                                        setAuditModalItem(item)
                                      }}
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                      View Checklist
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </TabsContent>
        )}
      {/* Modals */}
      <UpscalingTopicModal
        open={topicModalOpen}
        onOpenChange={setTopicModalOpen}
        planYear={period.year}
        planMonth={period.month}
        isFirstWeekOpen={windowInfo.isFirstWeekOpen}
        isAdmin={isAdmin}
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
          readOnlyAudit={auditModalReadOnly}
          onAudited={() => refreshData(period)}
        />
      )}
    </Tabs>
  )
}
