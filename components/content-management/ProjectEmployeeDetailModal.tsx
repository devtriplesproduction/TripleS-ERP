'use client'

import React, { useState, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  User,
  Plus,
  ExternalLink,
  FileText,
  CheckSquare,
  Search,
  Filter,
  Sparkles,
  ChevronRight,
  Layers,
  Eye,
  KanbanSquare,
  FolderKanban,
  X,
  ArrowRight,
  TrendingUp,
} from 'lucide-react'
import dayjs from 'dayjs'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import {
  ContentItem,
  ContentStatus,
  ContentPriority,
  computeDeadlineCategory,
} from '@/types/content-management'
import { Project, ProjectPriority, ProjectStatus } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'

export interface ProjectEmployeeData {
  id: string
  name: string
  profile_photo?: string
  department?: string
  designation?: string
  email?: string
  tasks: ContentItem[]
  totalTasks: number
  completedTasks: number
  inProgressTasks: number
  todoTasks: number
  overdueTasks: number
  progressPercent: number
}

export interface ProjectDetailData {
  id: string
  name: string
  matchedProject?: Project
  clientName: string
  priority: ProjectPriority
  status: ProjectStatus
  department?: string
  deadline: string | null
  description: string
  tasks: ContentItem[]
  totalTasks: number
  completedTasks: number
  inProgressTasks: number
  todoTasks: number
  overdueTasks: number
  progressPercent: number
  assignees: { id: string; name: string; profile_photo?: string }[]
  employeesData: ProjectEmployeeData[]
  unassignedTasks: ContentItem[]
}

interface ProjectEmployeeDetailModalProps {
  isOpen: boolean
  onClose: () => void
  project: ProjectDetailData | null
  allEmployees?: AssignableEmployee[]
  onViewTask: (task: ContentItem) => void
  onEditTask?: (task: ContentItem) => void
  onAddTask: (projectName: string, employeeId?: string) => void
  onViewOnBoard: (projectName: string) => void
  isAuthorizedManager?: boolean
}

