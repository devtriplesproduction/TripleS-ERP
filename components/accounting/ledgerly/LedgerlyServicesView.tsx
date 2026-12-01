'use client'

import { Fragment, useMemo, useState } from 'react'
import { Plus, Check, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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

const SERVICE_DEPARTMENTS = ['Content', 'Development', 'Management'] as const

export function LedgerlyServicesView({
  initialServices,
  initialStats,
}: LedgerlyServicesViewProps) {
  const [services, setServices] = useState<LedgerlyServiceItem[]>(initialServices)
  const [serviceStats, setServiceStats] = useState<Record<string, LedgerlyServiceStats>>(initialStats)
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newService, setNewService] = useState<{
    name: string
    department: string
    status: LedgerlyServiceStatus
  }>({
    name: '',
    department: 'Content',
    status: 'Active',
  })
  const [isEditing, setIsEditing] = useState(false)
  const [currentServiceId, setCurrentServiceId] = useState<string | null>(null)
  const [validationError, setValidationError] = useState('')

  const groupedServices = useMemo(() => {
    const groups: Record<string, LedgerlyServiceItem[]> = {}
    services.forEach((service) => {
      const dept = (service.department || '').trim() || 'Management'
      if (!groups[dept]) groups[dept] = []
      groups[dept].push(service)
    })

    const orderedKeys = [
      ...SERVICE_DEPARTMENTS.filter((d) => groups[d]?.length),
      ...Object.keys(groups)
        .filter((d) => !SERVICE_DEPARTMENTS.includes(d as (typeof SERVICE_DEPARTMENTS)[number]))
        .sort((a, b) => a.localeCompare(b)),
    ]

    return orderedKeys.map((dept) => ({
      department: dept,
      items: groups[dept],
    }))
  }, [services])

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

  return (
    <div className="min-h-screen bg-transparent text-foreground font-sans">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-foreground">Services</h1>
          <p className="text-muted-foreground mt-1 text-[13px]">
            Manage your service offerings and pricing models.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <Button
            type="button"
            onClick={() => {
              setIsEditing(false)
              setCurrentServiceId(null)
              setNewService({ name: '', department: 'Content', status: 'Active' })
              setValidationError('')
              setIsAddServiceOpen(true)
            }}
            className="rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm px-5 font-semibold text-[13px]"
          >
            <Plus size={18} className="mr-2" /> Add Service
          </Button>

          <Dialog open={isAddServiceOpen} onOpenChange={setIsAddServiceOpen}>
            <DialogContent className="bg-card border-border text-foreground sm:max-w-[500px] p-5 sm:p-6 gap-0">
              <DialogHeader className="pb-3 sm:pb-4 border-b border-border bg-transparent">
                <DialogTitle className="text-foreground">
                  {isEditing ? 'Edit Service' : 'Add Service Category'}
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-1.5">
                  Create a main service category that your business offers (e.g., Graphic Design, Video Production, Social Media Management)
                </p>
              </DialogHeader>

              <form onSubmit={handleSaveService} className="grid gap-4 pt-4">
                <div className="space-y-2">
                  <Label htmlFor="service-name" className="text-sm font-medium text-foreground">
                    Service Name *
                  </Label>
                  <Input
                    id="service-name"
                    value={newService.name}
                    onChange={(e) => {
                      setNewService({ ...newService, name: e.target.value })
                      setValidationError('')
                    }}
                    placeholder="e.g., Social Media Management, Video Production"
                    className="bg-muted/40 border-border text-foreground h-10"
                    required
                    autoFocus
                  />
                  <p className="text-xs text-muted-foreground">
                    This will appear in income entry forms and reports
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="service-department" className="text-sm font-medium text-foreground">
                      Department
                    </Label>
                    <Select
                      value={newService.department}
                      onValueChange={(val) =>
                        val && setNewService({ ...newService, department: val })
                      }
                    >
                      <SelectTrigger className="bg-muted/40 border-border text-foreground h-10 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                        {SERVICE_DEPARTMENTS.map((dept) => (
                          <SelectItem key={dept} value={dept}>
                            {dept}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="service-status" className="text-sm font-medium text-foreground">
                      Status
                    </Label>
                    <Select
                      value={newService.status}
                      onValueChange={(val) =>
                        val && setNewService({ ...newService, status: val as LedgerlyServiceStatus })
                      }
                    >
                      <SelectTrigger className="bg-muted/40 border-border text-foreground h-10 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                        <SelectItem value="Archived">Archived</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {validationError && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
                    <p className="text-sm text-red-600 dark:text-red-400">{validationError}</p>
                  </div>
                )}

                <div className="flex items-center justify-center gap-3 pt-4 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsAddServiceOpen(false)
                      setNewService({ name: '', department: 'Content', status: 'Active' })
                      setValidationError('')
                    }}
                    className="h-10 px-6 rounded-lg border-border bg-muted/40 text-foreground hover:bg-muted font-medium"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-10 px-7 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm"
                  >
                    {isSubmitting ? 'Saving...' : isEditing ? 'Update Service' : 'Create Service'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-sm dark:shadow-xl">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground pl-6 h-12">
                Service Category
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground h-12">
                Lifetime Income
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground h-12">
                Total Clients
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground h-12">
                Status
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold uppercase tracking-wider text-muted-foreground pr-6 h-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  Loading services...
                </TableCell>
              </TableRow>
            ) : services.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  No services found.
                </TableCell>
              </TableRow>
            ) : (
              groupedServices.map(({ department, items }) => (
                <Fragment key={department}>
                  <TableRow className="bg-muted/30 border-border pointer-events-none">
                    <TableCell colSpan={5} className="py-2.5 pl-6">
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground bg-muted px-2.5 py-0.5 rounded-md border border-border">
                          {department} ({items.length})
                        </span>
                        <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
                      </div>
                    </TableCell>
                  </TableRow>
                  {items.map((service) => (
                    <ServiceRow
                      key={service.id}
                      name={service.name}
                      status={service.status}
                      totalIncome={serviceStats[service.id]?.income || 0}
                      totalClients={serviceStats[service.id]?.clients || 0}
                      onEdit={() => {
                        setNewService({
                          name: service.name,
                          department: service.department || 'Management',
                          status: service.status,
                        })
                        setCurrentServiceId(service.id)
                        setIsEditing(true)
                        setValidationError('')
                        setIsAddServiceOpen(true)
                      }}
                    />
                  ))}
                </Fragment>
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
  status,
  totalIncome,
  totalClients,
  onEdit,
}: {
  name: string
  status: string
  totalIncome: number
  totalClients: number
  onEdit: () => void
}) {
  return (
    <TableRow className="border-border hover:bg-muted/40 group transition-colors">
      <TableCell className="font-medium text-foreground pl-6 py-4 text-[13px]">{name}</TableCell>
      <TableCell>
        <span className="font-mono text-[13px] text-emerald-600 dark:text-emerald-400 font-medium">
          {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(totalIncome)}
        </span>
      </TableCell>
      <TableCell className="text-[13px] text-muted-foreground">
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
            'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border',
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
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={onEdit}
        >
          <MoreHorizontal size={16} />
        </Button>
      </TableCell>
    </TableRow>
  )
}
