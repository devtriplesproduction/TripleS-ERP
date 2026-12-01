'use client'

import { useState, useMemo, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ALL_CONTENT_SERVICES,
  ALL_DEVELOPMENT_SERVICES,
} from '@/lib/constants/project-services'
import {
  getLedgerlyServicesAction,
  type LedgerlyServiceItem,
} from '@/lib/actions/ledgerly-accounting'

const DEPARTMENTS = ['Content', 'Development', 'Management'] as const

interface ServiceCategorySelectorProps {
  value: string
  onChange: (value: string) => void
  className?: string
  showLabels?: boolean
}

export function ServiceCategorySelector({
  value,
  onChange,
  className,
  showLabels = false,
}: ServiceCategorySelectorProps) {
  const [services, setServices] = useState<LedgerlyServiceItem[] | null>(null)

  const loadServices = async () => {
    const res = await getLedgerlyServicesAction()
    if (!res.success || !res.data) return
    setServices(res.data.services.filter((s) => s.status === 'Active'))
  }

  useEffect(() => {
    loadServices()
  }, [])

  const departmentGroups = useMemo(() => {
    if (services === null) {
      return [
        { label: 'Content', options: [...ALL_CONTENT_SERVICES] },
        { label: 'Development', options: [...ALL_DEVELOPMENT_SERVICES] },
        { label: 'Management', options: [] as string[] },
      ]
    }

    const byDept: Record<string, string[]> = {
      Content: [],
      Development: [],
      Management: [],
    }

    services.forEach((s) => {
      const dept = (s.department || '').trim() || 'Management'
      if (!byDept[dept]) byDept[dept] = []
      byDept[dept].push(s.name)
    })

    const extraDepts = Object.keys(byDept)
      .filter((d) => !DEPARTMENTS.includes(d as (typeof DEPARTMENTS)[number]))
      .sort((a, b) => a.localeCompare(b))

    return [...DEPARTMENTS, ...extraDepts].map((dept) => ({
      label: dept,
      options: byDept[dept] || [],
    }))
  }, [services])

  const inferredDepartment = useMemo(() => {
    if (!value) return 'Content'
    const lower = value.toLowerCase()
    const match = departmentGroups.find((g) =>
      g.options.some((opt) => opt.toLowerCase() === lower)
    )
    return match ? match.label : 'Content'
  }, [value, departmentGroups])

  const [selectedDepartment, setSelectedDepartment] = useState<string>(inferredDepartment)

  useEffect(() => {
    if (!value) return
    const currentGroup = departmentGroups.find((g) => g.label === selectedDepartment)
    const isAlreadyInSelected = currentGroup?.options.some(
      (opt) => opt.toLowerCase() === value.toLowerCase()
    )
    if (!isAlreadyInSelected) {
      setSelectedDepartment(inferredDepartment)
    }
  }, [value, inferredDepartment, departmentGroups, selectedDepartment])

  const currentOptions = useMemo(() => {
    return departmentGroups.find((g) => g.label === selectedDepartment)?.options || []
  }, [departmentGroups, selectedDepartment])

  const handleDepartmentChange = (newDept: string | null) => {
    if (!newDept) return
    setSelectedDepartment(newDept)
    const opts = departmentGroups.find((g) => g.label === newDept)?.options || []
    if (opts.length > 0 && !opts.includes(value)) {
      onChange(opts[0])
    } else if (opts.length === 0) {
      onChange('')
    }
  }

  return (
    <div className={cn('grid grid-cols-2 gap-3 w-full', className)}>
      <div className="space-y-1.5">
        {showLabels && (
          <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Department
          </Label>
        )}
        <Select
          value={selectedDepartment}
          onValueChange={handleDepartmentChange}
          onOpenChange={(isOpen) => {
            if (isOpen) loadServices()
          }}
        >
          <SelectTrigger className="bg-muted/40 border-border h-10 text-foreground w-full focus:ring-ring/20">
            <SelectValue placeholder="Select department">{selectedDepartment}</SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-popover border-border text-popover-foreground z-[220]">
            {departmentGroups.map((group) => (
              <SelectItem key={group.label} value={group.label}>
                {group.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        {showLabels && (
          <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Service
          </Label>
        )}
        <Select
          value={value}
          onValueChange={(val) => val && onChange(val)}
          onOpenChange={(isOpen) => {
            if (isOpen) loadServices()
          }}
        >
          <SelectTrigger className="bg-muted/40 border-border h-10 text-foreground w-full focus:ring-ring/20">
            <SelectValue placeholder="Select service">
              {value || 'Select service'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-popover border-border text-popover-foreground z-[220] max-h-[260px]">
            {currentOptions.length === 0 ? (
              <div className="px-3 py-2 text-xs text-muted-foreground">
                No services in {selectedDepartment}
              </div>
            ) : (
              currentOptions.map((service) => (
                <SelectItem key={service} value={service}>
                  {service}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
