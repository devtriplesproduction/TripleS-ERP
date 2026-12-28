'use client'

import { useMemo, useState } from 'react'
import { Project, ProjectDashboardStats, Client } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { canViewProjectBudget } from '@/lib/permissions/project-management'
import { ProjectCard } from './ProjectCard'
import { ProjectModal } from './ProjectModal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dropdown } from '@/components/ui/Dropdown'
import { Pagination } from '@/components/ui/pagination'
import { Plus, Search, FolderKanban, LayoutGrid, List, FolderGit2 } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'

interface ProjectGridProps {
  initialProjects: Project[]
  stats: ProjectDashboardStats
  clients: Client[]
  employees: AssignableEmployee[]
  canCreate: boolean
  canEdit?: boolean
  canDelete?: boolean
  canViewBudget?: boolean
  currentUserId?: string
  currentUserRole?: string | null
  isCurrentUserHod?: boolean
  currentUserDepartment?: string | null
}

export function ProjectGrid({
  initialProjects,
  stats,
  clients,
  employees,
  canCreate,
  canEdit,
  canDelete,
  canViewBudget,
  currentUserId,
  currentUserRole,
  isCurrentUserHod,
  currentUserDepartment,
}: ProjectGridProps) {
  const [projects, setProjects] = useState<Project[]>(initialProjects)
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('ALL')
  const [priorityFilter, setPriorityFilter] = useState('ALL')
  const [clientFilter, setClientFilter] = useState('ALL')
  const [viewMode, setViewMode] = useState<'GRID' | 'LIST'>('GRID')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(12)

  const roleLower = (currentUserRole || '').toLowerCase()
  const isAdmin = roleLower === 'admin' || roleLower === 'super admin' || roleLower === 'super_admin'
  const effectiveCanViewBudget = canViewBudget ?? canViewProjectBudget({ role: currentUserRole })

  const departmentOptions = useMemo(() => {
    const uniqueDepartments = Array.from(
      new Set(
        projects
          .map((p) => (p.department || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b))

    return [
      { value: 'ALL', label: 'All Departments' },
      ...uniqueDepartments.map((dept) => ({ value: dept, label: dept })),
    ]
  }, [projects])

  const filteredProjects = projects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.client_name || '').toLowerCase().includes(search.toLowerCase()) ||
      p.project_id_display.toLowerCase().includes(search.toLowerCase())

    const matchesDepartment =
      departmentFilter === 'ALL' || (p.department || '').trim() === departmentFilter
    const matchesPriority = priorityFilter === 'ALL' || p.priority === priorityFilter
    const matchesClient = clientFilter === 'ALL' || p.client_id === clientFilter

    return matchesSearch && matchesDepartment && matchesPriority && matchesClient
  })

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / pageSize))
  const paginatedProjects = filteredProjects.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const handleSuccess = () => {
    window.location.reload()
  }

  const handleOpenCreateModal = () => {
    setProjectToEdit(null)
    setIsModalOpen(true)
  }

  const handleEdit = (project: Project) => {
    setProjectToEdit(project)
    setIsModalOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects & Deliverables"
        subtitle="Active client projects and deliverables"
        icon={FolderKanban}
        actions={
          canCreate ? (
            <Button
              onClick={handleOpenCreateModal}
              className="h-9 w-full sm:w-auto justify-center px-3 sm:px-4 btn-primary-glow font-medium text-xs sm:text-sm rounded-lg shrink-0 sm:ml-auto"
            >
              <Plus className="mr-1 sm:mr-1.5 h-4 w-4" />
              New Project
            </Button>
          ) : null
        }
      />

      {/* Compact Filters Row matching Task Board page styling */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2 sm:gap-3">
        {/* Left: Search input (+ mobile Grid/List switcher on right) */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-10 pointer-events-none" />
            <Input
              placeholder="Search projects by name, client, or ID..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
              className="!h-9 !min-h-[36px] !max-h-[36px] !pl-9 !pr-4 !text-xs rounded-lg font-normal focus-visible:ring-1 focus-visible:ring-foreground/20 text-foreground w-full placeholder:text-muted-foreground"
            />
          </div>

          {/* Mobile Grid/List Switcher (< 640px) */}
          <div
            role="radiogroup"
            aria-label="Projects view options"
            className="flex sm:hidden items-center h-9 p-0.5 rounded-lg glass shrink-0"
          >
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'GRID'}
              aria-label="Grid view"
              title="Grid View"
              onClick={() => setViewMode('GRID')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${viewMode === 'GRID'
                ? 'glass-active text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>

            <div className="w-px h-4 bg-border/60 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'LIST'}
              aria-label="List view"
              title="List View"
              onClick={() => setViewMode('LIST')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${viewMode === 'LIST'
                ? 'glass-active text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right: 2-col Filters on mobile (no label truncation), inline on desktop + Desktop Grid/List Switcher */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 shrink-0 w-full sm:w-auto">
          {/* All Departments Filter */}
          <Dropdown
            value={departmentFilter}
            onChange={(val) => { setDepartmentFilter(val || 'ALL'); setCurrentPage(1); }}
            options={departmentOptions}
            className="w-full sm:w-auto space-y-0 shrink-0 min-w-0"
            buttonClassName="!h-9 !min-h-[36px] !max-h-[36px] !text-xs px-2.5 sm:px-3 rounded-lg glass font-normal sm:min-w-[145px]"
          />

          {/* All Clients Filter */}
          <Dropdown
            value={clientFilter}
            onChange={(val) => { setClientFilter(val || 'ALL'); setCurrentPage(1); }}
            options={[
              { value: 'ALL', label: 'All Clients' },
              ...clients.map(c => ({ value: c.id, label: c.name }))
            ]}
            className="w-full sm:w-auto space-y-0 shrink-0 min-w-0"
            buttonClassName="!h-9 !min-h-[36px] !max-h-[36px] !text-xs px-2.5 sm:px-3 rounded-lg glass font-normal sm:min-w-[130px]"
          />

          {/* All Priorities Filter */}
          <Dropdown
            value={priorityFilter}
            onChange={(val) => { setPriorityFilter(val || 'ALL'); setCurrentPage(1); }}
            options={[
              { value: 'ALL', label: 'All Priorities' },
              { value: 'LOW', label: 'Low' },
              { value: 'MEDIUM', label: 'Medium' },
              { value: 'HIGH', label: 'High' },
              { value: 'URGENT', label: 'Urgent' },
            ]}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto space-y-0 shrink-0 min-w-0"
            buttonClassName="!h-9 !min-h-[36px] !max-h-[36px] !text-xs px-2.5 sm:px-3 rounded-lg glass font-normal sm:min-w-[120px]"
          />

          {/* Segmented View Switcher: Grid | List (desktop/tablet >= 640px) */}
          <div
            role="radiogroup"
            aria-label="Projects view options"
            className="hidden sm:flex items-center h-9 p-0.5 rounded-lg glass shrink-0"
          >
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'GRID'}
              aria-label="Grid view"
              title="Grid View"
              onClick={() => setViewMode('GRID')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${viewMode === 'GRID'
                ? 'glass-active text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>

            <div className="w-px h-4 bg-border/60 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'LIST'}
              aria-label="List view"
              title="List View"
              onClick={() => setViewMode('LIST')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${viewMode === 'LIST'
                ? 'glass-active text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Project Card Grid or List */}
      {filteredProjects.length === 0 ? (
        <div className="py-16 px-6 text-center text-muted-foreground glass-card rounded-[14px] flex flex-col items-center justify-center space-y-4 mt-6">
          <div className="p-4 bg-secondary/50 rounded-full">
            <FolderGit2 className="h-10 w-10 text-muted-foreground" />
          </div>
          <div className="space-y-1.5 max-w-sm mx-auto">
            <h3 className="text-lg font-bold text-foreground font-sans">No projects yet</h3>
            <p className="text-[13px] leading-relaxed">
              Create your first project to start tracking delivery, tasks, and team assignments.
            </p>
          </div>
          {canCreate && (
            <Button
              onClick={handleOpenCreateModal}
              className="mt-4 btn-primary-glow font-medium"
            >
              <Plus className="mr-2 h-4 w-4" />
              Create Project
            </Button>
          )}
        </div>
      ) : (
        <div className={viewMode === 'GRID' 
          ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-5" 
          : "flex flex-col gap-3"
        }>
          {paginatedProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              viewMode={viewMode}
              canEdit={canEdit ?? canCreate}
              isAdmin={isAdmin}
              canViewBudget={effectiveCanViewBudget}
              onEdit={handleEdit}
            />
          ))}
        </div>
      )}

      {/* Projects Pagination */}
      {filteredProjects.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredProjects.length}
          itemsPerPage={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize)
            setCurrentPage(1)
          }}
          showPageSizeSelector
          itemLabel="projects"
        />
      )}

      {/* Create / Edit Project Modal */}
      {isModalOpen && (
        <ProjectModal
          key={projectToEdit ? `edit-${projectToEdit.id}` : 'create-new'}
          isOpen={isModalOpen}
          projectToEdit={projectToEdit}
          onClose={() => {
            setIsModalOpen(false)
            setProjectToEdit(null)
          }}
          onSuccess={handleSuccess}
          clients={clients}
          employees={employees}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          isCurrentUserHod={isCurrentUserHod}
          currentUserDepartment={currentUserDepartment}
        />
      )}
    </div>
  )
}
