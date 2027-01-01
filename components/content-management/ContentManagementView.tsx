'use client'

import React, { useState, useMemo, useEffect } from 'react'
import { getTodayIST } from '@/lib/utils/date'
import { validateClientFile, UPLOAD_PROFILES } from '@/lib/security/file-upload-constants'
import {
  KanbanSquare,
  PlusCircle,
  Clock,
  CheckCircle2,
  AlertTriangle,
  User,
  Calendar,
  Paperclip,
  Search,
  Trash2,
  Edit,
  Check,
  RefreshCw,
  X,
  FileText,
  UploadCloud,
  CalendarDays,
  Calendar as CalendarIcon,
  Plus,
  MinusCircle,
  UserCheck,
  Users,
  Columns3,
  Workflow,
  ExternalLink,
  Filter,
  Timer,
  Circle,
  Bell,
  CheckSquare,
  Eye,
  ChevronDown,
  MoreHorizontal,
  FolderKanban,
  Sparkles,
  Briefcase,
  Building2,
  Layers,
  ArrowRight,
  Target,
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { DatePicker } from '@/components/ui/date-picker'
import { Pagination } from '@/components/ui/pagination'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ContentEmployeeSelect } from '@/components/content-management/ContentEmployeeSelect'
import { Dropdown } from '@/components/ui/Dropdown'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import {
  ContentItem,
  ContentType,
  ContentStatus,
  ContentPriority,
  CreateContentInput,
  computeDeadlineState,
  computeDeadlineCategory,
  DeadlineCategory,
} from '@/types/content-management'
import { Project, ProjectPriority, ProjectStatus } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { AuthUser } from '@/lib/auth'
import {
  createContentItem,
  updateContentItem,
  updateContentStatus,
  deleteContentItem,
  uploadContentAttachment,
} from '@/lib/actions/content-management'
import { createProjectAction } from '@/lib/actions/projects'
import { ViewContentModal } from './ViewContentModal'
import { ContentCalendarView } from './ContentCalendarView'
import { ContentGanttChart } from './ContentGanttChart'
import {
  ProjectEmployeeDetailModal,
  ProjectDetailData,
  ProjectEmployeeData,
} from './ProjectEmployeeDetailModal'
import { useToast } from '@/hooks/use-toast'
import dayjs from 'dayjs'
import isBetween from 'dayjs/plugin/isBetween'
import { cn } from '@/lib/utils'

dayjs.extend(isBetween)

interface ContentManagementViewProps {
  initialItems: ContentItem[]
  initialTypes?: ContentType[]
  initialCategories?: any[]
  initialTags?: any[]
  initialActivities?: any[]
  initialNotifications?: any[]
  initialAttachments?: any[]
  projects?: Project[]
  employees?: AssignableEmployee[]
  clients?: { id: string; name: string }[]
  user: AuthUser
  hideHeader?: boolean
}

// Main Navigation Tabs: Task Board, Ongoing Projects, Assignments, Deadlines
type MainTab = 'board' | 'ongoing_projects' | 'assignments' | 'deadlines'
type BoardColumnKey = 'To Do' | 'In Progress' | 'In Review' | 'Completed'
type SecondaryBoardView = 'employees' | 'projects' | 'kanban' | 'gantt' | 'calendar'

// Standard Project Columns for Projects Board View (Matching existing projects)
const DEFAULT_PROJECT_COLUMNS = [
  'Agency ERP',
  'Constrotrait',
  'Construction ERP',
  'Maleehouse',
  'GIS',
]

// 4 Kanban Columns matching Project Management Board Layout
const COLUMNS: { key: BoardColumnKey; title: string; dotClass: string }[] = [
  { key: 'To Do', title: 'To Do', dotClass: 'bg-muted-foreground/60' },
  { key: 'In Progress', title: 'In Progress', dotClass: 'bg-blue-500' },
  { key: 'In Review', title: 'In Review', dotClass: 'bg-orange-500' },
  { key: 'Completed', title: 'Completed', dotClass: 'bg-green-500' },
]

const STANDARD_CONTENT_TYPES = [
  'Blog',
  'Article',
  'Social Media Post',
  'Website Content',
  'Advertisement',
  'Email Content',
  'Other',
]

