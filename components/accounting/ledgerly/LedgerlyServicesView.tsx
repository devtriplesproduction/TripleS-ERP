'use client'

import { useState, useMemo } from 'react'
import { Plus, Check, MoreHorizontal, Briefcase } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  getLedgerlyServicesAction,
  upsertLedgerlyServiceAction,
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
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newService, setNewService] = useState<{
    name: string
    department: 'Content' | 'Development'
    status: LedgerlyServiceStatus
  }>({
    name: '',
    department: 'Content',
    status: 'Active',
  })
  const [isEditing, setIsEditing] = useState(false)
  const [currentServiceId, setCurrentServiceId] = useState<string | null>(null)
  const [validationError, setValidationError] = useState('')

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
        status: newService.status,
      })

      if (!res.success) {
        setValidationError(res.error || 'Error saving service')
        return
      }

      toast.success(isEditing ? 'Service updated' : 'Service created')
      setIsAddServiceOpen(false)
      setNewService({ name: '', department: 'Content', status: 'Active' })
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

  const contentCount = services.filter((s) => s.department === 'Content').length
  const devCount = services.filter((s) => s.department === 'Development').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Services"
        subtitle="Manage your department-wise service offerings and lifetime revenue."
        icon={Briefcase}
        actions={
          <div className="flex items-center gap-2">
            <Select
              value={departmentFilter}
              onValueChange={(val) =>
                val && setDepartmentFilter(val as 'all' | 'Content' | 'Development')
              }
            >
              <SelectTrigger className="w-[170px] !h-9 text-xs font-medium">
                <SelectValue>
                  {departmentFilter === 'all'
                    ? `All (${contentCount + devCount})`
                    : departmentFilter === 'Content'
                      ? `Content (${contentCount})`
                      : `Development (${devCount})`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="all">All ({contentCount + devCount})</SelectItem>
                <SelectItem value="Content">Content ({contentCount})</SelectItem>
                <SelectItem value="Development">Development ({devCount})</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              onClick={() => {
                setIsEditing(false)
                setCurrentServiceId(null)
                setNewService({
                  name: '',
                  department: departmentFilter === 'Development' ? 'Development' : 'Content',
                  status: 'Active',
                })
                setValidationError('')
                setIsAddServiceOpen(true)
              }}
            >
              <Plus className="h-4 w-4" />
              Add Service
            </Button>
          </div>
        }
      />

      <Dialog open={isAddServiceOpen} onOpenChange={setIsAddServiceOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{isEditing ? 'Edit Service' : 'Add Service Category'}</DialogTitle>
            <p className="text-xs text-muted-foreground">
              Add a department-wise service category (Content or Development) for income entries and reports.
            </p>
          </DialogHeader>

          <form onSubmit={handleSaveService} className="grid gap-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="service-dept" className="text-xs font-medium text-muted-foreground">
                Department *
              </Label>
              <Select
                value={newService.department}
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="service-name" className="text-xs font-medium text-muted-foreground">
                Service Name *
              </Label>
              <Input
                id="service-name"
                value={newService.name}
                onChange={(e) => {
                  setNewService({ ...newService, name: e.target.value })
                  setValidationError('')
                }}
                placeholder="e.g., Social Media Management, E-commerce Website"
                required
                autoFocus
              />
              <p className="text-xs text-muted-foreground">
                This will appear in income entry forms and reports
              </p>
            </div>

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

            {validationError && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg px-4 py-3">
                <p className="text-sm text-destructive">{validationError}</p>
              </div>
            )}

            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsAddServiceOpen(false)
                  setNewService({ name: '', department: 'Content', status: 'Active' })
                  setValidationError('')
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : isEditing ? 'Update Service' : 'Create Service'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                Service Category
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Department
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Lifetime Income
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Clients
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Status
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-6" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  Loading services...
                </TableCell>
              </TableRow>
            ) : departmentServices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  No department services found.
                </TableCell>
              </TableRow>
            ) : (
              departmentServices.map((service) => (
                <ServiceRow
                  key={service.id}
                  name={service.name}
                  department={service.department || 'Content'}
                  status={service.status}
                  totalIncome={serviceStats[service.id]?.income || 0}
                  totalClients={serviceStats[service.id]?.clients || 0}
                  onEdit={() => {
                    setNewService({
                      name: service.name,
                      department: service.department === 'Development' ? 'Development' : 'Content',
                      status: service.status,
                    })
                    setCurrentServiceId(service.id)
                    setIsEditing(true)
                    setValidationError('')
                    setIsAddServiceOpen(true)
                  }}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function ServiceRow({
  name,
  department,
  status,
  totalIncome,
  totalClients,
  onEdit,
}: {
  name: string
  department: string
  status: string
  totalIncome: number
  totalClients: number
  onEdit: () => void
}) {
  return (
    <TableRow className="border-border hover:bg-muted/30 transition-colors">
      <TableCell className="font-medium text-foreground pl-6 py-3.5 text-sm">{name}</TableCell>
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
        <Button type="button" variant="ghost" size="icon-sm" onClick={onEdit}>
          <MoreHorizontal size={16} />
        </Button>
      </TableCell>
    </TableRow>
  )
}
