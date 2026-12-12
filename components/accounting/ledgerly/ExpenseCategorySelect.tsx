'use client'

import { useEffect, useMemo, useState } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getAccountingCategorySettingsAction } from '@/lib/actions/ledgerly-accounting'

const FALLBACK_EXPENSE_CATEGORIES = [
  'Fixed Cost',
  'Variable Cost',
  'Recurring',
  'Subscriptions',
  'Software & Tools',
  'Rent & Utilities',
  'Electricity / Light Bill',
  'Marketing & Ads',
  'Payroll & Freelancers',
  'Travel & Meals',
  'Office Supplies',
  'General',
]

interface ExpenseCategorySelectProps {
  value: string
  onChange: (value: string) => void
  contentClassName?: string
  triggerClassName?: string
}

export function ExpenseCategorySelect({
  value,
  onChange,
  contentClassName = 'z-[220]',
  triggerClassName = 'w-full',
}: ExpenseCategorySelectProps) {
  const [categories, setCategories] = useState<string[]>(FALLBACK_EXPENSE_CATEGORIES)

  useEffect(() => {
    let active = true
    getAccountingCategorySettingsAction().then((res) => {
      if (active && res.success && res.data?.expense?.length) {
        setCategories(res.data.expense)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const options = useMemo(() => {
    const trimmed = (value || '').trim()
    if (trimmed && !categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      return [trimmed, ...categories]
    }
    return categories
  }, [categories, value])

  return (
    <Select
      value={value || options[0] || 'General'}
      onValueChange={(val) => val && onChange(val)}
    >
      <SelectTrigger className={triggerClassName}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {options.map((cat) => (
          <SelectItem key={cat} value={cat}>
            {cat}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