export function ProjectEmployeeDetailModal({
  isOpen,
  onClose,
  project,
  allEmployees = [],
  onViewTask,
  onEditTask,
  onAddTask,
  onViewOnBoard,
  isAuthorizedManager = true,
}: ProjectEmployeeDetailModalProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL')
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>('ALL')

  // Reset local filters when project changes
  React.useEffect(() => {
    setSearchQuery('')
    setSelectedStatusFilter('ALL')
    setSelectedEmployeeFilter('ALL')
  }, [project?.id])

  if (!project) return null

  // Helpers for badges
  const getPriorityBadgeClass = (priority?: string) => {
    switch (priority?.toUpperCase()) {
      case 'URGENT':
        return 'bg-rose-500/15 text-rose-500 border-rose-500/30'
      case 'HIGH':
        return 'bg-amber-500/15 text-amber-500 border-amber-500/30'
      case 'MEDIUM':
        return 'bg-blue-500/15 text-blue-500 border-blue-500/30'
      default:
        return 'bg-muted text-muted-foreground border-border'
    }
  }

  const getStatusBadgeClass = (status?: string) => {
    switch (status) {
      case 'Completed':
      case 'COMPLETED':
        return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
      case 'In Progress':
      case 'IN_PROGRESS':
        return 'bg-blue-500/15 text-blue-500 border-blue-500/30'
      case 'In Review':
        return 'bg-purple-500/15 text-purple-500 border-purple-500/30'
      case 'To Do':
      case 'PLANNED':
        return 'bg-secondary text-muted-foreground border-border'
      case 'ON_HOLD':
        return 'bg-amber-500/15 text-amber-500 border-amber-500/30'
      default:
        return 'bg-muted text-muted-foreground border-border'
    }
  }

  const getContentTypeStyle = (type?: string) => {
    switch (type) {
      case 'Social Media Post':
        return 'bg-pink-500/10 text-pink-500 border-pink-500/20'
      case 'Blog':
      case 'Article':
        return 'bg-blue-500/10 text-blue-500 border-blue-500/20'
      case 'Website Content':
        return 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20'
      case 'Advertisement':
        return 'bg-orange-500/10 text-orange-500 border-orange-500/20'
      case 'Email Content':
        return 'bg-purple-500/10 text-purple-500 border-purple-500/20'
      default:
        return 'bg-secondary text-secondary-foreground border-border'
    }
  }

  // Filter employees and their tasks according to search and status filter
  const filteredEmployeesData = project.employeesData
    .filter((emp) => {
      if (selectedEmployeeFilter !== 'ALL' && emp.id !== selectedEmployeeFilter) {
        return false
      }
      return true
    })
    .map((emp) => {
      const filteredTasks = emp.tasks.filter((task) => {
        // Status filter
        if (selectedStatusFilter !== 'ALL') {
          if (selectedStatusFilter === 'In Progress') {
            if (task.status !== 'In Progress' && task.status !== 'In Review') return false
          } else if (task.status !== selectedStatusFilter) {
            return false
          }
        }
        // Search filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const matchTitle = task.title.toLowerCase().includes(q)
          const matchInstructions = (task.instructions || '').toLowerCase().includes(q)
          const matchSummary = (task.summary || '').toLowerCase().includes(q)
          const matchType = (task.content_type || '').toLowerCase().includes(q)
          const matchEmp = emp.name.toLowerCase().includes(q)
          return matchTitle || matchInstructions || matchSummary || matchType || matchEmp
        }
        return true
      })

      return {
        ...emp,
        filteredTasks,
      }
    })
    .filter((emp) => {
      // If a search query or status filter is active, only show employees with matching tasks or matching employee name
      if (searchQuery.trim() || selectedStatusFilter !== 'ALL') {
        return emp.filteredTasks.length > 0 || emp.name.toLowerCase().includes(searchQuery.toLowerCase())
      }
      return true
    })

  // Filter unassigned tasks
  const filteredUnassignedTasks = project.unassignedTasks.filter((task) => {
    if (selectedEmployeeFilter !== 'ALL') return false
    if (selectedStatusFilter !== 'ALL') {
      if (selectedStatusFilter === 'In Progress') {
        if (task.status !== 'In Progress' && task.status !== 'In Review') return false
      } else if (task.status !== selectedStatusFilter) {
        return false
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      return (
        task.title.toLowerCase().includes(q) ||
        (task.instructions || '').toLowerCase().includes(q) ||
        (task.summary || '').toLowerCase().includes(q) ||
        (task.content_type || '').toLowerCase().includes(q)
      )
    }
    return true
  })

  const totalVisibleTasks =
    filteredEmployeesData.reduce((acc, e) => acc + e.filteredTasks.length, 0) +
    filteredUnassignedTasks.length

  const allAssignedEmployees = project.employeesData

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="!max-w-4xl sm:!max-w-5xl p-0 overflow-hidden bg-card border-border flex flex-col max-h-[92vh] text-foreground shadow-2xl">
        {/* Header Bar */}
        <DialogHeader className="p-5 border-b border-border bg-muted/30 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 mt-0.5">
                <Briefcase className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle className="text-lg font-bold text-foreground tracking-tight truncate max-w-md">
                    {project.name}
                  </DialogTitle>
                  <Badge
                    variant="outline"
                    className={cn('text-[10px] font-bold uppercase tracking-wider', getStatusBadgeClass(project.status))}
                  >
                    {project.status?.replace('_', ' ')}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={cn('text-[10px] font-bold uppercase tracking-wider', getPriorityBadgeClass(project.priority))}
                  >
                    {project.priority}
                  </Badge>
                </div>
                <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground flex-wrap">
                  <span className="flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="font-medium text-foreground">{project.clientName}</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>
                      Deadline: {project.deadline ? dayjs(project.deadline).format('MMM D, YYYY') : 'Ongoing'}
                    </span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <FolderKanban className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Dept: {project.department || 'Content'}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose()
                  onViewOnBoard(project.name)
                }}
                className="h-8 px-3 text-xs font-semibold gap-1.5 rounded-xl cursor-pointer hover:bg-secondary"
                title="View deliverables for this project on the Task Board"
              >
                <KanbanSquare className="w-3.5 h-3.5 text-primary" />
                <span>Open on Board</span>
              </Button>

              {isAuthorizedManager && (
                <Button
                  size="sm"
                  onClick={() => {
                    onClose()
                    onAddTask(project.name)
                  }}
                  className="h-8 px-3 text-xs font-semibold gap-1.5 rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Deliverable</span>
                </Button>
              )}
            </div>
          </div>

          {/* Description */}
          {project.description && (
            <DialogDescription className="text-xs text-muted-foreground mt-2 line-clamp-2">
              {project.description}
            </DialogDescription>
          )}

          {/* Project Deliverables Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3.5 mt-3.5 border-t border-border/50">
            <div className="p-2.5 rounded-xl bg-background border border-border/80 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-muted-foreground block">Deliverables</span>
                <span className="text-base font-bold font-mono text-foreground">{project.totalTasks}</span>
              </div>
              <Layers className="w-4 h-4 text-muted-foreground/70" />
            </div>

            <div className="p-2.5 rounded-xl bg-background border border-border/80 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-blue-500 block">In Progress</span>
                <span className="text-base font-bold font-mono text-blue-500">{project.inProgressTasks}</span>
              </div>
              <Clock className="w-4 h-4 text-blue-500/70" />
            </div>

            <div className="p-2.5 rounded-xl bg-background border border-border/80 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-emerald-500 block">Completed</span>
                <span className="text-base font-bold font-mono text-emerald-500">{project.completedTasks}</span>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-500/70" />
            </div>

            <div className="p-2.5 rounded-xl bg-background border border-border/80 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-rose-500 block">Overdue</span>
                <span className="text-base font-bold font-mono text-rose-500">{project.overdueTasks}</span>
              </div>
              <AlertTriangle className="w-4 h-4 text-rose-500/70" />
            </div>

            <div className="p-2.5 rounded-xl bg-background border border-border/80 flex items-center justify-between col-span-2 sm:col-span-1">
              <div>
                <span className="text-[10px] font-semibold text-primary block">Staff Working</span>
                <span className="text-base font-bold font-mono text-foreground">{project.employeesData.length}</span>
              </div>
              <Users className="w-4 h-4 text-primary/70" />
            </div>
          </div>

          {/* Overall Progress Bar */}
          <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-semibold text-muted-foreground">Deliverables Completion Rate</span>
              <span className="font-mono font-bold text-foreground">{project.progressPercent}%</span>
            </div>
            <Progress value={project.progressPercent} className="h-1.5 rounded-full bg-muted" />
          </div>
        </DialogHeader>

        {/* Filter Bar (Search + Employee Picker + Status Filters) */}
        <div className="p-3 border-b border-border bg-card/60 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shrink-0">
          {/* Search Input */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search deliverables, employee, or instructions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-8 text-xs bg-muted/40 border-border/80 rounded-xl"
            />
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 custom-scrollbar">
            {['ALL', 'In Progress', 'To Do', 'Completed'].map((st) => (
              <Button
                key={st}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedStatusFilter(st)}
                className={cn(
                  'h-7 px-2.5 text-xs font-semibold rounded-lg cursor-pointer transition-all',
                  selectedStatusFilter === st
                    ? 'bg-foreground text-background shadow-xs hover:bg-foreground/90 hover:text-background'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                )}
              >
                {st === 'ALL' ? 'All Deliverables' : st}
              </Button>
            ))}
          </div>
        </div>

        {/* Employee Filter Pills (Quick switcher across employees) */}
        {allAssignedEmployees.length > 0 && (
          <div className="px-4 py-2 border-b border-border/50 bg-muted/20 flex items-center gap-2 overflow-x-auto shrink-0 custom-scrollbar">
            <span className="text-[11px] font-semibold text-muted-foreground shrink-0 flex items-center gap-1">
              <Users className="w-3 h-3" />
              <span>Filter Staff:</span>
            </span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setSelectedEmployeeFilter('ALL')}
              className={cn(
                'h-6 px-2 text-[11px] font-semibold rounded-md cursor-pointer',
                selectedEmployeeFilter === 'ALL'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              All Employees ({allAssignedEmployees.length})
            </Button>

            {allAssignedEmployees.map((emp) => (
              <Button
                key={emp.id}
                variant="outline"
                size="xs"
                onClick={() => setSelectedEmployeeFilter(emp.id)}
                className={cn(
                  'h-6 px-2 text-[11px] font-semibold rounded-md gap-1.5 cursor-pointer',
                  selectedEmployeeFilter === emp.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-muted-foreground hover:text-foreground'
                )}
              >
                <Avatar className="h-3.5 w-3.5">
                  {emp.profile_photo && <AvatarImage src={getProfilePhotoUrl(emp.profile_photo) || undefined} />}
                  <AvatarFallback className="text-[7px] font-bold">
                    {emp.name.slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span>{emp.name}</span>
                <span className="font-mono text-[10px] opacity-80">({emp.tasks.length})</span>
              </Button>
            ))}
          </div>
        )}

        {/* Main Body: Grouped Employee Work ("detail about the employee what they are do") */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 custom-scrollbar">
          {/* Empty State */}
          {project.totalTasks === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-border/80 bg-muted/10 space-y-3">
              <Briefcase className="w-10 h-10 text-muted-foreground mx-auto stroke-1" />
              <h3 className="text-sm font-semibold text-foreground">No deliverables assigned yet</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                This project currently has no content deliverables or tasks. Assign employees to start tracking video,
                copywriting, and documentation deliverables.
              </p>
              {isAuthorizedManager && (
                <Button
                  size="sm"
                  onClick={() => {
                    onClose()
                    onAddTask(project.name)
                  }}
                  className="mt-2 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Assign First Deliverable
                </Button>
              )}
            </div>
          ) : totalVisibleTasks === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-border bg-muted/10 space-y-2">
              <Search className="w-8 h-8 text-muted-foreground mx-auto" />
              <p className="text-xs font-semibold text-foreground">No deliverables match your search / filter</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('')
                  setSelectedStatusFilter('ALL')
                  setSelectedEmployeeFilter('ALL')
                }}
                className="text-xs h-7 rounded-lg"
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Group by Employee */}
              {filteredEmployeesData.map((emp) => {
                const initials = emp.name
                  .split(' ')
                  .filter(Boolean)
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()

                return (
                  <div
                    key={emp.id}
                    className="rounded-2xl border border-border/90 bg-card overflow-hidden shadow-xs space-y-3"
                  >
                    {/* Employee Profile Header Bar */}
                    <div className="p-4 bg-muted/30 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 border border-border/80 shadow-xs">
                          {emp.profile_photo && (
                            <AvatarImage src={getProfilePhotoUrl(emp.profile_photo) || undefined} alt={emp.name} />
                          )}
                          <AvatarFallback className="font-bold text-xs bg-primary/10 text-primary">
                            {initials}
                          </AvatarFallback>
                        </Avatar>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-sm text-foreground tracking-tight">{emp.name}</h4>
                            <Badge
                              variant="outline"
                              className="text-[10px] font-semibold px-2 py-0.5 border-border bg-background"
                            >
                              {emp.designation || 'Content Specialist'}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                            <span>{emp.department || 'Content Management'}</span>
                            <span>•</span>
                            <span className="font-medium text-foreground">
                              {emp.tasks.length} Deliverable{emp.tasks.length !== 1 ? 's' : ''} on this Project
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Employee Mini Stats & Quick Assign */}
                      <div className="flex items-center gap-3 self-end sm:self-center">
                        <div className="flex items-center gap-1.5 text-xs font-mono">
                          <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-500 font-semibold">
                            {emp.inProgressTasks} Active
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 font-semibold">
                            {emp.completedTasks} Done
                          </span>
                          {emp.overdueTasks > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-500 font-semibold">
                              {emp.overdueTasks} Overdue
                            </span>
                          )}
                        </div>

                        {isAuthorizedManager && (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              onClose()
                              onAddTask(project.name, emp.id)
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold gap-1 rounded-lg cursor-pointer hover:bg-secondary"
                            title={`Assign a new deliverable to ${emp.name}`}
                          >
                            <Plus className="w-3 h-3 text-primary" />
                            <span>Assign Task</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* What this employee is doing: Detailed Deliverables Cards */}
                    <div className="p-4 pt-1 space-y-3">
                      {emp.filteredTasks.length === 0 ? (
                        <div className="py-6 text-center text-xs text-muted-foreground italic border border-dashed border-border/60 rounded-xl">
                          No matching deliverables for this employee under current filters
                        </div>
                      ) : (
                        emp.filteredTasks.map((task) => {
                          const isOverdue =
                            task.due_date &&
                            dayjs(task.due_date).isBefore(dayjs(), 'day') &&
                            task.status !== 'Completed'

                          return (
                            <div
                              key={task.id}
                              className={cn(
                                'rounded-xl border border-border/80 bg-background/70 hover:bg-background hover:border-border transition-all p-3.5 space-y-3 shadow-2xs group',
                                isOverdue && 'border-rose-500/30 bg-rose-500/[0.02]'
                              )}
                            >
                              {/* Top Bar: Title, Content Type, Status & Priority */}
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={cn(
                                        'text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1',
                                        getContentTypeStyle(task.content_type)
                                      )}
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span>{task.content_type || 'Deliverable'}</span>
                                    </span>

                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px] font-bold uppercase tracking-wider',
                                        getStatusBadgeClass(task.status)
                                      )}
                                    >
                                      {task.status}
                                    </Badge>

                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px] font-bold uppercase tracking-wider',
                                        getPriorityBadgeClass(task.priority)
                                      )}
                                    >
                                      {task.priority}
                                    </Badge>

                                    {task.assigned_role && (
                                      <span className="text-[10px] text-muted-foreground font-mono bg-muted px-2 py-0.5 rounded border border-border/60">
                                        Role: {task.assigned_role}
                                      </span>
                                    )}
                                  </div>

                                  <h5 className="font-semibold text-sm text-foreground leading-snug pt-0.5">
                                    {task.title}
                                  </h5>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 self-start">
                                  <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={() => onViewTask(task)}
                                    className="h-7 px-2.5 text-xs font-semibold gap-1 rounded-lg cursor-pointer hover:bg-secondary"
                                  >
                                    <Eye className="w-3 h-3 text-muted-foreground" />
                                    <span>View Details</span>
                                  </Button>
                                </div>
                              </div>

                              {/* DETAIL: What The Employee Is Doing (Instructions / Deliverable Work Details) */}
                              <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-foreground/80 uppercase tracking-wider">
                                    <Sparkles className="w-3 h-3 text-primary" />
                                    <span>What Employee is Doing:</span>
                                  </div>

                                  {task.progress !== undefined && task.progress !== null && (
                                    <span className="text-[10px] font-mono font-bold text-foreground">
                                      {task.progress}% Progress
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-foreground/90 leading-relaxed font-normal">
                                  {task.instructions ||
                                    task.summary ||
                                    'Executing content production, editing, and quality milestones for this project.'}
                                </p>
                              </div>

                              {/* Progress bar */}
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-muted-foreground font-medium">Deliverable Completion</span>
                                  <span className="font-mono font-bold text-foreground">
                                    {task.status === 'Completed' ? 100 : task.progress || 0}%
                                  </span>
                                </div>
                                <Progress
                                  value={task.status === 'Completed' ? 100 : task.progress || 0}
                                  className="h-1.5 rounded-full bg-muted"
                                />
                              </div>

                              {/* Footer Metadata: Timeline, Due Date, Subtasks */}
                              <div className="flex items-center justify-between pt-1 border-t border-border/40 text-xs text-muted-foreground flex-wrap gap-2">
                                <div className="flex items-center gap-3">
                                  {task.due_date && (
                                    <span
                                      className={cn(
                                        'flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border',
                                        isOverdue
                                          ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                                          : 'bg-muted/70 text-muted-foreground border-border/70'
                                      )}
                                    >
                                      <Clock className="w-3 h-3" />
                                      <span>
                                        {isOverdue ? 'Overdue: ' : 'Due: '}
                                        {dayjs(task.due_date).format('MMM D, YYYY')}
                                      </span>
                                    </span>
                                  )}

                                  {task.start_date && (
                                    <span className="text-[11px] text-muted-foreground">
                                      Started: {dayjs(task.start_date).format('MMM D')}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                  {task.updated_at && (
                                    <span>Updated {dayjs(task.updated_at).format('MMM D, h:mm A')}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                )
              })}

              {/* Unassigned Deliverables Section (if any in this project) */}
              {filteredUnassignedTasks.length > 0 && (
                <div className="rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      <h4 className="font-bold text-sm text-foreground">
                        Unassigned Deliverables ({filteredUnassignedTasks.length})
                      </h4>
                    </div>
                    <span className="text-xs text-muted-foreground">Needs employee assignment</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredUnassignedTasks.map((task) => (
                      <div
                        key={task.id}
                        className="p-3 rounded-xl bg-background border border-border/80 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h5 className="font-semibold text-xs text-foreground line-clamp-1">{task.title}</h5>
                          <Badge
                            variant="outline"
                            className={cn('text-[10px] font-bold', getPriorityBadgeClass(task.priority))}
                          >
                            {task.priority}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {task.instructions || task.summary || 'No instructions provided.'}
                        </p>
                        <div className="flex items-center justify-between pt-1 text-xs">
                          <span className="text-[11px] text-muted-foreground">
                            {task.due_date ? `Due: ${dayjs(task.due_date).format('MMM D')}` : 'No due date'}
                          </span>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => onViewTask(task)}
                            className="h-6 px-2 text-[11px] font-semibold gap-1 rounded cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View / Assign</span>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-muted/40 border-t border-border flex items-center justify-between text-xs text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-foreground">{project.name}</span>
            <span>•</span>
            <span>
              {project.totalTasks} total deliverable{project.totalTasks !== 1 ? 's' : ''} across{' '}
              {project.employeesData.length} staff member{project.employeesData.length !== 1 ? 's' : ''}
            </span>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-8 px-4 text-xs font-semibold rounded-xl cursor-pointer hover:bg-card hover:text-foreground"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
