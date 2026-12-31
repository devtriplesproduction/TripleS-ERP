'use client'

import { useState, useMemo } from 'react'
import { Plus, Check, Briefcase, Trash2, CornerDownRight, Pencil, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dropdown, type DropdownOption } from '@/components/ui/Dropdown'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { cn } from '@/lib/utils'
import {
  getLedgerlyServicesAction,
  upsertLedgerlyServiceAction,
  deleteLedgerlyServiceAction,
  type LedgerlyServiceItem,
  type LedgerlyServiceStats,
  type LedgerlyServiceStatus,
} from '@/lib/actions/ledgerly-accounting'

interface LedgerlyServicesViewProps {
  initialServices: LedgerlyServiceItem[]
  initialStats: Record<string, LedgerlyServiceStats>
}

export function LedgerlyServicesView({
  initialServices,
  initialStats,
}: LedgerlyServicesViewProps) {
  const [services, setServices] = useState<LedgerlyServiceItem[]>(initialServices)
  const [serviceStats, setServiceStats] = useState<Record<string, LedgerlyServiceStats>>(initialStats)
  const [departmentFilter, setDepartmentFilter] = useState<'all' | 'Content' | 'Development'>('all')
  const [incomePeriod, setIncomePeriod] = useState<'lifetime' | 'year'>('lifetime')
  const [sortOrder, setSortOrder] = useState<'name_asc' | 'income_desc' | 'income_asc'>('name_asc')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newService, setNewService] = useState<{
    name: string
    department: 'Content' | 'Development'
    parent_id: string | null
    status: LedgerlyServiceStatus
  }>({
    name: '',
    department: 'Content',
    parent_id: null,
    status: 'Active',
  })
  const [isEditing, setIsEditing] = useState(false)
  const [currentServiceId, setCurrentServiceId] = useState<string | null>(null)
  const [validationError, setValidationError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<LedgerlyServiceItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const fetchServices = async () => {
    setIsLoading(true)
    try {
      const res = await getLedgerlyServicesAction()
      if (res.success && res.data) {
        setServices(res.data.services)
        setServiceStats(res.data.stats)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault()
    setValidationError('')

    const trimmedName = newService.name.trim()
    if (!trimmedName) {
      setValidationError('Service name is required')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await upsertLedgerlyServiceAction({
        id: isEditing ? currentServiceId : null,
        name: trimmedName,
        department: newService.department,
        parent_id: newService.parent_id || null,
        status: newService.status,
      })

      if (!res.success) {
        setValidationError(res.error || 'Error saving service')
        return
      }

      toast.success(isEditing ? 'Service updated' : 'Service created')
      setIsAddServiceOpen(false)
      setNewService({ name: '', department: 'Content', parent_id: null, status: 'Active' })
      setValidationError('')
      setIsEditing(false)
      setCurrentServiceId(null)
      await fetchServices()
    } finally {
      setIsSubmitting(false)
    }
  }

  const departmentServices = useMemo(() => {
    const onlyDept = services.filter(
      (s) => s.department === 'Content' || s.department === 'Development'
    )
    if (departmentFilter === 'all') return onlyDept
    return onlyDept.filter((s) => s.department === departmentFilter)
  }, [services, departmentFilter])

  const hierarchicalServices = useMemo(() => {
    const topLevel = departmentServices.filter((s) => !s.parent_id)
    const childrenByParent = new Map<string, LedgerlyServiceItem[]>()
    const topIds = new Set(topLevel.map((s) => s.id))
    const orphans: LedgerlyServiceItem[] = []

    for (const s of departmentServices) {
      if (s.parent_id) {
        if (topIds.has(s.parent_id)) {
          const list = childrenByParent.get(s.parent_id) || []
          list.push(s)
          childrenByParent.set(s.parent_id, list)
        } else {
          orphans.push(s)
        }
      }
    }

    const q = searchQuery.trim().toLowerCase()
    const matchesQuery = (s: LedgerlyServiceItem) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q)

    const getPeriodIncome = (id: string) =>
      incomePeriod === 'lifetime'
        ? serviceStats[id]?.income || 0
        : serviceStats[id]?.yearIncome || 0

    const sortList = (list: LedgerlyServiceItem[]) => {
      if (sortOrder === 'name_asc') return list
      return [...list].sort((a, b) => {
        const diff = getPeriodIncome(b.id) - getPeriodIncome(a.id)
        if (diff !== 0) return sortOrder === 'income_desc' ? diff : -diff
        return a.name.localeCompare(b.name)
      })
    }

    const sortedTopLevel = sortList(topLevel)
    const ordered: LedgerlyServiceItem[] = []
    for (const parent of sortedTopLevel) {
      const kids = sortList(childrenByParent.get(parent.id) || [])
      if (!q) {
        ordered.push(parent, ...kids)
        continue
      }
      const matchingKids = kids.filter(matchesQuery)
      if (matchesQuery(parent) || matchingKids.length > 0) {
        ordered.push(parent)
        ordered.push(...(matchingKids.length > 0 ? matchingKids : []))
      }
    }
    ordered.push(...sortList(q ? orphans.filter(matchesQuery) : orphans))
    return ordered
  }, [departmentServices, searchQuery, incomePeriod, sortOrder, serviceStats])

  const totalServices = hierarchicalServices.length
  const totalPages = Math.max(1, Math.ceil(totalServices / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return hierarchicalServices.slice(start, start + pageSize)
  }, [hierarchicalServices, safePage, pageSize])

  const parentServiceOptions = useMemo<DropdownOption[]>(() => {
    const topLevelCandidates = services.filter(
      (s) =>
        !s.parent_id &&
        s.id !== currentServiceId &&
        (s.department === 'Content' || s.department === 'Development')
    )
    return [
      {
        value: '',
        label: 'None (Top-level Service)',
        sublabel: 'Creates a main service category',
      },
      ...topLevelCandidates.map((s) => ({
        value: s.id,
        label: s.name,
        sublabel: `${s.department || 'Content'} • ${s.status}`,
      })),
    ]
  }, [services, currentServiceId])

  const editingServiceHasChildren = useMemo(() => {
    if (!isEditing || !currentServiceId) return false
    return services.some((s) => s.parent_id === currentServiceId)
  }, [isEditing, currentServiceId, services])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      const res = await deleteLedgerlyServiceAction(deleteTarget.id)
      if (res.success) {
        toast.success(`"${deleteTarget.name}" deleted`)
        setDeleteTarget(null)
        await fetchServices()
      } else {
        toast.error(res.error || 'Cannot delete service')
        setDeleteTarget(null)
      }
    } catch {
      toast.error('Failed to delete service')
      setDeleteTarget(null)
    } finally {
      setIsDeleting(false)
    }
  }

  const contentCount = services.filter((s) => s.department === 'Content').length
  const devCount = services.filter((s) => s.department === 'Development').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Categories"
        subtitle="Manage your department-wise service offerings and lifetime revenue."
        icon={Briefcase}
        actions={
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={() => {
              setIsEditing(false)
              setCurrentServiceId(null)
              setNewService({
                name: '',
                department: departmentFilter === 'Development' ? 'Development' : 'Content',
                parent_id: null,
                status: 'Active',
              })
              setValidationError('')
              setIsAddServiceOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Add Service
          </Button>
        }
      />

      {/* Search & Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 bg-card p-2.5 sm:p-3 rounded-xl border border-border shadow-xs">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setPage(1)
            }}
            placeholder="Search service..."
            className="pl-9 pr-8 h-9 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery('')
                setPage(1)
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <Select
            value={incomePeriod}
            onValueChange={(val) => {
              if (val) {
                setIncomePeriod(val as 'lifetime' | 'year')
                setPage(1)
              }
            }}
          >
            <SelectTrigger className="w-full sm:w-[140px] !h-9 text-xs font-medium">
              <SelectValue>
                {incomePeriod === 'lifetime'
                  ? 'Lifetime'
                  : `This Year (${new Date().getFullYear()})`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[200]">
              <SelectItem value="lifetime">Lifetime</SelectItem>
              <SelectItem value="year">This Year ({new Date().getFullYear()})</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortOrder}
            onValueChange={(val) => {
              if (val) {
                setSortOrder(val as 'name_asc' | 'income_desc' | 'income_asc')
                setPage(1)
              }
            }}
          >
            <SelectTrigger className="w-full sm:w-[150px] !h-9 text-xs font-medium">
              <SelectValue>
                {sortOrder === 'name_asc'
                  ? 'Sort: A–Z'
                  : sortOrder === 'income_desc'
                    ? 'High to Low'
                    : 'Low to High'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[200]">
              <SelectItem value="name_asc">Sort: A–Z</SelectItem>
              <SelectItem value="income_desc">High to Low</SelectItem>
              <SelectItem value="income_asc">Low to High</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={departmentFilter}
            onValueChange={(val) => {
              if (val) {
                setDepartmentFilter(val as 'all' | 'Content' | 'Development')
                setPage(1)
              }
            }}
          >
            <SelectTrigger className="col-span-2 sm:col-span-1 w-full sm:w-[175px] !h-9 text-xs font-medium">
              <SelectValue>
                {departmentFilter === 'all'
                  ? `All Categories (${contentCount + devCount})`
                  : departmentFilter === 'Content'
                    ? `Content (${contentCount})`
                    : `Development (${devCount})`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[200]">
              <SelectItem value="all">All Categories ({contentCount + devCount})</SelectItem>
              <SelectItem value="Content">Content ({contentCount})</SelectItem>
              <SelectItem value="Development">Development ({devCount})</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Dialog open={isAddServiceOpen} onOpenChange={setIsAddServiceOpen}>
        <DialogContent className="sm:max-w-[500px] gap-2 overflow-visible">
          <DialogHeader className="!static !pb-2">
            <DialogTitle>
              {isEditing
                ? newService.parent_id
                  ? 'Edit Sub-Service'
                  : 'Edit Service'
                : newService.parent_id
                  ? 'Add Sub-Service'
                  : 'Add Service Category'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveService} className="grid gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="service-dept" className="text-xs font-medium text-muted-foreground">
                Department *
              </Label>
              <Select
                value={newService.department}
                disabled={Boolean(newService.parent_id)}
                onValueChange={(val) =>
                  val && setNewService({ ...newService, department: val as 'Content' | 'Development' })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="Content">Content</SelectItem>
                  <SelectItem value="Development">Development</SelectItem>
                </SelectContent>
              </Select>
              {newService.parent_id && (
                <p className="text-[11px] text-muted-foreground">
                  Department is inherited from the selected parent service.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Parent Service (Optional)
              </Label>
              <Dropdown
                options={parentServiceOptions}
                value={newService.parent_id || ''}
                disabled={editingServiceHasChildren}
                onChange={(val) => {
                  const selectedParent = val ? services.find((s) => s.id === val) : null
                  setNewService({
                    ...newService,
                    parent_id: val || null,
                    department: selectedParent
                      ? selectedParent.department === 'Development'
                        ? 'Development'
                        : 'Content'
                      : newService.department,
                  })
                  setValidationError('')
                }}
                searchable
                searchPlaceholder="Search parent service..."
                placeholder="None (Top-level Service)"
                listMaxHeightClass="max-h-48"
                contentClassName="z-[200]"
              />
              {editingServiceHasChildren && (
                <p className="text-[11px] text-muted-foreground">
                  This service has sub-services, so it must remain a top-level service.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="service-name" className="text-xs font-medium text-muted-foreground">
                {newService.parent_id ? 'Sub-Service Name *' : 'Service Name *'}
              </Label>
              <Input
                id="service-name"
                value={newService.name}
                onChange={(e) => {
                  setNewService({ ...newService, name: e.target.value })
                  setValidationError('')
                }}
                placeholder="e.g., Social Media, Website"
                required
                autoFocus
              />
            </div>

            {isEditing && (
              <div className="space-y-1.5">
                <Label htmlFor="service-status" className="text-xs font-medium text-muted-foreground">
                  Status
                </Label>
                <Select
                  value={newService.status}
                  onValueChange={(val) =>
                    val && setNewService({ ...newService, status: val as LedgerlyServiceStatus })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                    <SelectItem value="Archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {validationError && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg px-4 py-3">
                <p className="text-sm text-destructive">{validationError}</p>
              </div>
            )}

            <DialogFooter className="!static !bg-transparent !backdrop-blur-none !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:justify-center">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  setIsAddServiceOpen(false)
                  setNewService({ name: '', department: 'Content', parent_id: null, status: 'Active' })
                  setValidationError('')
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
                {isSubmitting
                  ? 'Saving...'
                  : isEditing
                    ? newService.parent_id
                      ? 'Update Sub-Service'
                      : 'Update Service'
                    : newService.parent_id
                      ? 'Create Sub-Service'
                      : 'Create Service'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Mobile Service Cards (< 768px) */}
      <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Loading services...
          </div>
        ) : paginatedServices.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No department services found.
          </div>
        ) : (
          paginatedServices.map((service) => {
            const isSub = Boolean(service.parent_id)
            const hasKids = services.some((s) => s.parent_id === service.id)
            const totalIncome =
              incomePeriod === 'lifetime'
                ? serviceStats[service.id]?.income || 0
                : serviceStats[service.id]?.yearIncome || 0
            const totalClients =
              incomePeriod === 'lifetime'
                ? serviceStats[service.id]?.clients || 0
                : serviceStats[service.id]?.yearClients || 0
            const isLinked = Boolean(hasKids || totalIncome > 0 || totalClients > 0)

            return (
              <div
                key={service.id}
                className={cn('p-3.5 space-y-2.5', isSub && 'bg-muted/10 pl-5')}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isSub && (
                        <CornerDownRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      )}
                      <span
                        className={cn(
                          'text-sm font-semibold text-foreground truncate',
                          isSub && 'text-muted-foreground font-medium text-[13px]'
                        )}
                      >
                        {service.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {service.department || 'Content'}
                      </Badge>
                      {isSub && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-medium px-1.5 py-0 text-muted-foreground border-border/70"
                        >
                          Sub-Service
                        </Badge>
                      )}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0',
                      service.status === 'Active'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        : service.status === 'Inactive'
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                          : 'bg-muted text-muted-foreground border-border'
                    )}
                  >
                    {service.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">
                      {incomePeriod === 'lifetime' ? 'Lifetime Income' : 'This Year Income'}
                    </span>
                    <span className="font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold">
                      {new Intl.NumberFormat('en-IN', {
                        style: 'currency',
                        currency: 'INR',
                      }).format(totalIncome)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">
                      Clients
                    </span>
                    <span className="text-xs font-semibold text-foreground">{totalClients}</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/60">
                  {!service.parent_id && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setIsEditing(false)
                        setCurrentServiceId(null)
                        setNewService({
                          name: '',
                          department:
                            service.department === 'Development' ? 'Development' : 'Content',
                          parent_id: service.id,
                          status: 'Active',
                        })
                        setValidationError('')
                        setIsAddServiceOpen(true)
                      }}
                      className="h-7 px-2 text-[11px] gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      Sub-service
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      setNewService({
                        name: service.name,
                        department:
                          service.department === 'Development' ? 'Development' : 'Content',
                        parent_id: service.parent_id ?? null,
                        status: service.status,
                      })
                      setCurrentServiceId(service.id)
                      setIsEditing(true)
                      setValidationError('')
                      setIsAddServiceOpen(true)
                    }}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={isLinked}
                    onClick={() => setDeleteTarget(service)}
                    className="h-7 px-2.5 text-[11px] text-rose-600 dark:text-rose-400 hover:text-rose-700 disabled:opacity-40"
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
        <Table>
 <TableHeader>
            <TableRow className="border-border">
 <TableHead className="text-xs font-semibold text-muted-foreground pl-6">
                Service Category
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                Department
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                {incomePeriod === 'lifetime' ? 'Lifetime Income' : 'This Year Income'}
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                Total Clients
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                Status
              </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-6" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  Loading services...
                </TableCell>
              </TableRow>
            ) : paginatedServices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  No department services found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedServices.map((service) => (
                <ServiceRow
                  key={service.id}
                  name={service.name}
                  department={service.department || 'Content'}
                  status={service.status}
                  totalIncome={
                    incomePeriod === 'lifetime'
                      ? serviceStats[service.id]?.income || 0
                      : serviceStats[service.id]?.yearIncome || 0
                  }
                  totalClients={
                    incomePeriod === 'lifetime'
                      ? serviceStats[service.id]?.clients || 0
                      : serviceStats[service.id]?.yearClients || 0
                  }
                  isSubService={Boolean(service.parent_id)}
                  hasChildren={services.some((s) => s.parent_id === service.id)}
                  onAddSubService={
                    !service.parent_id
                      ? () => {
                          setIsEditing(false)
                          setCurrentServiceId(null)
                          setNewService({
                            name: '',
                            department: service.department === 'Development' ? 'Development' : 'Content',
                            parent_id: service.id,
                            status: 'Active',
                          })
                          setValidationError('')
                          setIsAddServiceOpen(true)
                        }
                      : undefined
                  }
                  onEdit={() => {
                    setNewService({
                      name: service.name,
                      department: service.department === 'Development' ? 'Development' : 'Content',
                      parent_id: service.parent_id ?? null,
                      status: service.status,
                    })
                    setCurrentServiceId(service.id)
                    setIsEditing(true)
                    setValidationError('')
                    setIsAddServiceOpen(true)
                  }}
                  onDelete={() => setDeleteTarget(service)}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        total={totalServices}
        page={safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(next) => {
          setPageSize(next)
          setPage(1)
        }}
        itemLabel="services"
        showPageSizeSelector
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={deleteTarget?.parent_id ? 'Delete Sub-Service' : 'Delete Service'}
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Services linked to any sub-services, accounting entries, or projects cannot be deleted.`
            : ''
        }
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

function ServiceRow({
  name,
  department,
  status,
  totalIncome,
  totalClients,
  isSubService,
  hasChildren,
  onAddSubService,
  onEdit,
  onDelete,
}: {
  name: string
  department: string
  status: string
  totalIncome: number
  totalClients: number
  isSubService?: boolean
  hasChildren?: boolean
  onAddSubService?: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const isLinked = Boolean(hasChildren || totalIncome > 0 || totalClients > 0)
  return (
    <TableRow
      className={cn(
        'border-border hover:bg-muted/30 transition-colors',
        isSubService && 'bg-muted/10'
      )}
    >
      <TableCell
        className={cn(
          'font-medium text-foreground py-3.5 text-sm',
          isSubService ? 'pl-11' : 'pl-6'
        )}
      >
        <div className="flex items-center gap-2">
          {isSubService && (
            <CornerDownRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          )}
          <span className={cn(isSubService && 'text-muted-foreground font-normal text-[13px]')}>
            {name}
          </span>
          {isSubService && (
            <Badge
              variant="outline"
              className="text-[10px] font-medium px-1.5 py-0 text-muted-foreground border-border/70"
            >
              Sub-Service
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="outline" className="text-[10px] font-semibold">
          {department}
        </Badge>
      </TableCell>
      <TableCell>
        <span className="font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold">
          {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(totalIncome)}
        </span>
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <div className="h-5 w-5 rounded-full bg-muted flex items-center justify-center border border-border">
            <span className="text-[10px] font-bold text-foreground">{totalClients}</span>
          </div>
          <span className="text-xs">Clients</span>
        </div>
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border',
            status === 'Active'
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              : status === 'Inactive'
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                : 'bg-muted text-muted-foreground border-border'
          )}
        >
          <Check size={10} className="mr-1" /> {status}
        </span>
      </TableCell>
      <TableCell className="text-right pr-6">
        <div className="inline-flex items-center justify-end gap-1">
          {onAddSubService && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Add Sub-Service"
              onClick={onAddSubService}
              className="text-muted-foreground hover:text-foreground"
            >
              <Plus size={14} />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            title="Edit"
            onClick={onEdit}
            className="text-muted-foreground hover:text-foreground"
          >
            <Pencil size={14} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={isLinked}
            title={
              isLinked
                ? 'Cannot delete: linked to existing data. Set status to Inactive or Archived instead.'
                : 'Delete'
            }
            onClick={onDelete}
            className="text-muted-foreground hover:text-destructive disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}
