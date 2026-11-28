'use client'

import React, { useState } from 'react'
import { cn } from '@/lib/utils'
import { PayrollClientPage } from './PayrollClientPage'
import { EmployeePayrollClientPage } from './EmployeePayrollClientPage'

interface HRPayrollTabsProps {
  title: string
  initialEmployees?: any[]
  user: {
    id: string
    email: string
    role: string
    employee_id: string | null
    employee_name: string | null
    department?: string | null
    designation?: string | null
  }
}

/**
 * HR Payroll wrapper providing a header toggle between Payroll Management and My Payroll
 * while keeping the selected month and year shared across both views.
 */
export function HRPayrollTabs({ title, initialEmployees = [], user }: HRPayrollTabsProps) {
  const [activeTab, setActiveTab] = useState<'management' | 'mine'>('management')
  const [month, setMonth] = useState(() => new Date().getMonth() + 1)
  const [year, setYear] = useState(() => new Date().getFullYear())

  const handleMonthYearChange = (newMonth: number, newYear: number) => {
    setMonth(newMonth)
    setYear(newYear)
  }

  const toggleControl = (
    <div className="flex p-0.5 sm:p-1 glass rounded-xl shrink-0 h-10 items-center">
      <button
        type="button"
        className={cn(
          'px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg transition-all h-8 flex items-center cursor-pointer whitespace-nowrap',
          activeTab === 'management'
            ? 'glass-active font-semibold'
            : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
        )}
        onClick={() => setActiveTab('management')}
      >
        Payroll Management
      </button>
      <button
        type="button"
        className={cn(
          'px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg transition-all h-8 flex items-center cursor-pointer whitespace-nowrap',
          activeTab === 'mine'
            ? 'glass-active font-semibold'
            : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
        )}
        onClick={() => setActiveTab('mine')}
      >
        My Payroll
      </button>
    </div>
  )

  if (activeTab === 'mine') {
    return (
      <EmployeePayrollClientPage
        user={user}
        month={month}
        year={year}
        onMonthYearChange={handleMonthYearChange}
        headerExtra={toggleControl}
      />
    )
  }

  return (
    <PayrollClientPage
      title={title}
      initialEmployees={initialEmployees}
      month={month}
      year={year}
      onMonthYearChange={handleMonthYearChange}
      headerExtra={toggleControl}
    />
  )
}
