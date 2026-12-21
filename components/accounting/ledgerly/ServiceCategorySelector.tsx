'use client'

import { useState, useMemo, useEffect } from 'react'
import { Check, ChevronsUpDown, Search, CornerDownRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CONTENT_SERVICES, ALL_DEVELOPMENT_SERVICES } from '@/lib/constants/project-services'
import {
  getLedgerlyServicesAction,
  type LedgerlyServiceItem,
} from '@/lib/actions/ledgerly-accounting'

interface ServiceCategorySelectorProps {
  value: string
  onChange: (value: string) => void
  className?: string
}

type ServiceDepartmentOption = 'Content' | 'Development'

export function ServiceCategorySelector({
  value,
  onChange,
  className,
}: ServiceCategorySelectorProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [dynamicServices, setDynamicServices] = useState<LedgerlyServiceItem[] | null>(null)
  const [department, setDepartment] = useState<ServiceDepartmentOption>('Content')

  useEffect(() => {
    let active = true
    getLedgerlyServicesAction().then((svcRes) => {
      if (!active) return
      if (svcRes.success && svcRes.data) {
        setDynamicServices(svcRes.data.services.filter((s) => s.status === 'Active'))
      }
    })
    return () => {
      active = false
    }
  }, [open])

  interface ServiceOptionItem {
    name: string
    isSubService?: boolean
    parentName?: string
  }

  const { contentServices, devServices } = useMemo(() => {
    const buildOrdered = (items: LedgerlyServiceItem[]): ServiceOptionItem[] => {
      const topLevel = items.filter((s) => !s.parent_id)
      const topById = new Map(topLevel.map((s) => [s.id, s]))
      const childrenByParent = new Map<string, LedgerlyServiceItem[]>()
      const orphans: LedgerlyServiceItem[] = []

      for (const item of items) {
        if (item.parent_id) {
          if (topById.has(item.parent_id)) {
            const list = childrenByParent.get(item.parent_id) || []
            list.push(item)
            childrenByParent.set(item.parent_id, list)
          } else {
            orphans.push(item)
          }
        }
      }

      const ordered: ServiceOptionItem[] = []
      for (const parent of topLevel) {
        ordered.push({ name: parent.name, isSubService: false })
        const children = childrenByParent.get(parent.id) || []
        for (const child of children) {
          ordered.push({
            name: child.name,
            isSubService: true,
            parentName: parent.name,
          })
        }
      }
      for (const orphan of orphans) {
        ordered.push({ name: orphan.name, isSubService: true })
      }
      return ordered
    }

    if (dynamicServices && dynamicServices.length > 0) {
      return {
        contentServices: buildOrdered(dynamicServices.filter((s) => s.department === 'Content')),
        devServices: buildOrdered(dynamicServices.filter((s) => s.department === 'Development')),
      }
    }
    return {
      contentServices: [...CONTENT_SERVICES].map((name) => ({ name, isSubService: false })),
      devServices: [...ALL_DEVELOPMENT_SERVICES].map((name) => ({ name, isSubService: false })),
    }
  }, [dynamicServices])

  // Sync department when editing an existing value
  useEffect(() => {
    if (!value) return
    const lower = value.toLowerCase()
    if (devServices.some((s) => s.name.toLowerCase() === lower)) {
      setDepartment('Development')
    } else if (contentServices.some((s) => s.name.toLowerCase() === lower)) {
      setDepartment('Content')
    }
  }, [value, contentServices, devServices])

  const activeDeptServices: ServiceOptionItem[] =
    department === 'Content' ? contentServices : devServices
  const q = search.trim().toLowerCase()
  const filteredServices = useMemo(
    () =>
      activeDeptServices.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.parentName ? s.parentName.toLowerCase().includes(q) : false)
      ),
    [activeDeptServices, q]
  )

  const handleDepartmentChange = (nextDept: string | null) => {
    if (nextDept !== 'Content' && nextDept !== 'Development') return
    setDepartment(nextDept)
    const nextList: ServiceOptionItem[] =
      nextDept === 'Content' ? contentServices : devServices
    if (nextList.length > 0 && !nextList.some((s) => s.name.toLowerCase() === value.toLowerCase())) {
      onChange(nextList[0].name)
    } else if (nextList.length === 0) {
      onChange('')
    }
  }

  return (
    <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-4', className)}>
      <div className="grid gap-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Department</Label>
        <Select value={department} onValueChange={handleDepartmentChange}>
          <SelectTrigger className="w-full">
            <SelectValue>{department}</SelectValue>
          </SelectTrigger>
          <SelectContent className="z-[200]">
            <SelectItem value="Content">Content</SelectItem>
            <SelectItem value="Development">Development</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Service</Label>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            type="button"
            className="flex h-10 w-full items-center justify-between rounded-lg border border-input bg-input-bg px-3 py-2 text-sm text-foreground outline-none transition-colors hover:border-input-hover focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className={cn('truncate text-left', !value && 'text-muted-foreground')}>
              {value || 'Select service'}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
          </PopoverTrigger>

          <PopoverContent className="w-[var(--anchor-width)] min-w-[220px] p-0 z-[220]" align="start">
            <div className="flex items-center border-b border-border px-3 py-2">
              <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${department.toLowerCase()} service...`}
                className="h-8 border-0 bg-transparent p-0 text-sm focus-visible:ring-0"
                autoFocus
              />
            </div>

            <div className="max-h-[240px] overflow-y-auto p-1.5 space-y-1">
              {filteredServices.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">No service found.</div>
              ) : (
                filteredServices.map((service) => (
                  <button
                    type="button"
                    key={`${service.parentName || 'root'}-${service.name}`}
                    onClick={() => {
                      onChange(service.name)
                      setOpen(false)
                      setSearch('')
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md py-1.5 pr-2.5 text-left text-sm transition-colors hover:bg-muted/60',
                      service.isSubService ? 'pl-5' : 'pl-2.5',
                      value === service.name && 'bg-muted font-medium text-primary'
                    )}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {service.isSubService && (
                        <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate">{service.name}</span>
                      {service.isSubService && service.parentName && q.length > 0 && (
                        <span className="text-[11px] text-muted-foreground truncate">
                          ({service.parentName})
                        </span>
                      )}
                    </span>
                    {value === service.name && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                ))
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}
