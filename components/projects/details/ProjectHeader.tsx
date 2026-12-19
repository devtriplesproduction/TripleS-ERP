'use client'

import Link from 'next/link'
import { Project, Task, ProjectTeamMemberStats } from '@/types/project-management'
import { Button } from '@/components/ui/button'
import { ChevronLeft, Plus } from 'lucide-react'
import { Dropdown, type DropdownOption } from '@/components/ui/Dropdown'

interface ProjectHeaderProps {
  project: Project
  tasks?: Task[]
  teamStats?: ProjectTeamMemberStats[]
  totalOperationalHours: number
  activeTab?: string
  onTabChange?: (tab: string) => void
  canEdit?: boolean
  canManageTasks?: boolean
  canDelete?: boolean
  canViewBudget?: boolean
  onEdit?: () => void
  onAddTask?: () => void
  onDelete?: () => void
}

export const PROJECT_TAB_OPTIONS: DropdownOption[] = [
  { label: 'Overview', value: 'overview' },
  { label: 'List', value: 'list' },
  { label: 'Task Board', value: 'kanban' },
  { label: 'Team', value: 'team' },
  { label: 'Finance', value: 'finance' },
  { label: 'Files', value: 'files' },
  { label: 'Tickets', value: 'tickets' },
  { label: 'Activity', value: 'activity' },
]

export function ProjectHeader({
  project,
  tasks = [],
  teamStats = [],
  totalOperationalHours,
  activeTab = 'overview',
  onTabChange,
  canEdit,
  canManageTasks,
  canDelete = true, // Default to true or determine by permissions
  canViewBudget = false,
  onEdit,
  onAddTask,
  onDelete,
}: ProjectHeaderProps) {
  const tabOptions = canViewBudget
    ? PROJECT_TAB_OPTIONS
    : PROJECT_TAB_OPTIONS.filter((opt) => opt.value !== 'finance')
  const normalizedTab = activeTab === 'timeline' ? 'kanban' : (activeTab || 'overview')
  const currentTab = !canViewBudget && normalizedTab === 'finance' ? 'overview' : normalizedTab

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-card text-foreground rounded-2xl p-3 sm:p-3.5 border border-border/80 shadow-xs">
      
      {/* Left: Back & Project Title with expanded space */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Link 
          href="/projects" 
          className="flex items-center justify-center h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full border border-border bg-secondary/50 hover:bg-secondary text-foreground transition-colors shadow-xs"
          title="Back to Projects"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="flex flex-col min-w-0 flex-1 pr-2">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate font-sans">
            {project.name}
          </h1>
          <p className="text-[10px] font-bold tracking-[0.08em] text-muted-foreground uppercase truncate mt-0.5">
            {project.project_id_display} <span className="mx-1 opacity-50">•</span> {project.client_name || 'NO CLIENT'}
          </p>
        </div>
      </div>

      {/* Mobile Horizontal Scrollable Tab Strip (< 640px) */}
      <div className="sm:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full pb-0.5">
        {tabOptions.map((tab) => {
          const isActive = currentTab === tab.value
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => onTabChange?.(tab.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary/60 text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Center: Tabs Dropdown (Desktop/Tablet >= 640px) */}
      <div className="hidden sm:flex shrink-0 items-center">
        <Dropdown
          value={currentTab}
          onChange={(val) => onTabChange?.(val)}
          options={tabOptions}
          className="w-36 sm:w-44 space-y-0 shrink-0"
          buttonClassName="!h-9 sm:!h-10 !text-xs sm:!text-[13px] font-semibold glass text-foreground rounded-lg cursor-pointer"
        />
      </div>

      {/* Right: Actions (+ New Task) */}
      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
        {canManageTasks && onAddTask && (
          <Button 
            onClick={onAddTask} 
            className="h-9 sm:h-10 w-full sm:w-auto px-3.5 sm:px-4 rounded-lg font-bold btn-primary-glow tracking-wide text-xs sm:text-[13px] shrink-0 cursor-pointer"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} /> New Task
          </Button>
        )}
      </div>

    </div>
  )
}
