'use client'

import { useState, useMemo, useEffect } from 'react'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CONTENT_SERVICES, ALL_DEVELOPMENT_SERVICES } from '@/lib/constants/project-services'
import {
  getLedgerlyServicesAction,
  getAccountingCategorySettingsAction,
  type LedgerlyServiceItem,
} from '@/lib/actions/ledgerly-accounting'

interface ServiceCategorySelectorProps {
  value: string
  onChange: (value: string) => void
  className?: string
}

type ServiceDepartmentOption = 'Content' | 'Development' | 'General'

export function ServiceCategorySelector({
  value,
  onChange,
  className,
}: ServiceCategorySelectorProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [dynamicServices, setDynamicServices] = useState<LedgerlyServiceItem[] | null>(null)
  const [generalIncomeCategories, setGeneralIncomeCategories] = useState<string[]>([])
  const [department, setDepartment] = useState<ServiceDepartmentOption>('Content')

  useEffect(() => {
    let active = true
    Promise.all([
      getLedgerlyServicesAction(),
      getAccountingCategorySettingsAction(),
    ]).then(([svcRes, catRes]) => {
      if (!active) return
      if (svcRes.success && svcRes.data) {
        setDynamicServices(svcRes.data.services.filter((s) => s.status === 'Active'))
      }
      if (catRes.success && catRes.data?.income) {
        setGeneralIncomeCategories(catRes.data.income)
      }
    })
    return () => {
      active = false
    }
  }, [open])

  const { contentServices, devServices } = useMemo(() => {
    if (dynamicServices && dynamicServices.length > 0) {
      return {
        contentServices: dynamicServices.filter((s) => s.department === 'Content').map((s) => s.name),
        devServices: dynamicServices.filter((s) => s.department === 'Development').map((s) => s.name),
      }
    }
    return {
      contentServices: [...CONTENT_SERVICES] as string[],
      devServices: [...ALL_DEVELOPMENT_SERVICES] as string[],
    }
  }, [dynamicServices])

  // Sync department when editing an existing value
  useEffect(() => {
    if (!value) return
    const lower = value.toLowerCase()
    if (devServices.some((s) => s.toLowerCase() === lower)) {
      setDepartment('Development')
    } else if (contentServices.some((s) => s.toLowerCase() === lower)) {
      setDepartment('Content')
    } else if (generalIncomeCategories.some((s) => s.toLowerCase() === lower)) {
      setDepartment('General')
    }
  }, [value, contentServices, devServices, generalIncomeCategories])

  const activeDeptServices =
    department === 'Content'
      ? contentServices
      : department === 'Development'
        ? devServices
        : generalIncomeCategories
  const q = search.trim().toLowerCase()
  const filteredServices = useMemo(
    () => activeDeptServices.filter((s) => s.toLowerCase().includes(q)),
    [activeDeptServices, q]
  )

  const handleDepartmentChange = (nextDept: string | null) => {
    if (nextDept !== 'Content' && nextDept !== 'Development' && nextDept !== 'General') return
    setDepartment(nextDept)
    const nextList =
      nextDept === 'Content'
        ? contentServices
        : nextDept === 'Development'
          ? devServices
          : generalIncomeCategories
    if (nextList.length > 0 && !nextList.some((s) => s.toLowerCase() === value.toLowerCase())) {
      onChange(nextList[0])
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
            {generalIncomeCategories.length > 0 && (
              <SelectItem value="General">General</SelectItem>
            )}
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
                    key={service}
                    onClick={() => {
                      onChange(service)
                      setOpen(false)
                      setSearch('')
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-muted/60',
                      value === service && 'bg-muted font-medium text-primary'
                    )}
                  >
                    <span className="truncate">{service}</span>
                    {value === service && <Check className="h-4 w-4 shrink-0 text-primary" />}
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