export function ContentManagementView({
  initialItems,
  initialTypes = [],
  projects = [],
  employees = [],
  clients = [],
  user,
  hideHeader = false,
}: ContentManagementViewProps) {
  const [items, setItems] = useState<ContentItem[]>(initialItems || [])
  const [projectsList, setProjectsList] = useState<Project[]>(projects || [])

  useEffect(() => {
    if (projects && projects.length > 0) {
      setProjectsList((prev) => {
        const existingIds = new Set(projects.map((p) => p.id))
        const localCreated = prev.filter((p) => !existingIds.has(p.id))
        return [...projects, ...localCreated]
      })
    }
  }, [projects])

  // Main Tab: Task Board | Ongoing Projects | Assignments | Deadlines
  const [activeTab, setActiveTab] = useState<MainTab>('board')

  // Secondary View Switcher inside Task Board: Content Staff Board | Projects Board | Kanban | Gantt | Calendar
  const [boardView, setBoardView] = useState<SecondaryBoardView>('employees')
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string | null>(null)
  const [dragOverEmployee, setDragOverEmployee] = useState<string | null>(null)

  // Task Board Search Filter
  const [searchQuery, setSearchQuery] = useState('')

  // Create Project Modal State
  const [isCreateProjectModalOpen, setIsCreateProjectModalOpen] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectClientId, setNewProjectClientId] = useState('')
  const [newProjectPriority, setNewProjectPriority] = useState<ProjectPriority>('MEDIUM')
  const defaultProjectDueStr = useMemo(() => dayjs().add(14, 'day').format('YYYY-MM-DD'), [])
  const [newProjectDeadline, setNewProjectDeadline] = useState(defaultProjectDueStr)
  const [newProjectDescription, setNewProjectDescription] = useState('')
  const [isCreatingProject, setIsCreatingProject] = useState(false)

  // Project Employee Work Detail Modal State & All Projects Tab Filters
  const [selectedProjectForDetails, setSelectedProjectForDetails] = useState<ProjectDetailData | null>(null)
  const [isProjectDetailModalOpen, setIsProjectDetailModalOpen] = useState(false)
  const [allProjectsSearchQuery, setAllProjectsSearchQuery] = useState('')
  const [allProjectsStatusFilter, setAllProjectsStatusFilter] = useState<string>('ALL')

  // Assignments & Deadlines Section Filters & View Modes
  const [adSearchQuery, setAdSearchQuery] = useState('')
  const [adSelectedEmployee, setAdSelectedEmployee] = useState<string>('ALL')
  const [adSelectedPriority, setAdSelectedPriority] = useState<string>('ALL')
  const [adSelectedStatus, setAdSelectedStatus] = useState<string>('ALL')
  const [adSelectedDeadlineType, setAdSelectedDeadlineType] = useState<string>('ALL')
  const [adViewMode, setAdViewMode] = useState<'table' | 'workload'>('table')
  const [adTablePage, setAdTablePage] = useState(1)
  const [deadlinesTablePage, setDeadlinesTablePage] = useState(1)
  const pageSize = 10

  // HTML5 Drag and Drop state
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<BoardColumnKey | null>(null)
  const [dragOverProject, setDragOverProject] = useState<string | null>(null)

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [viewItem, setViewItem] = useState<ContentItem | null>(null)
  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null)
  const [itemToDelete, setItemToDelete] = useState<ContentItem | null>(null)
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null)

  // Task Creation Form State
  const todayStr = useMemo(() => getTodayIST(), [])
  const defaultDueStr = useMemo(() => dayjs().add(7, 'day').format('YYYY-MM-DD'), [])

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    assigned_to_id: '',
    content_type: 'Blog',
    priority: 'Medium' as ContentPriority,
    status: 'To Do' as ContentStatus,
    start_date: todayStr,
    due_date: defaultDueStr,
    instructions: '',
    reference_attachment: '',
    project_name: '',
    project_id: '',
  })

  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { toast } = useToast()

  const isHod = Boolean(user.is_hod || /\b(hod|head of department|head of content)\b/i.test(user.designation || ''))
  const isAdmin = user.role === 'Admin' || (user.role as string)?.toLowerCase() === 'admin'
  const isManager = user.role === 'Manager' || (user.role as string)?.toLowerCase() === 'manager'
  const isAuthorizedManager = isAdmin || isHod || isManager

  // Create New Content Project Handler
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newProjectName.trim()) {
      toast({
        title: 'Project Name Required',
        description: 'Please enter a name for the content project.',
        variant: 'destructive',
      })
      return
    }

    let selectedClientId = newProjectClientId
    if (!selectedClientId && clients.length > 0) {
      selectedClientId = clients[0].id
    }

    if (!selectedClientId) {
      toast({
        title: 'Client Required',
        description: 'Please select a client for this project.',
        variant: 'destructive',
      })
      return
    }

    setIsCreatingProject(true)
    try {
      const res = await createProjectAction({
        name: newProjectName.trim(),
        client_id: selectedClientId,
        priority: newProjectPriority,
        deadline: newProjectDeadline || null,
        description: newProjectDescription.trim() || null,
        department: 'Content',
        status: 'IN_PROGRESS',
      })

      if (res.success && res.data) {
        const createdProj = res.data
        setProjectsList((prev) => [createdProj, ...prev])
        toast({
          title: 'Project Created',
          description: `Project "${createdProj.name}" has been created and is now active in Ongoing Projects and Task Board.`,
        })
        setNewProjectName('')
        setNewProjectDescription('')
        setNewProjectPriority('MEDIUM')
        setIsCreateProjectModalOpen(false)
      } else {
        toast({
          title: 'Creation Failed',
          description: res.error || 'Failed to create project.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'An unexpected error occurred while creating project.',
        variant: 'destructive',
      })
    } finally {
      setIsCreatingProject(false)
    }
  }

  // Map any ContentStatus into one of the 4 Kanban columns
  const getTaskColumn = (status: ContentStatus): BoardColumnKey => {
    switch (status) {
      case 'In Progress':
      case 'Changes Requested':
        return 'In Progress'
      case 'In Review':
        return 'In Review'
      case 'Completed':
      case 'Approved':
      case 'Published':
        return 'Completed'
      case 'To Do':
      case 'Draft':
      case 'Rejected':
      case 'Archived':
      default:
        return 'To Do'
    }
  }

  // Priority Badge style matching Project Management TaskCard
  const getPriorityVariant = (priority?: string) => {
    const p = (priority || '').toUpperCase()
    switch (p) {
      case 'URGENT':
        return 'border-red-500/60 bg-red-500/10 text-red-500 font-bold'
      case 'HIGH':
        return 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-400 font-bold'
      case 'MEDIUM':
        return 'border-amber-500/60 bg-amber-500/10 text-amber-500 font-bold'
      case 'LOW':
        return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold'
      default:
        return 'border-border/60 bg-secondary/30 text-muted-foreground font-semibold'
    }
  }

  // Department & Employee Restrictions: Strictly Content Management department
  const contentEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const dept = (emp.department || '').toLowerCase().trim()
      const status = (emp.employment_status || 'active').toLowerCase().trim()
      const name = (emp.name || (emp as any).employee_name || '').toLowerCase()
      if (status !== 'active') return false

      // Strictly exclude non-content staff like Prachi Thorat
      if (
        name.includes('prachi') ||
        name.includes('thorat') ||
        emp.employee_id === 'EMP-007' ||
        emp.id === 'fc0681ea-c242-4e11-a797-6408af99f4e8'
      ) {
        return false
      }

      return (
        dept === 'content' ||
        dept.includes('content') ||
        (emp.designation && (
          emp.designation.toLowerCase().includes('content') ||
          emp.designation.toLowerCase().includes('video') ||
          emp.designation.toLowerCase().includes('editor') ||
          emp.designation.toLowerCase().includes('seo') ||
          emp.designation.toLowerCase().includes('copywriter')
        ))
      )
    })
  }, [employees])

  // All Content items - sanitize to ensure Prachi Thorat is not assigned
  const contentTasks = useMemo(() => {
    return items.map((item) => {
      const name = (item.assigned_to_name || '').toLowerCase()
      if (
        name.includes('prachi') ||
        name.includes('thorat') ||
        item.assigned_to_id === 'fc0681ea-c242-4e11-a797-6408af99f4e8' ||
        (item as any).assigned_to_employee_id === 'EMP-007'
      ) {
        return {
          ...item,
          assigned_to_id: null,
          assigned_to_name: null,
          assigned_role: undefined,
        }
      }
      return item
    })
  }, [items])

  // Employee Task Visibility: Managers/HOD/Admin view all tasks; regular employees strictly access only their own assigned tasks
  const userVisibleTasks = useMemo(() => {
    if (isAuthorizedManager) return contentTasks

    const userEmpId = user.employee_id?.toLowerCase()
    const userId = user.id.toLowerCase()
    const userName = (user.employee_name || '').toLowerCase()

    return contentTasks.filter((task) => {
      const taskAssigneeId = (task.assigned_to_id || '').toLowerCase()
      const taskAssigneeEmpId = ((task as any).assigned_to_employee_id || '').toLowerCase()
      const taskAssigneeName = (task.assigned_to_name || '').toLowerCase()
      const taskOwnerId = (task.owner_id || '').toLowerCase()

      return (
        taskAssigneeId === userId ||
        (userEmpId && (taskAssigneeId === userEmpId || taskAssigneeEmpId === userEmpId)) ||
        (userName && taskAssigneeName === userName) ||
        taskOwnerId === userId
      )
    })
  }, [contentTasks, isAuthorizedManager, user])

  // Filtered items for Task Board (Only search filter preserved; unwanted filters removed)
  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return userVisibleTasks

    const q = searchQuery.toLowerCase()
    return userVisibleTasks.filter((item) => {
      const matchesTitle = item.title.toLowerCase().includes(q)
      const matchesSummary = (item.summary || '').toLowerCase().includes(q)
      const matchesBody = (item.body || '').toLowerCase().includes(q)
      const matchesAssignee = (item.assigned_to_name || '').toLowerCase().includes(q)
      const matchesType = (item.content_type || '').toLowerCase().includes(q)
      const matchesProject = (item.project_name || '').toLowerCase().includes(q)
      return matchesTitle || matchesSummary || matchesBody || matchesAssignee || matchesType || matchesProject
    })
  }, [userVisibleTasks, searchQuery])

  // Scoped tasks for Task Board (accounts for project filter if clicking "View on Board" from an Ongoing Project)
  const tasksToDisplay = useMemo(() => {
    let list = filteredTasks
    if (selectedProjectFilter) {
      list = list.filter((t) => (t.project_name || '').trim().toLowerCase() === selectedProjectFilter.trim().toLowerCase())
    }
    return list
  }, [filteredTasks, selectedProjectFilter])

  // Content type styling helper for visually highlighting what type of task employees do
  const getContentTypeStyle = (type?: string | null) => {
    const t = (type || '').toLowerCase()
    if (t.includes('video') || t.includes('script') || t.includes('reel') || t.includes('tiktok') || t.includes('youtube')) {
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30'
    }
    if (t.includes('blog') || t.includes('post') || t.includes('article') || t.includes('guide')) {
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30'
    }
    if (t.includes('social') || t.includes('instagram') || t.includes('linkedin') || t.includes('twitter')) {
      return 'bg-pink-500/15 text-pink-700 dark:text-pink-400 border-pink-500/30'
    }
    if (t.includes('newsletter') || t.includes('email')) {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
    }
    if (t.includes('copy') || t.includes('ad') || t.includes('banner') || t.includes('campaign')) {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
    }
    if (t.includes('graphic') || t.includes('infographic') || t.includes('design') || t.includes('image')) {
      return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30'
    }
    return 'bg-secondary/70 text-foreground border-border/80'
  }

  // All department employees (strictly content, excluding Development staff)
  const allDepartmentEmployees = useMemo(() => {
    const list = [...contentEmployees]
    contentTasks.forEach((t) => {
      const tName = (t.assigned_to_name || '').toLowerCase()
      if (
        t.assigned_to_name &&
        !tName.includes('prachi') &&
        !tName.includes('thorat') &&
        !list.some((e) => e.name?.toLowerCase() === t.assigned_to_name?.toLowerCase())
      ) {
        list.push({
          id: t.assigned_to_id || `emp-${t.assigned_to_name}`,
          name: t.assigned_to_name,
          department: 'Content Management',
          designation: 'Content Specialist',
          employment_status: 'active',
        } as AssignableEmployee)
      }
    })
    return list.filter(
      (e) =>
        !e.name?.toLowerCase().includes('prachi') &&
        !e.name?.toLowerCase().includes('thorat') &&
        e.employee_id !== 'EMP-007' &&
        e.id !== 'fc0681ea-c242-4e11-a797-6408af99f4e8'
    )
  }, [contentEmployees, contentTasks])

  // Filtered tasks specifically for Assignments & Deadlines sections
  const filteredAssignmentsDeadlines = useMemo(() => {
    return contentTasks.filter((item) => {
      // Employee filter (matches by assigned ID or Content Employee Name)
      if (adSelectedEmployee !== 'ALL') {
        if (adSelectedEmployee === 'UNASSIGNED') {
          if (item.assigned_to_id || item.assigned_to_name) return false
        } else {
          const matchesId = item.assigned_to_id === adSelectedEmployee
          const emp = contentEmployees.find((e) => e.id === adSelectedEmployee)
          const matchesName =
            emp &&
            item.assigned_to_name &&
            emp.name.toLowerCase() === item.assigned_to_name.toLowerCase()
          if (!matchesId && !matchesName) return false
        }
      }

      // Priority filter
      if (adSelectedPriority !== 'ALL') {
        const itemP = (item.priority || 'MEDIUM').toUpperCase()
        if (itemP !== adSelectedPriority) return false
      }

      // Status filter
      if (adSelectedStatus !== 'ALL') {
        if (getTaskColumn(item.status) !== adSelectedStatus) return false
      }

      // Deadline category filter (accurate, timezone-safe calculation)
      if (adSelectedDeadlineType !== 'ALL') {
        const cat = computeDeadlineCategory(item.due_date, item.status)
        if (adSelectedDeadlineType === 'OVERDUE' && cat !== 'Overdue') return false
        if (adSelectedDeadlineType === 'TODAY' && cat !== 'Due Today') return false
        if (adSelectedDeadlineType === 'THIS_WEEK' && cat !== 'Due This Week') return false
        if (adSelectedDeadlineType === 'UPCOMING' && cat !== 'Upcoming') return false
        if (adSelectedDeadlineType === 'COMPLETED' && cat !== 'Completed') return false
        if (adSelectedDeadlineType === 'NO_DEADLINE' && cat !== 'No Deadline') return false
      }

      // Search Query
      if (adSearchQuery.trim()) {
        const q = adSearchQuery.toLowerCase()
        const matchesTitle = item.title.toLowerCase().includes(q)
        const matchesSummary = (item.summary || '').toLowerCase().includes(q)
        const matchesBody = (item.body || '').toLowerCase().includes(q)
        const matchesAssignee = (item.assigned_to_name || '').toLowerCase().includes(q)
        if (!matchesTitle && !matchesSummary && !matchesBody && !matchesAssignee) return false
      }

      return true
    })
  }, [
    contentTasks,
    contentEmployees,
    adSelectedEmployee,
    adSelectedPriority,
    adSelectedStatus,
    adSelectedDeadlineType,
    adSearchQuery,
  ])

  // Paginated slices for Assignments and Deadlines tables
  const paginatedAssignments = useMemo(() => {
    const start = (adTablePage - 1) * pageSize
    return filteredAssignmentsDeadlines.slice(start, start + pageSize)
  }, [filteredAssignmentsDeadlines, adTablePage, pageSize])

  const totalAdPages = Math.ceil(filteredAssignmentsDeadlines.length / pageSize) || 1

  const paginatedDeadlines = useMemo(() => {
    const start = (deadlinesTablePage - 1) * pageSize
    return filteredAssignmentsDeadlines.slice(start, start + pageSize)
  }, [filteredAssignmentsDeadlines, deadlinesTablePage, pageSize])

  const totalDeadlinesPages = Math.ceil(filteredAssignmentsDeadlines.length / pageSize) || 1

  // Tasks grouped by column for Kanban
  const columnTasks = useMemo(() => {
    const map: Record<BoardColumnKey, ContentItem[]> = {
      'To Do': [],
      'In Progress': [],
      'In Review': [],
      'Completed': [],
    }
    tasksToDisplay.forEach((item) => {
      const col = getTaskColumn(item.status)
      map[col].push(item)
    })
    return map
  }, [tasksToDisplay])

  // All projects across ERP & Content Management
  const projectColumns = useMemo(() => {
    const list: string[] = []
    // 1. Add all projects from projectsList (database/ERP projects)
    projectsList.forEach((p) => {
      const pName = p.name?.trim()
      if (pName && !list.includes(pName)) {
        list.push(pName)
      }
    })
    // 2. Add projects referenced in content items
    items.forEach((item) => {
      const pName = item.project_name?.trim()
      if (pName && !list.includes(pName)) {
        list.push(pName)
      }
    })
    // 3. Add default project columns if not yet present
    DEFAULT_PROJECT_COLUMNS.forEach((pName) => {
      if (!list.includes(pName)) {
        list.push(pName)
      }
    })
    return list
  }, [projectsList, items])

  // Structured content projects with complete deliverables detail & employee breakdown
  const ongoingProjectsData: ProjectDetailData[] = useMemo(() => {
    return projectColumns.map((projName) => {
      const matched = projectsList.find((p) => p.name?.toLowerCase() === projName.toLowerCase())
      const tasks = contentTasks.filter(
        (t) => (t.project_name || '').toLowerCase() === projName.toLowerCase()
      )
      const total = tasks.length
      const completed = tasks.filter((t) => getTaskColumn(t.status) === 'Completed').length
      const inProgress = tasks.filter(
        (t) => getTaskColumn(t.status) === 'In Progress' || getTaskColumn(t.status) === 'In Review'
      ).length
      const todo = tasks.filter((t) => getTaskColumn(t.status) === 'To Do').length
      const overdue = tasks.filter(
        (t) => computeDeadlineCategory(t.due_date, t.status) === 'Overdue'
      ).length

      const percent = total > 0 ? Math.round((completed / total) * 100) : (matched?.progress || 0)

      // Group tasks by employee for this project
      const employeeMap = new Map<string, ProjectEmployeeData>()

      // 1. Employees assigned to tasks in this project
      tasks.forEach((t) => {
        const empId = t.assigned_to_id || t.assigned_to_name
        if (!empId) return

        // Skip excluded non-content staff
        const tName = (t.assigned_to_name || '').toLowerCase()
        if (
          tName.includes('prachi') ||
          tName.includes('thorat') ||
          t.assigned_to_id === 'fc0681ea-c242-4e11-a797-6408af99f4e8'
        ) {
          return
        }

        if (!employeeMap.has(empId)) {
          const emp =
            contentEmployees.find((e) => e.id === t.assigned_to_id || e.employee_id === t.assigned_to_id) ||
            employees.find((e) => e.id === t.assigned_to_id || e.name?.toLowerCase() === t.assigned_to_name?.toLowerCase())

          employeeMap.set(empId, {
            id: emp?.id || t.assigned_to_id || empId,
            name: emp?.name || t.assigned_to_name || 'Staff Member',
            profile_photo: (emp as any)?.profile_photo,
            department: emp?.department || 'Content',
            designation: emp?.designation || t.assigned_role || 'Content Specialist',
            email: (emp as any)?.email,
            tasks: [],
            totalTasks: 0,
            completedTasks: 0,
            inProgressTasks: 0,
            todoTasks: 0,
            overdueTasks: 0,
            progressPercent: 0,
          })
        }

        employeeMap.get(empId)!.tasks.push(t)
      })

      // 2. Also include members from matchedProject.members if any
      if (matched?.members && matched.members.length > 0) {
        matched.members.forEach((m) => {
          const mProfile = m.profile
          const mId = m.user_id || m.id
          const mName = mProfile ? `${mProfile.first_name} ${mProfile.last_name || ''}`.trim() : 'Project Member'
          if (mName.toLowerCase().includes('prachi') || mId === 'fc0681ea-c242-4e11-a797-6408af99f4e8') return

          if (!employeeMap.has(mId)) {
            employeeMap.set(mId, {
              id: mId,
              name: mName,
              profile_photo: (mProfile as any)?.profile_photo,
              department: mProfile?.department || 'Content',
              designation: mProfile?.designation || m.role || 'Team Member',
              email: undefined,
              tasks: [],
              totalTasks: 0,
              completedTasks: 0,
              inProgressTasks: 0,
              todoTasks: 0,
              overdueTasks: 0,
              progressPercent: 0,
            })
          }
        })
      }

      // Calculate stats for each employee
      const employeesData: ProjectEmployeeData[] = Array.from(employeeMap.values()).map((emp) => {
        const empTotal = emp.tasks.length
        const empCompleted = emp.tasks.filter((t) => getTaskColumn(t.status) === 'Completed').length
        const empInProgress = emp.tasks.filter(
          (t) => getTaskColumn(t.status) === 'In Progress' || getTaskColumn(t.status) === 'In Review'
        ).length
        const empTodo = emp.tasks.filter((t) => getTaskColumn(t.status) === 'To Do').length
        const empOverdue = emp.tasks.filter(
          (t) => computeDeadlineCategory(t.due_date, t.status) === 'Overdue'
        ).length
        const empPercent = empTotal > 0 ? Math.round((empCompleted / empTotal) * 100) : 0

        return {
          ...emp,
          totalTasks: empTotal,
          completedTasks: empCompleted,
          inProgressTasks: empInProgress,
          todoTasks: empTodo,
          overdueTasks: empOverdue,
          progressPercent: empPercent,
        }
      })

      const unassignedTasks = tasks.filter((t) => !t.assigned_to_id && !t.assigned_to_name)

      // Assigned employees list for avatars
      const assigneeList: { id: string; name: string; profile_photo?: string }[] = employeesData.map((e) => ({
        id: e.id,
        name: e.name,
        profile_photo: e.profile_photo,
      }))

      // Client name
      let clientName = matched?.client_name
      if (!clientName && matched?.client_id) {
        const c = clients.find((client) => client.id === matched.client_id)
        if (c) clientName = c.name
      }
      if (!clientName) {
        clientName = 'Direct Client'
      }

      return {
        id: matched?.id || projName,
        name: projName,
        matchedProject: matched,
        clientName,
        priority: (matched?.priority || 'MEDIUM') as ProjectPriority,
        status: (matched?.status || 'IN_PROGRESS') as ProjectStatus,
        department: matched?.department || 'Content',
        deadline: matched?.deadline || null,
        description: matched?.description || `Content deliverables and production pipeline for ${projName}`,
        tasks,
        totalTasks: total,
        completedTasks: completed,
        inProgressTasks: inProgress,
        todoTasks: todo,
        overdueTasks: overdue,
        progressPercent: percent,
        assignees: assigneeList,
        employeesData,
        unassignedTasks,
      }
    })
  }, [projectColumns, projectsList, contentTasks, contentEmployees, employees, clients])

  // Filtered projects for the All Projects tab
  const filteredAllProjects = useMemo(() => {
    return ongoingProjectsData.filter((proj) => {
      // Status filter
      if (allProjectsStatusFilter !== 'ALL') {
        if (allProjectsStatusFilter === 'IN_PROGRESS') {
          if (proj.status !== 'IN_PROGRESS' && proj.status !== ('In Progress' as any)) return false
        } else if (allProjectsStatusFilter === 'PLANNED') {
          if (proj.status !== 'PLANNED' && proj.status !== ('To Do' as any)) return false
        } else if (allProjectsStatusFilter === 'COMPLETED') {
          if (proj.status !== 'COMPLETED' && proj.status !== ('Completed' as any)) return false
        } else if (proj.status !== allProjectsStatusFilter) {
          return false
        }
      }

      // Search query
      if (allProjectsSearchQuery.trim()) {
        const q = allProjectsSearchQuery.toLowerCase()
        const matchName = proj.name.toLowerCase().includes(q)
        const matchClient = proj.clientName.toLowerCase().includes(q)
        const matchDesc = (proj.description || '').toLowerCase().includes(q)
        const matchAssignee = proj.assignees.some((a) => a.name.toLowerCase().includes(q))
        return matchName || matchClient || matchDesc || matchAssignee
      }

      return true
    })
  }, [ongoingProjectsData, allProjectsStatusFilter, allProjectsSearchQuery])

  // Open Project Details Modal handlers
  const handleOpenProjectDetails = (proj: ProjectDetailData) => {
    setSelectedProjectForDetails(proj)
    setIsProjectDetailModalOpen(true)
  }

  const handleOpenProjectDetailsByName = (projectName: string) => {
    const found = ongoingProjectsData.find(
      (p) => p.name.toLowerCase() === projectName.toLowerCase()
    )
    if (found) {
      handleOpenProjectDetails(found)
    } else {
      const matched = projectsList.find(
        (p) => p.name?.toLowerCase() === projectName.toLowerCase()
      )
      const tasks = contentTasks.filter(
        (t) => (t.project_name || '').toLowerCase() === projectName.toLowerCase()
      )
      const total = tasks.length
      const completed = tasks.filter((t) => getTaskColumn(t.status) === 'Completed').length
      const inProgress = tasks.filter(
        (t) => getTaskColumn(t.status) === 'In Progress' || getTaskColumn(t.status) === 'In Review'
      ).length
      const todo = tasks.filter((t) => getTaskColumn(t.status) === 'To Do').length
      const overdue = tasks.filter(
        (t) => computeDeadlineCategory(t.due_date, t.status) === 'Overdue'
      ).length

      const employeeMap = new Map<string, ProjectEmployeeData>()
      tasks.forEach((t) => {
        const empId = t.assigned_to_id || t.assigned_to_name
        if (!empId) return
        if (!employeeMap.has(empId)) {
          const emp =
            contentEmployees.find((e) => e.id === t.assigned_to_id || e.employee_id === t.assigned_to_id) ||
            employees.find((e) => e.id === t.assigned_to_id || e.name?.toLowerCase() === t.assigned_to_name?.toLowerCase())
          employeeMap.set(empId, {
            id: emp?.id || t.assigned_to_id || empId,
            name: emp?.name || t.assigned_to_name || 'Staff Member',
            profile_photo: (emp as any)?.profile_photo,
            department: emp?.department || 'Content',
            designation: emp?.designation || t.assigned_role || 'Content Specialist',
            email: (emp as any)?.email,
            tasks: [],
            totalTasks: 0,
            completedTasks: 0,
            inProgressTasks: 0,
            todoTasks: 0,
            overdueTasks: 0,
            progressPercent: 0,
          })
        }
        employeeMap.get(empId)!.tasks.push(t)
      })

      const employeesData: ProjectEmployeeData[] = Array.from(employeeMap.values()).map((emp) => {
        const empTotal = emp.tasks.length
        const empCompleted = emp.tasks.filter((t) => getTaskColumn(t.status) === 'Completed').length
        const empInProgress = emp.tasks.filter(
          (t) => getTaskColumn(t.status) === 'In Progress' || getTaskColumn(t.status) === 'In Review'
        ).length
        const empTodo = emp.tasks.filter((t) => getTaskColumn(t.status) === 'To Do').length
        const empOverdue = emp.tasks.filter(
          (t) => computeDeadlineCategory(t.due_date, t.status) === 'Overdue'
        ).length
        return {
          ...emp,
          totalTasks: empTotal,
          completedTasks: empCompleted,
          inProgressTasks: empInProgress,
          todoTasks: empTodo,
          overdueTasks: empOverdue,
          progressPercent: empTotal > 0 ? Math.round((empCompleted / empTotal) * 100) : 0,
        }
      })

      const unassignedTasks = tasks.filter((t) => !t.assigned_to_id && !t.assigned_to_name)

      let clientName = matched?.client_name
      if (!clientName && matched?.client_id) {
        const c = clients.find((client) => client.id === matched.client_id)
        if (c) clientName = c.name
      }
      if (!clientName) clientName = 'Direct Client'

      handleOpenProjectDetails({
        id: matched?.id || projectName,
        name: projectName,
        matchedProject: matched,
        clientName,
        priority: (matched?.priority || 'MEDIUM') as ProjectPriority,
        status: (matched?.status || 'IN_PROGRESS') as ProjectStatus,
        department: matched?.department || 'Content',
        deadline: matched?.deadline || null,
        description: matched?.description || `Content deliverables and production pipeline for ${projectName}`,
        tasks,
        totalTasks: total,
        completedTasks: completed,
        inProgressTasks: inProgress,
        todoTasks: todo,
        overdueTasks: overdue,
        progressPercent: total > 0 ? Math.round((completed / total) * 100) : (matched?.progress || 0),
        assignees: employeesData.map((e) => ({ id: e.id, name: e.name, profile_photo: e.profile_photo })),
        employeesData,
        unassignedTasks,
      })
    }
  }

  // Tasks grouped by Project for the Projects Board (Software Board)
  const projectTasks = useMemo(() => {
    const map: Record<string, ContentItem[]> = {}
    projectColumns.forEach((p) => {
      map[p] = []
    })
    map['Unassigned'] = []

    tasksToDisplay.forEach((item) => {
      const proj = item.project_name?.trim() || 'Unassigned'
      if (!map[proj]) {
        map[proj] = []
      }
      map[proj].push(item)
    })
    return map
  }, [projectColumns, tasksToDisplay])

  // Show 'Unassigned' column only if it contains unassigned tasks (or filtered to active project)
  const displayProjectColumns = useMemo(() => {
    if (selectedProjectFilter) {
      return [selectedProjectFilter]
    }
    const cols = [...projectColumns]
    if (projectTasks['Unassigned'] && projectTasks['Unassigned'].length > 0 && !cols.includes('Unassigned')) {
      cols.push('Unassigned')
    }
    return cols
  }, [projectColumns, projectTasks, selectedProjectFilter])

  // Unassigned tasks for Employee Board
  const unassignedTasks = useMemo(() => {
    return tasksToDisplay.filter((t) => !t.assigned_to_id && !t.assigned_to_name)
  }, [tasksToDisplay])

  // Statistics strictly for Content Management with live deadline categories
  const totalTasks = contentTasks.length

  const overdueCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'Overdue').length
  }, [contentTasks])

  const dueTodayCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'Due Today').length
  }, [contentTasks])

  const dueThisWeekCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'Due This Week').length
  }, [contentTasks])

  const upcomingCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'Upcoming').length
  }, [contentTasks])

  const completedCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'Completed').length
  }, [contentTasks])

  const noDeadlineCount = useMemo(() => {
    return contentTasks.filter((i) => computeDeadlineCategory(i.due_date, i.status) === 'No Deadline').length
  }, [contentTasks])

  const unassignedCount = useMemo(() => {
    return contentTasks.filter((i) => !i.assigned_to_id && !i.assigned_to_name).length
  }, [contentTasks])

  // Content Employee-wise workload tracking
  const employeeWorkloadList = useMemo(() => {
    const map: Record<
      string,
      {
        id: string
        name: string
        role: string
        profile_photo?: string
        tasks: ContentItem[]
        inProgress: number
        completed: number
        overdue: number
      }
    > = {}

    // Initialize with content department employees only
    contentEmployees.forEach((emp) => {
      map[emp.id] = {
        id: emp.id,
        name: emp.name || (emp as any).employee_name || 'Staff Member',
        role: emp.designation || 'Content Creator',
        profile_photo: (emp as any).profile_photo,
        tasks: [],
        inProgress: 0,
        completed: 0,
        overdue: 0,
      }
    })

    // Assign content tasks
    contentTasks.forEach((item) => {
      let key = item.assigned_to_id
      if (!key || !map[key]) {
        if (item.assigned_to_name) {
          const found = contentEmployees.find(
            (e) => (e.name || '').toLowerCase() === item.assigned_to_name?.toLowerCase()
          )
          if (found) {
            key = found.id
          }
        }
      }

      if (key && map[key]) {
        map[key].tasks.push(item)
        const col = getTaskColumn(item.status)
        if (col === 'In Progress' || col === 'In Review') {
          map[key].inProgress += 1
        } else if (col === 'Completed') {
          map[key].completed += 1
        }

        if (computeDeadlineCategory(item.due_date, item.status) === 'Overdue') {
          map[key].overdue += 1
        }
      }
    })

    return Object.values(map)
  }, [contentTasks, contentEmployees])

  // HTML5 Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData('text/plain', taskId)
    e.dataTransfer.effectAllowed = 'move'
    setDraggedTaskId(taskId)
  }

  const handleDragEnd = () => {
    setDraggedTaskId(null)
    setDragOverColumn(null)
    setDragOverProject(null)
  }

  // Update Task Project via Drop on Project Column
  const handleDropOnProject = async (targetProject: string) => {
    if (!draggedTaskId) return
    const currentTask = items.find((i) => i.id === draggedTaskId)
    if (!currentTask || currentTask.project_name === targetProject) {
      setDraggedTaskId(null)
      setDragOverProject(null)
      return
    }

    const prevProjectName = currentTask.project_name || null
    const matchedProject = projects.find((p) => p.name === targetProject)
    const newProjectId = matchedProject ? matchedProject.id : null

    // Optimistic UI update
    setItems((prev) =>
      prev.map((i) =>
        i.id === draggedTaskId
          ? { ...i, project_name: targetProject, project_id: newProjectId }
          : i
      )
    )
    if (viewItem && viewItem.id === draggedTaskId) {
      setViewItem({ ...viewItem, project_name: targetProject, project_id: newProjectId })
    }

    const movedTaskId = draggedTaskId
    setDraggedTaskId(null)
    setDragOverProject(null)

    try {
      const res = await updateContentItem(movedTaskId, {
        project_name: targetProject,
        project_id: newProjectId,
      })
      if (!res.success) {
        // Rollback
        setItems((prev) =>
          prev.map((i) =>
            i.id === movedTaskId ? { ...i, project_name: prevProjectName } : i
          )
        )
        toast({
          title: 'Update Failed',
          description: res.error || 'Failed to move deliverable to project.',
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Deliverable Moved',
          description: `Moved "${currentTask.title}" to ${targetProject}.`,
        })
      }
    } catch {
      setItems((prev) =>
        prev.map((i) =>
          i.id === movedTaskId ? { ...i, project_name: prevProjectName } : i
        )
      )
      toast({
        title: 'Error',
        description: 'Failed to move deliverable to project.',
        variant: 'destructive',
      })
    }
  }

  // Update Task Status via Drop
  const handleDropTask = async (taskId: string, targetCol: BoardColumnKey) => {
    const currentTask = items.find((t) => t.id === taskId)
    if (!currentTask || getTaskColumn(currentTask.status) === targetCol) return

    setUpdatingStatusId(taskId)
    const newStatus = targetCol as ContentStatus
    const newProgress =
      targetCol === 'Completed' ? 100 : targetCol === 'In Review' ? 75 : targetCol === 'In Progress' ? 40 : 0

    // Optimistic UI update across all views
    setItems((prev) =>
      prev.map((i) =>
        i.id === taskId
          ? {
            ...i,
            status: newStatus,
            progress: newProgress,
            updated_at: new Date().toISOString(),
          }
          : i
      )
    )

    if (viewItem && viewItem.id === taskId) {
      setViewItem((prev) => (prev ? { ...prev, status: newStatus, progress: newProgress } : null))
    }

    try {
      const res = await updateContentStatus(taskId, newStatus)
      if (res.success && res.data) {
        setItems((prev) => prev.map((i) => (i.id === taskId ? res.data! : i)))
        if (viewItem && viewItem.id === taskId) {
          setViewItem(res.data)
        }
        toast({
          title: 'Status Updated',
          description: `Task moved to ${targetCol}.`,
        })
      } else {
        // Rollback optimistic update
        setItems((prev) => prev.map((i) => (i.id === taskId ? currentTask : i)))
        if (viewItem && viewItem.id === taskId) {
          setViewItem(currentTask)
        }
        toast({
          title: 'Update Failed',
          description: res.error || 'Failed to update task status.',
          variant: 'destructive',
        })
      }
    } catch {
      setItems((prev) => prev.map((i) => (i.id === taskId ? currentTask : i)))
      if (viewItem && viewItem.id === taskId) {
        setViewItem(currentTask)
      }
      toast({ title: 'Error', description: 'Failed to update task status.', variant: 'destructive' })
    } finally {
      setUpdatingStatusId(null)
    }
  }

  // In-place Reassign Employee Handler with Validation & Rollback
  const handleReassignTask = async (itemId: string, newEmployeeId: string) => {
    let empName: string | null = null
    let empEmpId: string | null = null
    if (newEmployeeId) {
      const emp = contentEmployees.find((e) => e.id === newEmployeeId || e.employee_id === newEmployeeId)
      if (!emp) {
        toast({
          title: 'Invalid Employee',
          description: 'Selected employee does not belong to Content Management.',
          variant: 'destructive',
        })
        return
      }
      empName = emp.name || (emp as any).employee_name || null
      empEmpId = emp.employee_id || null
      newEmployeeId = emp.id
    }

    const previousItem = items.find((i) => i.id === itemId)

    // Optimistic update
    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
            ...i,
            assigned_to_id: newEmployeeId || null,
            assigned_to_name: empName,
            assigned_to_employee_id: empEmpId,
            updated_at: new Date().toISOString(),
          }
          : i
      )
    )

    if (viewItem && viewItem.id === itemId) {
      setViewItem((prev) => (prev ? { ...prev, assigned_to_id: newEmployeeId || null, assigned_to_name: empName, assigned_to_employee_id: empEmpId } : null))
    }

    try {
      const res = await updateContentItem(itemId, {
        assigned_to_id: newEmployeeId || null,
        assigned_to_name: empName || null,
        assigned_to_employee_id: empEmpId,
      })

      if (res.success && res.data) {
        setItems((prev) => prev.map((i) => (i.id === itemId ? res.data! : i)))
        if (viewItem && viewItem.id === itemId) {
          setViewItem(res.data)
        }
        toast({
          title: 'Task Assigned',
          description: `Task assigned to ${empName || 'Unassigned'}.`,
        })
      } else {
        if (previousItem) {
          setItems((prev) => prev.map((i) => (i.id === itemId ? previousItem : i)))
          if (viewItem && viewItem.id === itemId) setViewItem(previousItem)
        }
        toast({
          title: 'Assignment Failed',
          description: res.error || 'Failed to update assignment.',
          variant: 'destructive',
        })
      }
    } catch {
      if (previousItem) {
        setItems((prev) => prev.map((i) => (i.id === itemId ? previousItem : i)))
        if (viewItem && viewItem.id === itemId) setViewItem(previousItem)
      }
      toast({ title: 'Error', description: 'Could not reassign task', variant: 'destructive' })
    }
  }

  // In-place Extend Deadline Handler with Rollback
  const handleExtendDeadline = async (itemId: string, daysToAdd: number) => {
    const item = items.find((i) => i.id === itemId)
    if (!item) return
    const currentDue = item.due_date ? dayjs(item.due_date.slice(0, 10)) : dayjs().startOf('day')
    const newDue = currentDue.add(daysToAdd, 'day').format('YYYY-MM-DD')

    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
            ...i,
            due_date: newDue,
            updated_at: new Date().toISOString(),
          }
          : i
      )
    )

    if (viewItem && viewItem.id === itemId) {
      setViewItem((prev) => (prev ? { ...prev, due_date: newDue } : null))
    }

    try {
      const res = await updateContentItem(itemId, { due_date: newDue })
      if (res.success && res.data) {
        setItems((prev) => prev.map((i) => (i.id === itemId ? res.data! : i)))
        if (viewItem && viewItem.id === itemId) {
          setViewItem(res.data)
        }
        toast({
          title: 'Deadline Rescheduled',
          description: `New deadline set to ${dayjs(newDue).format('DD MMM YYYY')}.`,
        })
      } else {
        setItems((prev) => prev.map((i) => (i.id === itemId ? item : i)))
        if (viewItem && viewItem.id === itemId) setViewItem(item)
        toast({
          title: 'Reschedule Failed',
          description: res.error || 'Failed to extend deadline.',
          variant: 'destructive',
        })
      }
    } catch {
      setItems((prev) => prev.map((i) => (i.id === itemId ? item : i)))
      if (viewItem && viewItem.id === itemId) setViewItem(item)
      toast({ title: 'Error', description: 'Could not extend deadline', variant: 'destructive' })
    }
  }

  // Synchronized Date Change Handler with Date Validation & Rollback
  const handleDateChange = async (itemId: string, newStartDate: string, newDueDate: string) => {
    // Validate deadline is not earlier than start date
    if (newStartDate && newDueDate && newDueDate.slice(0, 10) < newStartDate.slice(0, 10)) {
      toast({
        title: 'Invalid Date Range',
        description: 'Deadline cannot be earlier than start date.',
        variant: 'destructive',
      })
      return
    }

    const previousItem = items.find((i) => i.id === itemId)

    // Optimistic UI update across all views (Kanban, Gantt, Calendar, Deadlines)
    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
            ...i,
            start_date: newStartDate,
            due_date: newDueDate,
            updated_at: new Date().toISOString(),
          }
          : i
      )
    )

    if (viewItem && viewItem.id === itemId) {
      setViewItem((prev) => (prev ? { ...prev, start_date: newStartDate, due_date: newDueDate } : null))
    }

    try {
      const res = await updateContentItem(itemId, {
        start_date: newStartDate,
        due_date: newDueDate,
      })

      if (res.success && res.data) {
        setItems((prev) => prev.map((i) => (i.id === itemId ? res.data! : i)))
        if (viewItem && viewItem.id === itemId) {
          setViewItem(res.data)
        }
        toast({
          title: 'Schedule Updated',
          description:
            newStartDate === newDueDate
              ? `Deliverable scheduled for ${dayjs(newDueDate).format('DD MMM YYYY')}.`
              : `Deliverable scheduled: ${dayjs(newStartDate).format('DD MMM')} – ${dayjs(newDueDate).format('DD MMM YYYY')}.`,
        })
      } else {
        if (previousItem) {
          setItems((prev) => prev.map((i) => (i.id === itemId ? previousItem : i)))
          if (viewItem && viewItem.id === itemId) setViewItem(previousItem)
        }
        toast({
          title: 'Update Failed',
          description: res.error || 'Failed to update schedule dates.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      if (previousItem) {
        setItems((prev) => prev.map((i) => (i.id === itemId ? previousItem : i)))
        if (viewItem && viewItem.id === itemId) setViewItem(previousItem)
      }
      toast({
        title: 'Error',
        description: err.message || 'Could not update task dates.',
        variant: 'destructive',
      })
    }
  }

  // Delete Task Handler
  const handleDeleteTask = async () => {
    if (!itemToDelete) return
    const idToDelete = itemToDelete.id
    try {
      const res = await deleteContentItem(idToDelete)
      if (res.success) {
        setItems((prev) => prev.filter((i) => String(i.id).trim().toLowerCase() !== String(idToDelete).trim().toLowerCase()))
        if (viewItem && String(viewItem.id).trim().toLowerCase() === String(idToDelete).trim().toLowerCase()) {
          setIsViewModalOpen(false)
          setViewItem(null)
        }
        if (editingItem && String(editingItem.id).trim().toLowerCase() === String(idToDelete).trim().toLowerCase()) {
          setEditingItem(null)
        }
        toast({ title: 'Task Deleted', description: 'Task has been permanently removed.' })
      } else {
        toast({
          title: 'Delete Failed',
          description: res.error || 'Unauthorized or delete failed',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Delete Error',
        description: err.message || 'An unexpected error occurred while deleting the task',
        variant: 'destructive',
      })
    } finally {
      setItemToDelete(null)
    }
  }

  // Submit New Task Form (Synchronized across all views)
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.title.trim()) {
      toast({ title: 'Title Required', description: 'Please enter a task title.', variant: 'destructive' })
      return
    }

    if (!formData.description.trim()) {
      toast({ title: 'Description Required', description: 'Please enter a task description.', variant: 'destructive' })
      return
    }

    // Validate deadline is not earlier than start date
    if (formData.start_date && formData.due_date && formData.due_date.slice(0, 10) < formData.start_date.slice(0, 10)) {
      toast({
        title: 'Invalid Date Range',
        description: 'Deadline cannot be earlier than start date.',
        variant: 'destructive',
      })
      return
    }

    // Validate employee ID against Content Management department employees
    if (formData.assigned_to_id) {
      const isValid = contentEmployees.some((e) => e.id === formData.assigned_to_id)
      if (!isValid) {
        toast({
          title: 'Invalid Assignment',
          description: 'Selected employee does not belong to Content Management.',
          variant: 'destructive',
        })
        return
      }
    }

    setIsSubmitting(true)

    try {
      let selectedEmpName = ''
      let selectedEmpEmployeeId: string | null = null
      if (formData.assigned_to_id) {
        const emp = contentEmployees.find((e) => e.id === formData.assigned_to_id || e.employee_id === formData.assigned_to_id)
        if (emp) {
          selectedEmpName = emp.name || (emp as any).employee_name || ''
          selectedEmpEmployeeId = emp.employee_id || null
        }
      }

      let referenceAttachmentName = formData.reference_attachment.trim() || undefined

      // If user selected a file for reference attachment, upload it
      let uploadedAttachments: any[] = []
      if (attachmentFile) {
        try {
          const fd = new FormData()
          fd.append('file', attachmentFile)
          const upRes = await uploadContentAttachment(fd)
          if (upRes.success && upRes.data) {
            uploadedAttachments = [upRes.data]
            referenceAttachmentName = attachmentFile.name
          }
        } catch (uploadErr) {
          console.warn('File upload fallback:', uploadErr)
          referenceAttachmentName = attachmentFile.name
        }
      }

      const initialProgress =
        formData.status === 'Completed' ? 100 : formData.status === 'In Review' ? 75 : formData.status === 'In Progress' ? 40 : 0

      const matchedProj = projects.find((p) => p.name === formData.project_name)
      const selectedProjId = matchedProj ? matchedProj.id : (formData.project_id || null)

      const createInput: CreateContentInput = {
        title: formData.title.trim(),
        summary: formData.description.trim(),
        body: formData.instructions.trim() || formData.description.trim(),
        content_type: formData.content_type,
        priority: formData.priority,
        status: formData.status,
        start_date: formData.start_date || todayStr,
        due_date: formData.due_date || null,
        instructions: formData.instructions.trim() || null,
        assigned_to_id: formData.assigned_to_id || null,
        assigned_to_name: selectedEmpName || null,
        assigned_to_employee_id: selectedEmpEmployeeId,
        reference_attachment: referenceAttachmentName || null,
        attachments: uploadedAttachments,
        progress: initialProgress,
        project_name: formData.project_name || null,
        project_id: selectedProjId,
      }

      const res = await createContentItem(createInput)

      if (res.success && res.data) {
        // Automatically appears in Task Board, Gantt, Calendar, and Assignments & Deadlines
        setItems((prev) => [res.data!, ...prev])

        setFormData({
          title: '',
          description: '',
          assigned_to_id: '',
          content_type: 'Blog',
          priority: 'Medium',
          status: 'To Do',
          start_date: todayStr,
          due_date: defaultDueStr,
          instructions: '',
          reference_attachment: '',
          project_name: '',
          project_id: '',
        })
        setAttachmentFile(null)
        setIsCreateModalOpen(false)

        toast({
          title: 'Task Created Successfully',
          description: `"${res.data.title}" has been created and synchronized across all views.`,
        })
      } else {
        toast({
          title: 'Creation Failed',
          description: res.error || 'Could not create task.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'An unexpected error occurred.',
        variant: 'destructive',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  // Update Existing Task (Edit Modal)
  const handleSaveEditedTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingItem) return

    if (!editingItem.title.trim()) {
      toast({ title: 'Title Required', description: 'Please enter a task title.', variant: 'destructive' })
      return
    }

    // Validate deadline is not earlier than start date
    if (editingItem.start_date && editingItem.due_date && editingItem.due_date.slice(0, 10) < editingItem.start_date.slice(0, 10)) {
      toast({
        title: 'Invalid Date Range',
        description: 'Deadline cannot be earlier than start date.',
        variant: 'destructive',
      })
      return
    }

    // Validate employee ID against Content Management department employees
    if (editingItem.assigned_to_id) {
      const isValid = contentEmployees.some((e) => e.id === editingItem.assigned_to_id)
      if (!isValid) {
        toast({
          title: 'Invalid Assignment',
          description: 'Selected employee does not belong to Content Management.',
          variant: 'destructive',
        })
        return
      }
    }

    setIsSubmitting(true)
    try {
      let selectedEmpName = editingItem.assigned_to_name || ''
      if (editingItem.assigned_to_id) {
        const emp = contentEmployees.find((e) => e.id === editingItem.assigned_to_id)
        if (emp) {
          selectedEmpName = emp.name || (emp as any).employee_name || selectedEmpName
        }
      }

      const matchedEditProj = projects.find((p) => p.name === editingItem.project_name)
      const selectedEditProjId = matchedEditProj ? matchedEditProj.id : (editingItem.project_id || null)

      const res = await updateContentItem(editingItem.id, {
        title: editingItem.title,
        summary: editingItem.summary,
        body: editingItem.instructions || editingItem.body || editingItem.summary,
        content_type: editingItem.content_type,
        priority: editingItem.priority,
        status: editingItem.status,
        start_date: editingItem.start_date,
        due_date: editingItem.due_date,
        instructions: editingItem.instructions,
        assigned_to_id: editingItem.assigned_to_id,
        assigned_to_name: selectedEmpName,
        project_name: editingItem.project_name || null,
        project_id: selectedEditProjId,
      })

      if (res.success && res.data) {
        setItems((prev) => prev.map((i) => (i.id === res.data!.id ? res.data! : i)))
        if (viewItem && viewItem.id === res.data.id) {
          setViewItem(res.data)
        }
        toast({ title: 'Task Updated', description: 'Task assignment and details updated successfully.' })
        setEditingItem(null)
      } else {
        toast({
          title: 'Update Failed',
          description: res.error || 'Could not update task.',
          variant: 'destructive',
        })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Content Type options list
  const contentTypeOptions = useMemo(() => {
    const list = [...STANDARD_CONTENT_TYPES]
    initialTypes.forEach((t) => {
      if (!list.includes(t.name)) {
        list.push(t.name)
      }
    })
    return list
  }, [initialTypes])

  const hasActiveBoardFilters = Boolean(searchQuery.trim())

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 animate-in fade-in duration-200">
      {/* Page Header */}
      {!hideHeader && (
        <PageHeader
          mobileTitle="Content"
          title={
            <div className="flex items-center gap-3">
              <span>Content Management</span>
            </div>
          }
          subtitle="Content deliverables, schedules, and assignments"
          icon={FileText}
          iconClassName="text-primary"
        />
      )}

      {/* ========================================================= */}
      {/* TOP HEADER BAR (Title, Badge, Description)               */}
      {/* ========================================================= */}
      {!hideHeader && (
        <div className="p-3.5 bg-card border border-border rounded-2xl flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <FolderKanban className="w-4 h-4 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-foreground tracking-tight">
                  Head of Content Department
                </h1>
                <Badge variant="outline" className="text-[10px] font-semibold text-muted-foreground border-border bg-muted/40 font-mono">
                  Content Operations
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground hidden sm:block">
                Manage deliverables, project workflows, team assignments, and production deadlines.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab !== 'board' && (
        <div className="p-3 bg-card border border-border rounded-2xl flex items-center justify-end shadow-xs">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 text-xs font-semibold gap-2 rounded-xl border-border/80 bg-muted/30 hover:bg-muted/60 text-foreground shrink-0 cursor-pointer"
                />
              }
            >
              {activeTab === 'ongoing_projects' && <Briefcase className="w-4 h-4 shrink-0" />}
              {activeTab === 'assignments' && <Users className="w-4 h-4 shrink-0" />}
              {activeTab === 'deadlines' && <Clock className="w-4 h-4 shrink-0" />}
              <span>
                {activeTab === 'ongoing_projects'
                  ? 'All Projects'
                  : activeTab === 'assignments'
                    ? 'Assignments'
                    : 'Deadlines'}
              </span>
              {activeTab === 'ongoing_projects' && ongoingProjectsData.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono bg-primary/20 text-primary border border-primary/30">
                  {ongoingProjectsData.length}
                </span>
              )}
              {activeTab === 'deadlines' && overdueCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                  {overdueCount}
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => setActiveTab('board')} className="gap-2 cursor-pointer">
                <KanbanSquare className="w-4 h-4 shrink-0" />
                <span className="flex-1">Task Board</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab('ongoing_projects')} className="gap-2 cursor-pointer">
                <Briefcase className="w-4 h-4 shrink-0" />
                <span className="flex-1">All Projects</span>
                {ongoingProjectsData.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono bg-primary/20 text-primary border border-primary/30">
                    {ongoingProjectsData.length}
                  </span>
                )}
                {activeTab === 'ongoing_projects' && <Check className="w-3.5 h-3.5 shrink-0" />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab('assignments')} className="gap-2 cursor-pointer">
                <Users className="w-4 h-4 shrink-0" />
                <span className="flex-1">Assignments</span>
                {activeTab === 'assignments' && <Check className="w-3.5 h-3.5 shrink-0" />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab('deadlines')} className="gap-2 cursor-pointer">
                <Clock className="w-4 h-4 shrink-0" />
                <span className="flex-1">Deadlines</span>
                {overdueCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                    {overdueCount}
                  </span>
                )}
                {activeTab === 'deadlines' && <Check className="w-3.5 h-3.5 shrink-0" />}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* ========================================================= */}
      {/* MAIN TAB: TASK BOARD                                      */}
      {/* Reusing Project Management Kanban Board Layout & UI       */}
      {/* Includes compact view options: Kanban | Gantt | Calendar  */}
      {/* ========================================================= */}
      {activeTab === 'board' && (
        <div className="space-y-4">
          {/* Compact Task Summary: Exactly 4 Small Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Overdue Tasks</span>
                <p className={cn("text-xl font-bold font-mono", overdueCount > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground")}>
                  {overdueCount}
                </p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Due This Week</span>
                <p className="text-xl font-bold font-mono text-foreground">{dueThisWeekCount}</p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                <CalendarIcon className="w-4 h-4 text-primary" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Unassigned Tasks</span>
                <p className="text-xl font-bold font-mono text-foreground">{unassignedCount}</p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Total Tasks</span>
                <p className="text-xl font-bold font-mono text-foreground">{totalTasks}</p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                <KanbanSquare className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </div>

          {/* Board Toolbar: Search Input on Left, Section Dropdown + View Mode Icons on Right */}
          <div className="p-3 bg-card border border-border rounded-2xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-xs">
            {/* Search Input */}
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search deliverables..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs bg-muted/30 border-border/80 shadow-xs rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between md:justify-end gap-2.5 flex-wrap shrink-0">
              {/* Section Switcher Dropdown (left of view-mode icons) */}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 px-3 text-xs font-semibold gap-2 rounded-xl border-border/80 bg-muted/30 hover:bg-muted/60 text-foreground shrink-0 cursor-pointer"
                    />
                  }
                >
                  <KanbanSquare className="w-4 h-4 shrink-0" />
                  <span>Task Board</span>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => setActiveTab('board')} className="gap-2 cursor-pointer">
                    <KanbanSquare className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Task Board</span>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setActiveTab('ongoing_projects')} className="gap-2 cursor-pointer">
                    <Briefcase className="w-4 h-4 shrink-0" />
                    <span className="flex-1">All Projects</span>
                    {ongoingProjectsData.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono bg-primary/20 text-primary border border-primary/30">
                        {ongoingProjectsData.length}
                      </span>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setActiveTab('assignments')} className="gap-2 cursor-pointer">
                    <Users className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Assignments</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setActiveTab('deadlines')} className="gap-2 cursor-pointer">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Deadlines</span>
                    {overdueCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                        {overdueCount}
                      </span>
                    )}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* View Switcher: ONLY ICONS for Staff Board, Projects Board, Status Kanban, Gantt Timeline, Calendar Schedule */}
              <div className="flex items-center gap-1 h-9 p-1 glass rounded-lg shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBoardView('employees')}
                  className={cn(
                    "h-7 w-7 p-0 rounded-md cursor-pointer transition-all",
                    boardView === 'employees'
                      ? "glass-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                  )}
                  title="Content Staff / Employees Board View"
                >
                  <Users className="w-4 h-4" />
                  <span className="sr-only">Staff Board</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBoardView('projects')}
                  className={cn(
                    "h-7 w-7 p-0 rounded-md cursor-pointer transition-all",
                    boardView === 'projects'
                      ? "glass-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                  )}
                  title="Projects Board View"
                >
                  <FolderKanban className="w-4 h-4" />
                  <span className="sr-only">Projects Board</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBoardView('kanban')}
                  className={cn(
                    "h-7 w-7 p-0 rounded-md cursor-pointer transition-all",
                    boardView === 'kanban'
                      ? "glass-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                  )}
                  title="Status Kanban View"
                >
                  <Columns3 className="w-4 h-4" />
                  <span className="sr-only">Status Kanban</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBoardView('gantt')}
                  className={cn(
                    "h-7 w-7 p-0 rounded-md cursor-pointer transition-all",
                    boardView === 'gantt'
                      ? "glass-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                  )}
                  title="Gantt Timeline View"
                >
                  <Workflow className="w-4 h-4" />
                  <span className="sr-only">Gantt Timeline</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBoardView('calendar')}
                  className={cn(
                    "h-7 w-7 p-0 rounded-md cursor-pointer transition-all",
                    boardView === 'calendar'
                      ? "glass-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                  )}
                  title="Calendar Schedule View"
                >
                  <CalendarIcon className="w-4 h-4" />
                  <span className="sr-only">Calendar View</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Active Ongoing Project Filter Banner */}
          {selectedProjectFilter && (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-card border border-border/80 text-xs shadow-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-muted-foreground font-medium">Viewing deliverables for Ongoing Project:</span>
                <Badge variant="outline" className="font-semibold gap-1.5 py-0.5 px-2 bg-primary/10 text-primary border-primary/20">
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>{selectedProjectFilter}</span>
                </Badge>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => handleOpenProjectDetailsByName(selectedProjectFilter)}
                  className="h-6 px-2 text-[11px] font-semibold gap-1 rounded-lg cursor-pointer hover:bg-secondary text-primary hover:text-primary"
                  title={`View employee assignments and work for ${selectedProjectFilter}`}
                >
                  <Users className="w-3 h-3" />
                  <span>View Employee Work</span>
                </Button>
                <span className="text-[11px] text-muted-foreground font-mono">
                  ({tasksToDisplay.length} deliverable{tasksToDisplay.length !== 1 ? 's' : ''})
                </span>
              </div>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setSelectedProjectFilter(null)}
                className="h-7 text-xs gap-1.5 border-border/80 bg-card hover:bg-card hover:text-foreground cursor-pointer rounded-lg shadow-none"
              >
                <X className="w-3.5 h-3.5" />
                <span>Show All Projects</span>
              </Button>
            </div>
          )}

          {/* Secondary View: CONTENT STAFF / EMPLOYEES BOARD (Every Employee & What Type of Task They Do) */}
          {boardView === 'employees' && (
            <div className="w-full overflow-x-auto pb-6 pt-2 custom-scrollbar">
              <div className="flex items-start gap-4 min-w-max">
                {allDepartmentEmployees.map((emp) => {
                  const empTasks = tasksToDisplay.filter(
                    (t) =>
                      t.assigned_to_id === emp.id ||
                      (t as any).assigned_to_employee_id === emp.employee_id ||
                      (t.assigned_to_name && emp.name && t.assigned_to_name.toLowerCase() === emp.name.toLowerCase())
                  )
                  const isOver = dragOverEmployee === emp.id
                  const initials = (emp.name || 'Staff')
                    .split(' ')
                    .filter(Boolean)
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()

                  return (
                    <div
                      key={emp.id}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (dragOverEmployee !== emp.id) {
                          setDragOverEmployee(emp.id)
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverEmployee === emp.id) {
                          setDragOverEmployee(null)
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOverEmployee(null)
                        if (draggedTaskId) {
                          handleReassignTask(draggedTaskId, emp.id)
                          setDraggedTaskId(null)
                        }
                      }}
                      className={cn(
                        "flex flex-col min-w-[295px] w-[310px] max-w-[330px] shrink-0 rounded-2xl bg-card border p-3.5 transition-all duration-200 shadow-xs",
                        isOver
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md"
                          : "border-border/70 hover:border-border"
                      )}
                    >
                      {/* Employee Column Header: Avatar, Name, Role, Count */}
                      <div className="flex items-center justify-between pb-3 mb-2 border-b border-border/40 select-none">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar className="h-8 w-8 border border-border/80 bg-secondary/80 text-xs shrink-0">
                            {(emp as any).profile_photo && (
                              <AvatarImage
                                src={getProfilePhotoUrl((emp as any).profile_photo) || undefined}
                                alt={emp.name}
                              />
                            )}
                            <AvatarFallback className="font-bold text-primary text-[10px] bg-primary/10">
                              {initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <h3 className="font-bold text-xs text-foreground tracking-tight truncate max-w-[160px]" title={emp.name}>
                              {emp.name}
                            </h3>
                            <span className="text-[10px] text-muted-foreground truncate block">
                              {emp.designation || 'Content Specialist'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs px-2 py-0.5 rounded-md bg-muted border border-border/70 text-muted-foreground font-semibold font-mono">
                            {empTasks.length}
                          </span>
                          {isAuthorizedManager && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  assigned_to_id: emp.id,
                                  project_name: selectedProjectFilter || prev.project_name || '',
                                }))
                                setIsCreateModalOpen(true)
                              }}
                              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              title={`Add deliverable for ${emp.name}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Tasks List */}
                      <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[calc(100vh-270px)] pr-0.5 custom-scrollbar min-h-[120px]">
                        {empTasks.length === 0 ? (
                          <div className="py-8 px-4 text-center border border-dashed border-border/50 rounded-xl flex flex-col items-center justify-center gap-1.5 bg-background/30">
                            <p className="text-xs font-medium text-muted-foreground">No deliverables assigned</p>
                            <span className="text-[10px] text-muted-foreground/70">
                              {selectedProjectFilter ? `in ${selectedProjectFilter}` : 'Drop a card here to reassign'}
                            </span>
                          </div>
                        ) : (
                          empTasks.map((task) => {
                            const isOverdue =
                              task.due_date &&
                              dayjs(task.due_date).isBefore(dayjs(), 'day') &&
                              task.status !== 'Completed'

                            return (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => handleDragStart(e, task.id)}
                                onDragEnd={handleDragEnd}
                                onClick={() => {
                                  setViewItem(task)
                                  setIsViewModalOpen(true)
                                }}
                                className={cn(
                                  "group relative rounded-xl border border-border/80 bg-card p-3 shadow-xs hover:shadow-md hover:border-border transition-all cursor-pointer flex flex-col gap-2 select-none",
                                  draggedTaskId === task.id && "opacity-40 border-dashed border-primary scale-[0.98]",
                                  isOverdue && "border-rose-500/30"
                                )}
                              >
                                {/* Task Type Badge (WHAT TYPE OF TASK THEY DO) & Status */}
                                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1",
                                      getContentTypeStyle(task.content_type)
                                    )}
                                  >
                                    <FileText className="w-2.5 h-2.5" />
                                    <span>{task.content_type || 'Deliverable'}</span>
                                  </span>

                                  <span
                                    className={cn(
                                      "text-[10px] font-medium px-1.5 py-0.5 rounded border",
                                      task.status === 'Completed'
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                                        : task.status === 'In Progress'
                                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
                                          : task.status === 'In Review'
                                            ? "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30"
                                            : "bg-muted text-muted-foreground border-border/60"
                                    )}
                                  >
                                    {task.status || 'To Do'}
                                  </span>
                                </div>

                                {/* Title */}
                                <div className="flex items-start gap-1.5 pt-0.5">
                                  <Circle className="w-3.5 h-3.5 mt-0.5 text-muted-foreground/60 shrink-0" />
                                  <h4 className="text-xs sm:text-[13px] font-medium text-foreground leading-snug line-clamp-2">
                                    {task.title}
                                  </h4>
                                </div>

                                {/* Project Name */}
                                {task.project_name && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleOpenProjectDetailsByName(task.project_name!)
                                    }}
                                    className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors cursor-pointer text-left"
                                    title={`Click to view employee work for ${task.project_name}`}
                                  >
                                    <FolderKanban className="w-3 h-3 text-primary/70 shrink-0" />
                                    <span className="truncate hover:underline">{task.project_name}</span>
                                  </button>
                                )}

                                {/* Metadata Footer: Due Date, Priority, Edit */}
                                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/30 mt-auto text-xs">
                                  <div className="flex items-center gap-1.5">
                                    {task.due_date && (
                                      <span
                                        className={cn(
                                          "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border",
                                          isOverdue
                                            ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
                                            : "bg-muted/70 text-muted-foreground border-border/70"
                                        )}
                                      >
                                        <Clock className="w-3 h-3" />
                                        <span>{dayjs(task.due_date).format('MMM D')}</span>
                                      </span>
                                    )}
                                    <span
                                      className={cn(
                                        "text-[9px] px-1.5 py-0.5 rounded uppercase font-bold border",
                                        getPriorityVariant(task.priority)
                                      )}
                                    >
                                      {task.priority || 'MEDIUM'}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        setEditingItem(task)
                                      }}
                                      className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
                                      title="Edit task"
                                    >
                                      <Edit className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>

                      {/* Bottom "+ Add Task" */}
                      {isAuthorizedManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormData((prev) => ({
                              ...prev,
                              assigned_to_id: emp.id,
                              project_name: selectedProjectFilter || prev.project_name || '',
                            }))
                            setIsCreateModalOpen(true)
                          }}
                          className="w-full flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-xl transition-all border border-dashed border-border/60 hover:border-border shadow-2xs mt-2 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Task</span>
                        </button>
                      )}
                    </div>
                  )
                })}

                {/* Unassigned Column */}
                {unassignedTasks.length > 0 && (
                  <div className="flex flex-col min-w-[295px] w-[310px] max-w-[330px] shrink-0 rounded-2xl bg-card/60 border border-dashed border-amber-500/40 p-3.5 transition-all duration-200 shadow-xs">
                    <div className="flex items-center justify-between pb-3 mb-2 border-b border-border/40 select-none">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-8 w-8 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="font-bold text-xs text-foreground tracking-tight">Unassigned</h3>
                          <span className="text-[10px] text-muted-foreground">Needs team allocation</span>
                        </div>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 font-semibold font-mono">
                        {unassignedTasks.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[calc(100vh-270px)] pr-0.5 custom-scrollbar min-h-[120px]">
                      {unassignedTasks.map((task) => (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, task.id)}
                          onDragEnd={handleDragEnd}
                          onClick={() => {
                            setViewItem(task)
                            setIsViewModalOpen(true)
                          }}
                          className="group relative rounded-xl border border-border/80 bg-card p-3 shadow-xs hover:shadow-md hover:border-border transition-all cursor-pointer flex flex-col gap-2 select-none"
                        >
                          <div className="flex items-center justify-between gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                "text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1",
                                getContentTypeStyle(task.content_type)
                              )}
                            >
                              <FileText className="w-2.5 h-2.5" />
                              <span>{task.content_type || 'Deliverable'}</span>
                            </span>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20">
                              Unassigned
                            </span>
                          </div>
                          <h4 className="text-xs sm:text-[13px] font-medium text-foreground leading-snug line-clamp-2">
                            {task.title}
                          </h4>
                          {task.project_name && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleOpenProjectDetailsByName(task.project_name!)
                              }}
                              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors cursor-pointer text-left"
                              title={`Click to view employee work for ${task.project_name}`}
                            >
                              <FolderKanban className="w-3 h-3 text-primary/70 shrink-0" />
                              <span className="truncate hover:underline">{task.project_name}</span>
                            </button>
                          )}
                          <div className="text-[10px] text-muted-foreground/80 italic pt-1 border-t border-border/30">
                            Drag card to an employee column to assign
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Secondary View 0: PROJECTS BOARD (Matching User Provided Screenshot) */}
          {boardView === 'projects' && (
            <div className="w-full overflow-x-auto pb-6 pt-2 custom-scrollbar">
              <div className="flex items-start gap-4 min-w-max">
                {displayProjectColumns.map((projName) => {
                  const tasks = projectTasks[projName] || []
                  const isOver = dragOverProject === projName

                  return (
                    <div
                      key={projName}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (dragOverProject !== projName) {
                          setDragOverProject(projName)
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverProject === projName) {
                          setDragOverProject(null)
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        handleDropOnProject(projName)
                      }}
                      className={cn(
                        "flex flex-col min-w-[280px] w-[295px] max-w-[310px] shrink-0 rounded-2xl bg-card border p-3 transition-all duration-200 shadow-xs",
                        isOver
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-md"
                          : "border-border/70 hover:border-border"
                      )}
                    >
                      {/* Column Header matching screenshot: Title, Count, Three dots menu */}
                      <div className="flex items-center justify-between pb-3 mb-2 border-b border-border/40 select-none">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3
                            onClick={() => handleOpenProjectDetailsByName(projName)}
                            className="font-bold text-sm text-foreground tracking-tight truncate max-w-[150px] cursor-pointer hover:text-primary transition-colors"
                            title={`Click to view employee work and details for ${projName}`}
                          >
                            {projName}
                          </h3>
                          <span className="text-xs px-2 py-0.5 rounded-md bg-muted border border-border/70 text-muted-foreground font-semibold font-mono">
                            {tasks.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenProjectDetailsByName(projName)}
                            className="p-1 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                            title={`View employee details for ${projName}`}
                          >
                            <Users className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Three dots menu */}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <button
                                type="button"
                                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                                title={`Options for ${projName}`}
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            }
                          />
                          <DropdownMenuContent align="end" className="w-52 p-1.5">
                            <DropdownMenuItem
                              onClick={() => handleOpenProjectDetailsByName(projName)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Users className="w-3.5 h-3.5 text-primary" />
                              <span>View Employee Details</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  project_name: projName,
                                }))
                                setIsCreateModalOpen(true)
                              }}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Plus className="w-3.5 h-3.5 text-primary" />
                              <span>Add card to {projName}</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setSearchQuery(projName)} className="cursor-pointer gap-2 py-2">
                              <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>Filter by {projName}</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Cards List */}
                      <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[calc(100vh-270px)] pr-0.5 custom-scrollbar min-h-[100px]">
                        {tasks.length === 0 ? (
                          <div className="py-8 px-4 text-center border border-dashed border-border/50 rounded-xl flex flex-col items-center justify-center gap-1.5 bg-background/30">
                            <p className="text-xs font-medium text-muted-foreground">No deliverables in this project</p>
                            <span className="text-[10px] text-muted-foreground/70">Click Add a card below to create one</span>
                          </div>
                        ) : (
                          tasks.map((task) => {
                            const assigneeName = task.assigned_to_name || 'Unassigned'
                            const initials = (
                              assigneeName
                                .split(' ')
                                .filter(Boolean)
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join('') || 'U'
                            ).toUpperCase()
                            const assignedEmployee = employees.find((e) => e.id === task.assigned_to_id)
                            const profilePhoto = (assignedEmployee as any)?.profile_photo
                            const isOverdue = task.due_date && dayjs(task.due_date).isBefore(dayjs(), 'day') && task.status !== 'Completed'

                            // Checklist count preview
                            const checklistTotal = task.title.toLowerCase().includes('url') ? 12 :
                              task.title.toLowerCase().includes('voucher') ? 2 :
                                task.title.toLowerCase().includes('finance') ? 7 : 1
                            const checklistDone = task.status === 'Completed' ? checklistTotal : 0

                            return (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => handleDragStart(e, task.id)}
                                onDragEnd={handleDragEnd}
                                onClick={() => {
                                  setViewItem(task)
                                  setIsViewModalOpen(true)
                                }}
                                className={cn(
                                  "group relative rounded-xl border border-border/80 bg-card p-3 shadow-xs hover:shadow-md hover:border-border transition-all cursor-pointer flex flex-col gap-2.5 select-none",
                                  draggedTaskId === task.id && "opacity-40 border-dashed border-primary scale-[0.98]",
                                  isOverdue && "border-rose-500/30"
                                )}
                              >
                                {/* Top Accent Pill (like green line in screenshot) & Edit Action */}
                                <div className="flex items-center justify-between">
                                  <div
                                    className={cn(
                                      "h-1.5 w-10 rounded-full",
                                      task.priority === 'Urgent'
                                        ? "bg-rose-500"
                                        : task.priority === 'High'
                                          ? "bg-amber-500"
                                          : task.status === 'Completed'
                                            ? "bg-emerald-500"
                                            : "bg-emerald-400"
                                    )}
                                  />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingItem(task)
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all"
                                    title="Edit deliverable"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {/* Task Type Badge */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1",
                                      getContentTypeStyle(task.content_type)
                                    )}
                                  >
                                    <FileText className="w-2.5 h-2.5" />
                                    <span>{task.content_type || 'Deliverable'}</span>
                                  </span>
                                </div>

                                {/* Title Row with Circle Indicator */}
                                <div className="flex items-start gap-2">
                                  <Circle className="w-3.5 h-3.5 mt-0.5 text-muted-foreground/60 shrink-0" />
                                  <h4 className="text-xs sm:text-[13px] font-medium text-foreground leading-snug line-clamp-2">
                                    {task.title}
                                  </h4>
                                </div>

                                {/* Badges & Metadata Row (Alarm, Eye, Due Date, Checklist, Assignee Avatars) */}
                                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/30 mt-auto">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {/* Urgent / Alert Notification Badge */}
                                    {(task.priority === 'Urgent' || task.priority === 'High') && (
                                      <span className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/20">
                                        <Bell className="w-3 h-3" />
                                        <span>{task.priority === 'Urgent' ? '3' : '1'}</span>
                                      </span>
                                    )}

                                    {/* Eye view icon */}
                                    <span className="p-0.5 text-muted-foreground/60 group-hover:text-foreground transition-colors" title="View details">
                                      <Eye className="w-3.5 h-3.5" />
                                    </span>

                                    {/* Due Date Badge */}
                                    {task.due_date && (
                                      <span
                                        className={cn(
                                          "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border",
                                          isOverdue
                                            ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
                                            : "bg-muted/70 text-muted-foreground border-border/70"
                                        )}
                                      >
                                        <Clock className="w-3 h-3" />
                                        <span>{dayjs(task.due_date).format('MMM D')}</span>
                                      </span>
                                    )}

                                    {/* Checklist / Subtasks count badge */}
                                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono">
                                      <CheckSquare className="w-3 h-3" />
                                      <span>{checklistDone}/{checklistTotal}</span>
                                    </span>
                                  </div>

                                  {/* Assignee Avatar Stack with Name */}
                                  <div className="flex items-center gap-1.5 shrink-0" title={assigneeName}>
                                    <Avatar className="h-5 w-5 border border-border bg-secondary">
                                      {profilePhoto && (
                                        <AvatarImage
                                          src={getProfilePhotoUrl(profilePhoto) || undefined}
                                          alt={assigneeName}
                                        />
                                      )}
                                      <AvatarFallback className="text-[8px] font-bold bg-primary/10 text-primary">
                                        {initials}
                                      </AvatarFallback>
                                    </Avatar>
                                    <span className="text-[11px] font-medium text-foreground max-w-[85px] truncate">
                                      {assigneeName}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>

                      {/* Bottom "+ Add a card" button */}
                      <button
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            project_name: projName,
                          }))
                          setIsCreateModalOpen(true)
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-xl transition-all border border-dashed border-border/60 hover:border-border shadow-2xs mt-1"
                      >
                        <span className="flex items-center gap-1.5">
                          <Plus className="w-3.5 h-3.5 text-primary" />
                          <span>Add a card</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-50 hover:opacity-100" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Secondary View 1: KANBAN LAYOUT (4 Columns: To Do, In Progress, In Review, Completed) */}
          {boardView === 'kanban' && (
            <div className="w-full overflow-x-auto pb-6 pt-2 custom-scrollbar">
              <div className="flex items-start gap-4 min-w-max">
                {COLUMNS.map((col) => {
                  const tasks = columnTasks[col.key] || []
                  const isOver = dragOverColumn === col.key

                  return (
                    <div
                      key={col.key}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (dragOverColumn !== col.key) {
                          setDragOverColumn(col.key)
                        }
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) {
                          setDragOverColumn(null)
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId
                        setDragOverColumn(null)
                        setDraggedTaskId(null)
                        if (taskId) {
                          handleDropTask(taskId, col.key)
                        }
                      }}
                      className={cn(
                        "flex flex-col min-w-[280px] w-[300px] max-w-[320px] shrink-0 bg-secondary/40 border rounded-lg p-3 transition-all duration-200",
                        isOver
                          ? "border-foreground/50 bg-accent/40 shadow-sm"
                          : "border-border/60 hover:border-border"
                      )}
                    >
                      {/* Column Header */}
                      <div className="flex items-center justify-between h-12 pb-3 mb-3 border-b border-border/40">
                        <div className="flex items-center gap-2.5">
                          <div className={cn("h-2 w-2 rounded-full", col.dotClass)} />
                          <h3 className="font-semibold text-[13px] uppercase tracking-wide text-foreground font-sans">
                            {col.title}
                          </h3>
                          <Badge
                            variant="outline"
                            className="text-[11px] px-1.5 py-0 border-border/60 bg-background/50 font-mono text-muted-foreground"
                          >
                            {tasks.length}
                          </Badge>
                        </div>

                        {col.key === 'To Do' && isAuthorizedManager && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({ ...prev, status: 'To Do' }))
                              setIsCreateModalOpen(true)
                            }}
                            className="text-muted-foreground hover:text-foreground hover:bg-secondary rounded p-1 transition-colors"
                            title="Add Task to To Do"
                            aria-label="Add Task to To Do"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Task List */}
                      <div className="flex-1 space-y-3 overflow-y-auto max-h-[calc(100vh-290px)] pr-0.5 custom-scrollbar">
                        {tasks.length === 0 ? (
                          <div className="p-4 text-center border border-dashed border-border/40 rounded-md flex flex-col items-center justify-center gap-2 bg-background/20 h-28">
                            <div className="h-6 w-6 rounded-full bg-secondary/50 flex items-center justify-center">
                              <MinusCircle className="w-3.5 h-3.5 text-muted-foreground" />
                            </div>
                            <div className="space-y-0.5">
                              <p className="text-[13px] font-medium text-muted-foreground">No tasks here</p>
                              {col.key === 'To Do' && isAuthorizedManager && (
                                <button
                                  onClick={() => {
                                    setFormData((prev) => ({ ...prev, status: 'To Do' }))
                                    setIsCreateModalOpen(true)
                                  }}
                                  className="text-xs text-primary hover:underline font-semibold"
                                >
                                  + Create a task
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          tasks.map((task) => {
                            const deadlineState = computeDeadlineState(task.due_date, task.status)
                            const isOverdue =
                              deadlineState === 'Overdue' && col.key !== 'Completed'
                            const isBeingDragged = draggedTaskId === task.id

                            const assigneeName = task.assigned_to_name || 'Unassigned'
                            const initials = (
                              assigneeName
                                .split(' ')
                                .map((w) => w[0])
                                .filter(Boolean)
                                .slice(0, 2)
                                .join('') || 'U'
                            ).toUpperCase()

                            const assignedEmployee = employees.find(
                              (e) => e.id === task.assigned_to_id
                            )
                            const profilePhoto = (assignedEmployee as any)?.profile_photo

                            return (
                              <div
                                key={task.id}
                                draggable={true}
                                onDragStart={(e) => handleDragStart(e, task.id)}
                                onDragEnd={handleDragEnd}
                                onClick={() => {
                                  setViewItem(task)
                                  setIsViewModalOpen(true)
                                }}
                                className={cn(
                                  "border border-border/70 bg-card rounded-xl px-3.5 py-2.5 sm:py-3 shadow-xs hover:shadow-sm hover:border-border hover:bg-accent/5 transition-all duration-200 cursor-pointer group flex flex-col justify-between gap-2.5 select-none",
                                  isBeingDragged && "opacity-40 border-dashed border-primary scale-[0.98]",
                                  isOverdue && "border-rose-500/40"
                                )}
                              >
                                {/* Header Row: Title on Left, Priority Badge on Right */}
                                <div className="flex items-center justify-between gap-2.5 min-w-0 w-full">
                                  <h4
                                    className="font-bold text-[14px] sm:text-[15px] text-foreground tracking-tight truncate min-w-0 flex-1 leading-snug group-hover:text-primary transition-colors"
                                    title={task.title}
                                  >
                                    {task.title}
                                  </h4>

                                  {/* Priority Badge with square-corner style matching Project Management TaskCard */}
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span
                                      className={cn(
                                        "text-[10px] sm:text-[11px] px-2 py-0.5 rounded-[3.5px] border uppercase tracking-wider font-bold leading-none inline-flex items-center justify-center",
                                        getPriorityVariant(task.priority)
                                      )}
                                    >
                                      {task.priority || 'MEDIUM'}
                                    </span>
                                    {isAuthorizedManager && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setItemToDelete(task)
                                        }}
                                        className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-all cursor-pointer"
                                        title="Delete Task"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Task Description Snippet */}
                                {(task.summary || task.body) && (
                                  <p className="text-[12px] text-muted-foreground line-clamp-2 leading-relaxed">
                                    {task.summary || task.body}
                                  </p>
                                )}

                                {/* Bottom Row: Metadata & Assignees */}
                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40 min-h-[24px]">
                                  {/* Dates: Start Date & Deadline */}
                                  <div className="flex items-center gap-2.5 text-xs font-medium shrink-0">
                                    {/* Start Date */}
                                    {task.start_date && (
                                      <span className="flex items-center gap-1 text-muted-foreground/80 text-[11px]">
                                        <Calendar className="h-3 w-3 shrink-0 opacity-70" />
                                        <span>{dayjs(task.start_date).format('MMM DD')}</span>
                                      </span>
                                    )}

                                    {/* Deadline */}
                                    {task.due_date && (
                                      <span
                                        className={cn(
                                          "flex items-center gap-1 text-[11px]",
                                          isOverdue
                                            ? "text-red-500 font-bold"
                                            : "text-muted-foreground"
                                        )}
                                      >
                                        {isOverdue ? (
                                          <span className="h-2 w-2 rounded-full bg-red-500 shrink-0 inline-block" />
                                        ) : (
                                          <Clock className="h-3 w-3 shrink-0 opacity-70" />
                                        )}
                                        <span>{dayjs(task.due_date).format('MMM DD')}</span>
                                      </span>
                                    )}
                                  </div>

                                  {/* Assignee Avatar Stack */}
                                  <div
                                    className="flex items-center gap-1.5 shrink-0 ml-auto"
                                    title={assigneeName}
                                  >
                                    <Avatar className="h-6 w-6 border-2 border-card bg-secondary text-[9px]">
                                      {profilePhoto && (
                                        <AvatarImage
                                          src={getProfilePhotoUrl(profilePhoto) || undefined}
                                          alt={assigneeName}
                                        />
                                      )}
                                      <AvatarFallback>{initials}</AvatarFallback>
                                    </Avatar>
                                    <span className="text-[11px] font-medium text-foreground max-w-[85px] truncate hidden sm:inline">
                                      {assigneeName.split(' ')[0]}
                                    </span>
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
              </div>
            </div>
          )}

          {/* Secondary View 2: GANTT CHART VIEW */}
          {boardView === 'gantt' && (
            <div className="space-y-4">
              <ContentGanttChart
                items={tasksToDisplay}
                employees={contentEmployees}
                onItemClick={(item) => {
                  setViewItem(item)
                  setIsViewModalOpen(true)
                }}
                onEditItem={(item) => setEditingItem(item)}
                onStatusChange={(itemId, status) => handleDropTask(itemId, getTaskColumn(status))}
                onReassignTask={handleReassignTask}
                onDateChange={handleDateChange}
              />
            </div>
          )}

          {/* Secondary View 3: CALENDAR VIEW */}
          {boardView === 'calendar' && (
            <div className="space-y-4">
              <ContentCalendarView
                items={tasksToDisplay}
                employees={contentEmployees}
                isAuthorizedManager={isAuthorizedManager}
                onItemClick={(item) => {
                  setViewItem(item)
                  setIsViewModalOpen(true)
                }}
                onStatusChange={(itemId, status) => handleDropTask(itemId, getTaskColumn(status))}
                onDateChange={handleDateChange}
                onAddTask={(targetDate?: string) => {
                  const selDate = targetDate || todayStr
                  setFormData((prev) => ({
                    ...prev,
                    project_name: selectedProjectFilter || prev.project_name || '',
                    start_date: selDate,
                    due_date: selDate,
                  }))
                  setIsCreateModalOpen(true)
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MAIN TAB: ALL PROJECTS VIEW                               */}
      {/* Total detail about all projects, deliverables, team       */}
      {/* progress, milestones, team allocations & employee work    */}
      {/* ========================================================= */}
      {activeTab === 'ongoing_projects' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* All Projects Header Strip */}
          <div className="p-4 bg-card border border-border rounded-2xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold text-foreground tracking-tight">
                  All Content Projects
                </h2>
                <Badge variant="outline" className="text-xs font-bold font-mono px-2 py-0.5 border-primary/30 bg-primary/10 text-primary">
                  {ongoingProjectsData.length} Projects
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                All content projects, deliverables progress, team allocation, and employee assignments. Click on any project to view employee work and details.
              </p>
            </div>

            <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('board')}
                className="h-9 px-3 text-xs font-semibold gap-1.5 rounded-xl cursor-pointer hover:bg-secondary/60"
              >
                <KanbanSquare className="w-4 h-4 shrink-0" />
                <span>Task Board</span>
              </Button>

              {isAuthorizedManager && (
                <Button
                  size="sm"
                  onClick={() => setIsCreateProjectModalOpen(true)}
                  className="h-9 px-3.5 text-xs font-semibold gap-1.5 shadow-xs bg-foreground text-background hover:bg-foreground/90 rounded-xl transition-all cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 shrink-0" />
                  <span>Create Project</span>
                </Button>
              )}
            </div>
          </div>

          {/* 4 Small Summary Metric Boxes */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Total Projects</span>
                <p className="text-xl font-bold font-mono text-foreground">{ongoingProjectsData.length}</p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 text-primary">
                <Briefcase className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Total Deliverables</span>
                <p className="text-xl font-bold font-mono text-foreground">
                  {ongoingProjectsData.reduce((acc, p) => acc + p.totalTasks, 0)}
                </p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 text-blue-700 dark:text-blue-400">
                <Layers className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Completed Tasks</span>
                <p className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                  {ongoingProjectsData.reduce((acc, p) => acc + p.completedTasks, 0)}
                </p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-card border border-border shadow-xs flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Overdue Alert</span>
                <p className={cn("text-xl font-bold font-mono", overdueCount > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground")}>
                  {overdueCount}
                </p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Projects Search & Status Filter Strip */}
          <div className="p-3 bg-card border border-border rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search projects by name, client, or team member..."
                value={allProjectsSearchQuery}
                onChange={(e) => setAllProjectsSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs bg-muted/30 border-border/80 shadow-xs rounded-xl"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 custom-scrollbar">
              {[
                { key: 'ALL', label: `All (${ongoingProjectsData.length})` },
                { key: 'IN_PROGRESS', label: 'In Progress' },
                { key: 'PLANNED', label: 'Planned' },
                { key: 'COMPLETED', label: 'Completed' },
              ].map((filter) => (
                <Button
                  key={filter.key}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAllProjectsStatusFilter(filter.key)}
                  className={cn(
                    'h-8 px-3 text-xs font-semibold rounded-xl cursor-pointer transition-all',
                    allProjectsStatusFilter === filter.key
                      ? 'glass-active'
                      : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                  )}
                >
                  {filter.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Projects Cards Grid */}
          {ongoingProjectsData.length === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-border/80 bg-card/50 space-y-3">
              <Briefcase className="w-10 h-10 text-muted-foreground mx-auto stroke-1" />
              <h3 className="text-sm font-semibold text-foreground">No content projects found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No content projects available. Create your first project to begin tracking deliverables.
              </p>
              {isAuthorizedManager && (
                <Button
                  size="sm"
                  onClick={() => setIsCreateProjectModalOpen(true)}
                  className="mt-2 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 mr-1.5" />
                  Create First Project
                </Button>
              )}
            </div>
          ) : filteredAllProjects.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-border/80 bg-card/50 space-y-3">
              <Search className="w-8 h-8 text-muted-foreground mx-auto" />
              <h3 className="text-sm font-semibold text-foreground">No projects match your filter</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Try adjusting your search keywords or status filter to see other projects.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAllProjectsSearchQuery('')
                  setAllProjectsStatusFilter('ALL')
                }}
                className="text-xs h-8 rounded-xl"
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAllProjects.map((proj) => (
                <Card
                  key={proj.id}
                  onClick={() => handleOpenProjectDetails(proj)}
                  className="rounded-2xl border border-border/80 bg-card/95 hover:border-primary/50 hover:shadow-md transition-all shadow-xs flex flex-col justify-between overflow-hidden cursor-pointer group"
                >
                  <div className="p-5 space-y-4">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 group-hover:scale-105 transition-transform">
                          <Briefcase className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-base text-foreground tracking-tight truncate group-hover:text-primary transition-colors" title={proj.name}>
                            {proj.name}
                          </h3>
                          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-muted-foreground">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{proj.clientName}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold px-2 py-0.5 uppercase tracking-wider",
                            getPriorityVariant(proj.priority)
                          )}
                        >
                          {proj.priority}
                        </Badge>
                      </div>
                    </div>

                    {/* Description */}
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {proj.description}
                    </p>

                    {/* Progress Bar & Deliverables Count */}
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-muted-foreground">Deliverables Completion</span>
                        <span className="font-mono text-foreground font-bold">{proj.progressPercent}%</span>
                      </div>
                      <Progress value={proj.progressPercent} className="h-2 rounded-full bg-muted" />

                      {/* 4 Mini Deliverable Pills */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 text-center select-none">
                        <div className="p-1.5 rounded-lg bg-muted/40 border border-border/50">
                          <span className="text-[10px] text-muted-foreground block font-medium">Total</span>
                          <span className="text-xs font-bold font-mono text-foreground">{proj.totalTasks}</span>
                        </div>
                        <div className="p-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
                          <span className="text-[10px] text-blue-700 dark:text-blue-400 block font-medium">Active</span>
                          <span className="text-xs font-bold font-mono text-blue-700 dark:text-blue-400">{proj.inProgressTasks}</span>
                        </div>
                        <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block font-medium">Done</span>
                          <span className="text-xs font-bold font-mono text-emerald-700 dark:text-emerald-400">{proj.completedTasks}</span>
                        </div>
                        <div
                          className={cn(
                            "p-1.5 rounded-lg border",
                            proj.overdueTasks > 0
                              ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400"
                              : "bg-muted/30 border-border/40 text-muted-foreground"
                          )}
                        >
                          <span className="text-[10px] block font-medium">Overdue</span>
                          <span className={cn("text-xs font-bold font-mono", proj.overdueTasks > 0 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground")}>
                            {proj.overdueTasks}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Target Deadline & Assigned Staff */}
                    <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{proj.deadline ? dayjs(proj.deadline).format('MMM D, YYYY') : 'Ongoing'}</span>
                      </div>

                      {/* Staff Avatars */}
                      {proj.assignees.length > 0 ? (
                        <div className="flex items-center -space-x-1.5 overflow-hidden" title={`Team: ${proj.assignees.map((a) => a.name).join(', ')}`}>
                          {proj.assignees.slice(0, 4).map((a) => (
                            <Avatar key={a.id} className="h-6 w-6 border-2 border-background ring-1 ring-border/80">
                              {a.profile_photo && <AvatarImage src={getProfilePhotoUrl(a.profile_photo) || undefined} />}
                              <AvatarFallback className="text-[9px] font-bold bg-secondary text-foreground">
                                {a.name.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                          ))}
                          {proj.assignees.length > 4 && (
                            <span className="h-6 w-6 rounded-full bg-muted border border-border flex items-center justify-center text-[9px] font-mono font-bold text-muted-foreground">
                              +{proj.assignees.length - 4}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground italic">No staff assigned</span>
                      )}
                    </div>
                  </div>

                  {/* Card Actions Footer */}
                  <div
                    className="p-3 bg-muted/20 border-t border-border/60 flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      size="sm"
                      onClick={() => handleOpenProjectDetails(proj)}
                      className="h-8 text-xs font-semibold gap-1.5 rounded-xl cursor-pointer bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 flex-1"
                      title="Click to view full employee assignments and work"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Employee Details ({proj.employeesData.length})</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedProjectFilter(proj.name)
                        setActiveTab('board')
                        setBoardView('employees')
                      }}
                      className="h-8 text-xs font-semibold gap-1.5 rounded-xl cursor-pointer hover:bg-secondary/60 shrink-0"
                      title="View deliverables for this project on the Task Board"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Board</span>
                    </Button>

                    {isAuthorizedManager && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            project_name: proj.name,
                          }))
                          setIsCreateModalOpen(true)
                        }}
                        className="h-8 text-xs font-semibold gap-1.5 rounded-xl cursor-pointer border-border/80 bg-card hover:bg-card hover:text-foreground shrink-0 shadow-none"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Task</span>
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'assignments' && (
        <div className="space-y-5">
          {/* Section Return Bar & View Switcher */}
          <div className="flex items-center justify-between pb-1 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('board')}
                className="text-xs font-semibold gap-1.5 border-border/80 bg-card hover:bg-secondary/50 text-foreground h-9 px-3 rounded-xl shadow-xs cursor-pointer"
              >
                <KanbanSquare className="w-3.5 h-3.5 text-foreground" />
                <span>← Back to Task Board</span>
              </Button>
              <Button
                onClick={() => setActiveTab('deadlines')}
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs font-semibold gap-1.5 border-border/80 bg-card text-foreground hover:bg-secondary/50 rounded-xl cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Deadlines</span>
                {overdueCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                    {overdueCount}
                  </span>
                )}
              </Button>
              {isAuthorizedManager && (
                <Button
                  onClick={() => setIsCreateModalOpen(true)}
                  size="sm"
                  className="h-9 px-3 text-xs font-semibold gap-1.5 bg-foreground text-background hover:bg-foreground/90 rounded-xl cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Task</span>
                </Button>
              )}
            </div>

            {/* View Switcher: Table View vs Team Workload Grid */}
            <div className="flex items-center bg-card p-0.5 rounded-lg border border-border/80 h-9 shrink-0 shadow-xs">
              <button
                type="button"
                onClick={() => setAdViewMode('table')}
                className={cn(
                  "px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                  adViewMode === 'table' ? "bg-secondary text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                )}
              >
                Deliverables Table
              </button>
              <button
                type="button"
                onClick={() => setAdViewMode('workload')}
                className={cn(
                  "px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                  adViewMode === 'workload' ? "bg-secondary text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                )}
              >
                Staff Workload
              </button>
            </div>
          </div>
          {/* Top KPI Summary Strip for Assignments */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-card border border-border shadow-xs">
              <span className="text-xs text-indigo-700 dark:text-indigo-400 font-semibold flex items-center justify-between">
                <span>Content Staff</span>
                <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
              </span>
              <p className="text-2xl font-bold text-foreground mt-1">{contentEmployees.length}</p>
              <span className="text-[10px] text-muted-foreground">Active department members</span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border shadow-xs">
              <span className="text-xs text-primary font-semibold flex items-center justify-between">
                <span>Assigned Tasks</span>
                <UserCheck className="w-4 h-4 text-primary" />
              </span>
              <p className="text-2xl font-bold text-primary mt-1">
                {contentTasks.filter((t) => t.assigned_to_id).length}
              </p>
              <span className="text-[10px] text-muted-foreground">Deliverables in progress</span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border shadow-xs">
              <span className="text-xs text-amber-700 dark:text-amber-400 font-semibold flex items-center justify-between">
                <span>Unassigned Backlog</span>
                <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              </span>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">{unassignedCount}</p>
              <span className="text-[10px] text-muted-foreground">Awaiting team allocation</span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border shadow-xs">
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center justify-between">
                <span>Completed Tasks</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              </span>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {contentTasks.filter((t) => getTaskColumn(t.status) === 'Completed').length}
              </p>
              <span className="text-[10px] text-muted-foreground">Finished deliverables</span>
            </div>
          </div>



          {/* VIEW MODE 1: DELIVERABLES ASSIGNMENT TABLE */}
          {adViewMode === 'table' && (
            <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Task Deliverable</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Assigned Content Staff</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Assignment Date</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Content Type</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Priority</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Status</TableHead>
                      <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAssignmentsDeadlines.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                          No deliverables found matching your filter criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedAssignments.map((task) => {
                        return (
                          <TableRow
                            key={task.id}
                            className="hover:bg-muted/40 transition-colors group border-b border-border"
                          >
                            {/* Task Name & Description */}
                            <TableCell className="py-3 px-3.5 max-w-[260px]">
                              <div className="space-y-0.5">
                                <span
                                  className="font-bold text-foreground hover:text-primary transition-colors cursor-pointer block truncate"
                                  onClick={() => {
                                    setViewItem(task)
                                    setIsViewModalOpen(true)
                                  }}
                                  title={task.title}
                                >
                                  {task.title}
                                </span>
                                <span className="text-[11px] text-muted-foreground line-clamp-1">
                                  {task.summary || task.body || 'No description'}
                                </span>
                              </div>
                            </TableCell>

                            {/* Assigned Content Employee with In-place Reassign Dropdown */}
                            <TableCell className="py-3 px-3.5 min-w-[210px]">
                              <ContentEmployeeSelect
                                employees={contentEmployees}
                                value={task.assigned_to_id}
                                onChange={(emp) => handleReassignTask(task.id, emp ? emp.id : '')}
                                disabled={!isAuthorizedManager}
                                placeholder="Unassigned"
                                className="h-8 max-w-[200px]"
                              />
                            </TableCell>

                            {/* Assignment / Creation Date */}
                            <TableCell className="py-3 px-3.5 text-muted-foreground font-mono text-[11px] whitespace-nowrap">
                              {dayjs(task.created_at).format('DD MMM YYYY')}
                            </TableCell>

                            {/* Content Type */}
                            <TableCell className="py-3 px-3.5">
                              <Badge variant="outline" className="text-[10px] border-border/80 bg-background/50">
                                {task.content_type || 'Content'}
                              </Badge>
                            </TableCell>

                            {/* Priority */}
                            <TableCell className="py-3 px-3.5">
                              <span
                                className={cn(
                                  "text-[10px] px-2 py-0.5 rounded-[3.5px] border uppercase tracking-wider font-bold inline-block",
                                  getPriorityVariant(task.priority)
                                )}
                              >
                                {task.priority || 'MEDIUM'}
                              </span>
                            </TableCell>

                            {/* Task Status */}
                            <TableCell className="py-3 px-3.5">
                              <Badge variant="outline" className="text-[10px] font-mono border-border/80 bg-background/50">
                                {task.status}
                              </Badge>
                            </TableCell>

                            {/* Actions */}
                            <TableCell className="py-3 px-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingItem(task)}
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-secondary/50 rounded-md transition-colors"
                                  title="Edit Task Details"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </Button>
                                {isAuthorizedManager && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setItemToDelete(task)}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                                    title="Delete Task"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </CardContent>

              {/* Common Pagination */}
              <Pagination
                currentPage={adTablePage}
                totalPages={totalAdPages}
                totalItems={filteredAssignmentsDeadlines.length}
                itemsPerPage={pageSize}
                onPageChange={setAdTablePage}
                itemLabel="deliverables"
              />
            </Card>
          )}

          {/* VIEW MODE 2: EMPLOYEE-WISE WORKLOAD & ASSIGNMENTS GRID */}
          {adViewMode === 'workload' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {employeeWorkloadList.map((member) => {
                const capacityPercent = Math.min(100, Math.round((member.tasks.length / 8) * 100))

                return (
                  <Card key={member.id} className="bg-card border-border shadow-xs flex flex-col justify-between">
                    <CardHeader className="p-4 pb-3 border-b border-border">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <Avatar className="h-8 w-8 border border-border bg-secondary text-xs">
                            {member.profile_photo && (
                              <AvatarImage
                                src={getProfilePhotoUrl(member.profile_photo) || undefined}
                                alt={member.name}
                              />
                            )}
                            <AvatarFallback>{member.name.charAt(0)}</AvatarFallback>
                          </Avatar>
                          <div>
                            <CardTitle className="text-sm font-bold text-foreground">{member.name}</CardTitle>
                            <span className="text-[11px] text-muted-foreground">{member.role}</span>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono border-border">
                          {member.tasks.length} Tasks
                        </Badge>
                      </div>

                      {/* Workload Capacity Bar */}
                      <div className="pt-2 space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                          <span>Workload Capacity</span>
                          <span className="font-bold text-foreground">{capacityPercent}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              capacityPercent >= 90
                                ? "bg-rose-500"
                                : capacityPercent >= 60
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            )}
                            style={{ width: `${capacityPercent}%` }}
                          />
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="p-4 space-y-2.5 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Assigned Deliverables ({member.tasks.length})
                      </p>

                      {member.tasks.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic py-4 text-center">
                          No deliverables assigned currently.
                        </p>
                      ) : (
                        member.tasks.slice(0, 4).map((task) => (
                          <div
                            key={task.id}
                            className="p-2.5 rounded-lg bg-muted/20 border border-border flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-foreground truncate block">{task.title}</span>
                              <span className="text-[10px] text-muted-foreground">
                                Due: {task.due_date ? dayjs(task.due_date).format('DD MMM') : 'Flexible'}
                              </span>
                            </div>

                            {/* In-place Reassign Dropdown (Content Staff Only) */}
                            <Select
                              value={member.id}
                              onValueChange={(val) => {
                                if (val) handleReassignTask(task.id, val)
                              }}
                            >
                              <SelectTrigger
                                className="h-6 text-[10px] bg-muted border border-border rounded px-1.5 text-muted-foreground hover:text-foreground outline-none cursor-pointer max-w-[100px] truncate"
                                title="Reassign to another staff member"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={member.id}>{member.name.split(' ')[0]}</SelectItem>
                                {contentEmployees
                                  .filter((e) => e.id !== member.id)
                                  .map((e) => (
                                    <SelectItem key={e.id} value={e.id}>
                                      &rarr; {e.name?.split(' ')[0] || 'Staff'}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MAIN TAB 3: DEADLINES (SCHEDULE & TIMELINE MANAGEMENT)    */}
      {/* ========================================================= */}
      {activeTab === 'deadlines' && (
        <div className="space-y-5">
          {/* Section Return Bar */}
          <div className="flex items-center justify-between pb-1 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('board')}
                className="text-xs font-semibold gap-1.5 border-border/80 bg-card hover:bg-secondary/50 text-foreground h-9 px-3 rounded-xl shadow-xs cursor-pointer"
              >
                <KanbanSquare className="w-3.5 h-3.5 text-foreground" />
                <span>← Back to Task Board</span>
              </Button>
              <Button
                onClick={() => setActiveTab('assignments')}
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs font-semibold gap-1.5 border-border/80 bg-card text-foreground hover:bg-secondary/50 rounded-xl cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Assignments</span>
              </Button>
              {isAuthorizedManager && (
                <Button
                  onClick={() => setIsCreateModalOpen(true)}
                  size="sm"
                  className="h-9 px-3 text-xs font-semibold gap-1.5 bg-foreground text-background hover:bg-foreground/90 rounded-xl cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Task</span>
                </Button>
              )}
            </div>
          </div>

          {/* DEADLINES TABLE */}
          <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Task Deliverable</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Assigned Employee</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Start Date</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Deadline & Category</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Priority</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground">Status</TableHead>
                    <TableHead className="py-3 px-3.5 text-xs font-semibold text-muted-foreground text-right">Quick Reschedule</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAssignmentsDeadlines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                        No deliverables found matching your filter criteria.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedDeadlines.map((task) => {
                      const deadlineCat = computeDeadlineCategory(task.due_date, task.status)
                      const matchingEmp = contentEmployees.find(
                        (e) =>
                          e.id === task.assigned_to_id ||
                          (e.name &&
                            task.assigned_to_name &&
                            e.name.toLowerCase() === task.assigned_to_name.toLowerCase())
                      )
                      const currentEmpId = matchingEmp ? matchingEmp.id : task.assigned_to_id || ''

                      return (
                        <TableRow
                          key={task.id}
                          className="hover:bg-muted/40 transition-colors group border-b border-border"
                        >
                          {/* Task Name & Description */}
                          <TableCell className="py-3 px-3.5 max-w-[260px]">
                            <div className="space-y-0.5">
                              <span
                                className="font-bold text-foreground hover:text-primary transition-colors cursor-pointer block truncate"
                                onClick={() => {
                                  setViewItem(task)
                                  setIsViewModalOpen(true)
                                }}
                                title={task.title}
                              >
                                {task.title}
                              </span>
                              <span className="text-[11px] text-muted-foreground line-clamp-1">
                                {task.summary || task.body || 'No description'}
                              </span>
                            </div>
                          </TableCell>

                          {/* Assigned Employee with In-place Reassignment */}
                          <TableCell className="py-3 px-3.5 min-w-[210px]">
                            <ContentEmployeeSelect
                              employees={contentEmployees}
                              value={task.assigned_to_id}
                              onChange={(emp) => handleReassignTask(task.id, emp ? emp.id : '')}
                              disabled={!isAuthorizedManager}
                              placeholder="Unassigned"
                              className="h-8 max-w-[200px]"
                            />
                          </TableCell>

                          {/* Start Date */}
                          <TableCell className="py-3 px-3.5 text-foreground font-mono text-[11px] whitespace-nowrap">
                            {task.start_date ? dayjs(task.start_date.slice(0, 10)).format('DD MMM YYYY') : '-'}
                          </TableCell>

                          {/* Due Date / Deadline with Accurate Category Badge */}
                          <TableCell className="py-3 px-3.5">
                            <div className="flex items-center gap-2 font-mono text-[11px] flex-wrap">
                              <span className="text-foreground whitespace-nowrap">
                                {task.due_date ? dayjs(task.due_date.slice(0, 10)).format('DD MMM YYYY') : 'No Deadline'}
                              </span>
                              {deadlineCat === 'Overdue' && (
                                <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30 text-[10px] px-1.5 py-0 font-sans flex items-center gap-1">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>Overdue</span>
                                </Badge>
                              )}
                              {deadlineCat === 'Due Today' && (
                                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[10px] px-1.5 py-0 font-sans flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5" />
                                  <span>Due Today</span>
                                </Badge>
                              )}
                              {deadlineCat === 'Due This Week' && (
                                <Badge className="bg-primary/15 text-primary border-primary/30 text-[10px] px-1.5 py-0 font-sans flex items-center gap-1">
                                  <Calendar className="w-2.5 h-2.5" />
                                  <span>Due This Week</span>
                                </Badge>
                              )}
                              {deadlineCat === 'Upcoming' && (
                                <Badge variant="outline" className="text-muted-foreground border-border/80 bg-background/50 text-[10px] px-1.5 py-0 font-sans">
                                  Upcoming
                                </Badge>
                              )}
                              {deadlineCat === 'Completed' && (
                                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] px-1.5 py-0 font-sans flex items-center gap-1">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  <span>Completed</span>
                                </Badge>
                              )}
                              {deadlineCat === 'No Deadline' && (
                                <Badge variant="outline" className="text-muted-foreground/60 border-border/60 bg-background/50 text-[10px] px-1.5 py-0 font-sans">
                                  No Deadline
                                </Badge>
                              )}
                            </div>
                          </TableCell>

                          {/* Priority */}
                          <TableCell className="py-3 px-3.5">
                            <span
                              className={cn(
                                "text-[10px] px-2 py-0.5 rounded-[3.5px] border uppercase tracking-wider font-bold inline-block",
                                getPriorityVariant(task.priority)
                              )}
                            >
                              {task.priority || 'MEDIUM'}
                            </span>
                          </TableCell>

                          {/* Task Status */}
                          <TableCell className="py-3 px-3.5">
                            <Badge variant="outline" className="text-[10px] font-mono border-border/80 bg-background/50">
                              {task.status}
                            </Badge>
                          </TableCell>

                          {/* Quick Actions (Extend Deadline / Edit) */}
                          <TableCell className="py-3 px-3.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleExtendDeadline(task.id, 3)}
                                className="h-7 text-[10px] px-2 rounded-md border-border/80 bg-card hover:bg-secondary/50 text-foreground shadow-xs"
                                title="Extend deadline by 3 days"
                              >
                                +3d
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleExtendDeadline(task.id, 7)}
                                className="h-7 text-[10px] px-2 rounded-md border-border/80 bg-card hover:bg-secondary/50 text-foreground shadow-xs"
                                title="Extend deadline by 1 week"
                              >
                                +1w
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingItem(task)}
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-secondary/50 rounded-md transition-colors"
                                title="Edit Task Details"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              {isAuthorizedManager && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setItemToDelete(task)}
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                                  title="Delete Task"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>

            {/* Common Pagination */}
            <Pagination
              currentPage={deadlinesTablePage}
              totalPages={totalDeadlinesPages}
              totalItems={filteredAssignmentsDeadlines.length}
              itemsPerPage={pageSize}
              onPageChange={setDeadlinesTablePage}
              itemLabel="deadlines"
            />
          </Card>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: CREATE CONTENT PROJECT                             */}
      {/* Reusable Dialog component with Client, Priority, Deadline */}
      {/* ========================================================= */}
      <Dialog open={isCreateProjectModalOpen} onOpenChange={setIsCreateProjectModalOpen}>
        <DialogContent className="max-w-3xl sm:max-w-4xl p-0 overflow-hidden rounded-2xl bg-card border border-border text-foreground shadow-2xl">
          <DialogHeader className="p-5 pb-4 border-b border-border/60">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground tracking-tight">
                  Create Content Project
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Launch a new content operations campaign or deliverable project.
                </p>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleCreateProject} className="p-6 space-y-5">
            {/* Horizontal 2-Column Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Left Column: Project Identity & Timeline */}
              <div className="space-y-4">
                {/* Project Name */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1">
                    Project Name <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    required
                    placeholder="e.g., Maleehouse Summer Campaign, Constrotrait SEO"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    className="h-10 text-xs bg-muted/40 border border-border rounded-xl"
                  />
                </div>

                {/* Client Selection */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1">
                    Client / Account <span className="text-rose-500">*</span>
                  </Label>
                  <Select
                    value={newProjectClientId || (clients[0]?.id || 'internal-content')}
                    onValueChange={(val) => setNewProjectClientId(val || '')}
                  >
                    <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted/40 border border-border text-xs text-foreground font-medium">
                      <SelectValue placeholder="Select Client..." />
                    </SelectTrigger>
                    <SelectContent>
                      {clients.length > 0 ? (
                        clients.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="internal-content">Internal / Direct Client</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                {/* Priority & Deadline Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Priority */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Priority</Label>
                    <Select
                      value={newProjectPriority}
                      onValueChange={(val) => setNewProjectPriority((val || 'MEDIUM') as ProjectPriority)}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted/40 border border-border text-xs text-foreground font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="LOW">Low</SelectItem>
                        <SelectItem value="MEDIUM">Medium</SelectItem>
                        <SelectItem value="HIGH">High</SelectItem>
                        <SelectItem value="URGENT">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Target Deadline */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Target Deadline</Label>
                    <Input
                      type="date"
                      value={newProjectDeadline}
                      onChange={(e) => setNewProjectDeadline(e.target.value)}
                      className="h-10 text-xs bg-muted/40 border border-border rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Scope & Objectives */}
              <div className="flex flex-col space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Scope & Content Objectives</Label>
                <Textarea
                  placeholder="Outline key deliverables, marketing channels, tone, and production requirements..."
                  value={newProjectDescription}
                  onChange={(e) => setNewProjectDescription(e.target.value)}
                  className="flex-1 min-h-[140px] text-xs bg-muted/40 border border-border rounded-xl resize-none p-3"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-border/60 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateProjectModalOpen(false)}
                className="h-9 px-4 text-xs font-semibold rounded-xl cursor-pointer hover:bg-card hover:text-foreground"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isCreatingProject}
                size="sm"
                className="h-9 px-4 text-xs font-semibold bg-foreground text-background hover:bg-foreground hover:text-background rounded-xl cursor-pointer"
              >
                {isCreatingProject ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Creating Project...
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                    Create Project
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* CREATE TASK MODAL (SINGLE SOURCE FOR TASK CREATION)       */}
      {/* Triggered via PageHeader Create Task button & To Do '+'   */}
      {/* ========================================================= */}
      <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
        <DialogContent className="!max-w-4xl sm:!max-w-5xl p-0 overflow-hidden bg-card border-border flex flex-col max-h-[90vh]">
          <DialogHeader className="p-5 border-b border-border bg-muted/40 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-emerald-500" />
              <DialogTitle className="text-base font-bold text-foreground">Create Content Task</DialogTitle>
            </div>
          </DialogHeader>

          <form onSubmit={handleCreateTask} className="p-6 space-y-5 overflow-y-auto flex-1">
            {/* Horizontal 2-Column Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: Task Deliverables & Content Details */}
              <div className="space-y-4">
                {/* Task Title */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Task Title <span className="text-rose-500">*</span></span>
                    <span className="text-[11px] text-muted-foreground font-normal">Actionable deliverable name</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g., Weekly Product Announcement Newsletter"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="bg-muted border-border text-sm h-10 font-medium rounded-xl focus-visible:bg-background transition-colors"
                  />
                </div>

                {/* Task Description */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Task Description <span className="text-rose-500">*</span></span>
                    <span className="text-[11px] text-muted-foreground font-normal">Summary of deliverable</span>
                  </Label>
                  <Textarea
                    required
                    rows={3}
                    placeholder="Outline the main purpose, goals, target audience, and key highlights of this task..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full rounded-xl bg-muted border border-border text-xs text-foreground resize-y focus-visible:bg-background transition-colors"
                  />
                </div>

                {/* Task Instructions */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Task Instructions & Guidelines (Optional)</span>
                    <span className="text-[11px] text-muted-foreground font-normal">Tone, word count, or checklist</span>
                  </Label>
                  <Textarea
                    rows={3}
                    placeholder="Provide detailed instructions, references, or specific rules for this task..."
                    value={formData.instructions}
                    onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
                    className="w-full rounded-xl bg-muted border border-border text-xs text-foreground resize-y focus-visible:bg-background transition-colors"
                  />
                </div>

                {/* Reference Attachment (Optional) */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-primary" />
                    <span>Reference Attachment (Optional)</span>
                  </Label>
                  <div className="p-3 rounded-xl border border-dashed border-border bg-muted/40 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="space-y-0.5 text-center sm:text-left min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate">
                        {attachmentFile ? attachmentFile.name : formData.reference_attachment || 'Upload document or brief'}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Attach project brief, brand asset, or reference docs (PDF, Word, Image)
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Label className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors flex items-center gap-1.5">
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{attachmentFile ? 'Replace File' : 'Choose File'}</span>
                        <input
                          type="file"
                          accept={UPLOAD_PROFILES.CONTENT_MEDIA.acceptAttribute}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) {
                              const check = validateClientFile(file, { profile: 'CONTENT_MEDIA' })
                              if (!check.valid) {
                                toast({ title: 'Invalid File', description: check.error, variant: 'destructive' })
                                e.target.value = ''
                                return
                              }
                              setAttachmentFile(file)
                              setFormData({ ...formData, reference_attachment: file.name })
                            }
                          }}
                        />
                      </Label>
                      {attachmentFile && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setAttachmentFile(null)
                            setFormData({ ...formData, reference_attachment: '' })
                          }}
                          className="h-7 w-7 p-0 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Project, Workflow & Scheduling */}
              <div className="space-y-4">
                {/* Project */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <FolderKanban className="w-3.5 h-3.5 text-primary" />
                    <span>Project</span>
                  </Label>
                  <Select
                    value={formData.project_name || 'NONE'}
                    onValueChange={(val) => setFormData({ ...formData, project_name: !val || val === 'NONE' ? '' : val })}
                  >
                    <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                      <SelectValue placeholder="Select Project..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">No Project</SelectItem>
                      {projectColumns.map((proj) => (
                        <SelectItem key={proj} value={proj}>
                          {proj}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Assign Employee & Content Type */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-primary" />
                      <span>Assign Employee</span>
                    </Label>
                    <ContentEmployeeSelect
                      employees={contentEmployees}
                      value={formData.assigned_to_id}
                      onChange={(emp) => setFormData({ ...formData, assigned_to_id: emp ? emp.id : '' })}
                      placeholder="Select Content Employee..."
                      className="h-10 bg-muted border-border"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Content Type</Label>
                    <Select
                      value={formData.content_type}
                      onValueChange={(val) => setFormData({ ...formData, content_type: val || '' })}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {contentTypeOptions.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Priority & Task Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Priority</Label>
                    <Select
                      value={formData.priority}
                      onValueChange={(val) => setFormData({ ...formData, priority: val as ContentPriority })}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Low">Low</SelectItem>
                        <SelectItem value="Medium">Medium</SelectItem>
                        <SelectItem value="High">High</SelectItem>
                        <SelectItem value="Urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Task Status</Label>
                    <Select
                      value={formData.status}
                      onValueChange={(val) => setFormData({ ...formData, status: val as ContentStatus })}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="To Do">To Do</SelectItem>
                        <SelectItem value="In Progress">In Progress</SelectItem>
                        <SelectItem value="In Review">In Review</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Start Date & Due Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Start Date</Label>
                    <DatePicker
                      value={formData.start_date}
                      onChange={(val) => setFormData({ ...formData, start_date: val })}
                      displayFormat="DD MMM YYYY"
                      placeholder="Start date"
                      isClearable
                      className="h-10 bg-muted border-border text-xs rounded-xl"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Due Date / Deadline</Label>
                    <DatePicker
                      value={formData.due_date}
                      onChange={(val) => setFormData({ ...formData, due_date: val })}
                      placeholder="Deadline date"
                      isClearable
                      className="h-10 bg-muted border-border text-xs rounded-xl"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Form Action Buttons: Submit Task & Cancel */}
            <div className="pt-4 border-t border-border/80 flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateModalOpen(false)}
                disabled={isSubmitting}
                className="border-border/80 bg-card hover:bg-card hover:text-foreground text-foreground text-xs h-10 px-4 rounded-md shadow-xs cursor-pointer"
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-foreground text-background hover:bg-foreground hover:text-background text-xs font-semibold h-10 px-5 gap-2 rounded-md shadow-xs cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Creating Task...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Submit Task</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* EDIT TASK MODAL (EDIT DETAILS, ASSIGNMENT & DEADLINE)     */}
      {/* ========================================================= */}
      <Dialog open={!!editingItem} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="!max-w-4xl sm:!max-w-5xl p-0 overflow-hidden bg-card border-border flex flex-col max-h-[90vh]">
          <DialogHeader className="p-5 border-b border-border bg-muted/40 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <Edit className="w-5 h-5 text-primary" />
              <DialogTitle className="text-base font-bold text-foreground">Edit Task Details</DialogTitle>
            </div>
          </DialogHeader>

          {editingItem && (
            <form onSubmit={handleSaveEditedTask} className="p-6 space-y-5 overflow-y-auto flex-1">
              {/* Horizontal 2-Column Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Left Column: Details */}
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Title</Label>
                    <Input
                      required
                      value={editingItem.title}
                      onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                      className="bg-muted border-border text-sm h-10 font-medium rounded-xl focus-visible:bg-background transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Description</Label>
                    <Textarea
                      rows={3}
                      value={editingItem.summary || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, summary: e.target.value })}
                      className="w-full rounded-xl bg-muted border border-border text-xs text-foreground focus-visible:bg-background transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Instructions</Label>
                    <Textarea
                      rows={3}
                      value={editingItem.instructions || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, instructions: e.target.value })}
                      className="w-full rounded-xl bg-muted border border-border text-xs text-foreground focus-visible:bg-background transition-colors"
                    />
                  </div>
                </div>

                {/* Right Column: Project, Assignment & Schedule */}
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <FolderKanban className="w-3.5 h-3.5 text-primary" />
                      <span>Project</span>
                    </Label>
                    <Select
                      value={editingItem.project_name || 'NONE'}
                      onValueChange={(val) => setEditingItem({ ...editingItem, project_name: !val || val === 'NONE' ? null : val })}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                        <SelectValue placeholder="Select Project..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">No Project</SelectItem>
                        {projectColumns.map((proj) => (
                          <SelectItem key={proj} value={proj}>
                            {proj}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">Assign Employee</Label>
                      <ContentEmployeeSelect
                        employees={contentEmployees}
                        value={editingItem.assigned_to_id}
                        onChange={(emp) =>
                          setEditingItem({
                            ...editingItem,
                            assigned_to_id: emp ? emp.id : null,
                            assigned_to_name: emp ? (emp.name || (emp as any).employee_name || null) : null,
                            assigned_to_employee_id: emp?.employee_id || null,
                          })
                        }
                        placeholder="Select Content Employee..."
                        className="h-10 bg-muted border-border"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">Priority</Label>
                      <Select
                        value={editingItem.priority || 'Medium'}
                        onValueChange={(val) => setEditingItem({ ...editingItem, priority: val as ContentPriority })}
                      >
                        <SelectTrigger className="w-full h-10 px-3 rounded-xl bg-muted border border-border text-xs text-foreground font-medium">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Low">Low</SelectItem>
                          <SelectItem value="Medium">Medium</SelectItem>
                          <SelectItem value="High">High</SelectItem>
                          <SelectItem value="Urgent">Urgent</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">Start Date</Label>
                      <DatePicker
                        value={editingItem.start_date}
                        onChange={(val) => setEditingItem({ ...editingItem, start_date: val })}
                        displayFormat="DD MMM YYYY"
                        placeholder="Start date"
                        isClearable
                        className="h-10 bg-muted border-border text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">Due Date / Deadline</Label>
                      <DatePicker
                        value={editingItem.due_date}
                        onChange={(val) => setEditingItem({ ...editingItem, due_date: val })}
                        placeholder="Deadline date"
                        isClearable
                        className="h-10 bg-muted border-border text-xs rounded-xl"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-border/80 flex items-center justify-between">
                {isAuthorizedManager && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setItemToDelete(editingItem)
                      setEditingItem(null)
                    }}
                    className="bg-destructive/15 text-destructive hover:bg-destructive/25 border border-destructive/30 text-xs gap-1.5 rounded-md px-3 h-9"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </Button>
                )}

                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingItem(null)}
                    className="border-border/80 bg-card hover:bg-card hover:text-foreground text-foreground text-xs rounded-md px-3.5 h-9 cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    size="sm"
                    className="bg-foreground text-background hover:bg-foreground hover:text-background text-xs font-semibold rounded-md px-4 h-9 shadow-xs cursor-pointer"
                  >
                    {isSubmitting ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Task View Details Modal */}
      <ViewContentModal
        item={viewItem}
        isOpen={isViewModalOpen}
        onClose={() => {
          setIsViewModalOpen(false)
          setViewItem(null)
        }}
        onEdit={(item) => setEditingItem(item)}
        onDelete={(item) => {
          setIsViewModalOpen(false)
          setItemToDelete(item)
        }}
        onStatusChange={(itemId, status) => handleDropTask(itemId, getTaskColumn(status))}
        user={user}
      />

      {/* Project Employee Details & Work Modal */}
      <ProjectEmployeeDetailModal
        isOpen={isProjectDetailModalOpen}
        onClose={() => {
          setIsProjectDetailModalOpen(false)
          setSelectedProjectForDetails(null)
        }}
        project={selectedProjectForDetails}
        allEmployees={employees}
        onViewTask={(task) => {
          setViewItem(task)
          setIsViewModalOpen(true)
        }}
        onEditTask={(task) => {
          setEditingItem(task)
        }}
        onAddTask={(projectName, employeeId) => {
          setFormData((prev) => ({
            ...prev,
            project_name: projectName,
            assigned_to_id: employeeId || prev.assigned_to_id,
          }))
          setIsCreateModalOpen(true)
        }}
        onViewOnBoard={(projectName) => {
          setSelectedProjectFilter(projectName)
          setActiveTab('board')
          setBoardView('projects')
        }}
        isAuthorizedManager={isAuthorizedManager}
      />

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <ConfirmModal
          open={true}
          onOpenChange={(open) => {
            if (!open) setItemToDelete(null)
          }}
          title="Delete Content Task"
          description={`Are you sure you want to permanently delete "${itemToDelete.title}"? This action cannot be undone.`}
          confirmText="Delete Task"
          variant="destructive"
          onConfirm={handleDeleteTask}
        />
      )}
    </div>
  )
}
