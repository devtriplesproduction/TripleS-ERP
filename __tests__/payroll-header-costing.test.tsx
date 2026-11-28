import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  PayrollClientPage,
  calculatePerDayCosting,
} from '@/components/hr/payroll/PayrollClientPage'

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children, className }: any) => <div className={className}>{children}</div>,
  DialogHeader: ({ children, className }: any) => <div className={className}>{children}</div>,
  DialogTitle: ({ children, className }: any) => <h2 className={className}>{children}</h2>,
  DialogDescription: ({ children, className }: any) => <p className={className}>{children}</p>,
  DialogFooter: ({ children, className }: any) => <div className={className}>{children}</div>,
  DialogClose: ({ children }: any) => <div>{children}</div>,
}))

vi.mock('@/components/ui/select', () => ({
  Select: ({ children }: any) => <div>{children}</div>,
  SelectTrigger: ({ children }: any) => <button>{children}</button>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
}))

describe('Payroll Management Top Layout & Per Day Costing', () => {
  it('computes Per Day Costing as Total Payout / Monthly Divisor', () => {
    expect(calculatePerDayCosting(64972, 25).toFixed(2)).toBe('2598.88')
    expect(calculatePerDayCosting(0, 25).toFixed(2)).toBe('0.00')
    expect(calculatePerDayCosting(50000, 0).toFixed(2)).toBe('0.00')
  })

  it('renders Per Day Costing as the 4th stat card and Finalize in the header beside Recalculate', () => {
    const html = renderToStaticMarkup(
      <PayrollClientPage
        title="Payroll Management"
        initialEmployees={[{ id: 'emp-1', first_name: 'Prince', last_name: 'Nandagawali', department: 'Content' }]}
        month={11}
        year={2026}
      />
    )

    expect(html).toContain('Per Day Costing')
    expect(html).toContain('Active this month')
    expect(html).toContain('For November 2026')
    expect(html).toContain('25 Days')
    expect(html).toContain('(30 − 5 Sundays)')
    expect(html).toContain('Total Payout / 25 days')
    expect(html).toContain('Daily Rate = Base Salary / 25 days')
    expect(html).toContain('grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch')
    expect(html).toContain('Recalculate')
    expect(html).toContain('Finalize')
    expect(html).toContain('November 2026')
    expect(html).not.toContain('Locked Historical Payroll')

    const idxRecalc = html.indexOf('Recalculate')
    const idxFinalize = html.indexOf('Finalize')
    const idxMonthPicker = html.indexOf('November 2026')
    const idxEligible = html.indexOf('Eligible Employees')
    const idxPayout = html.indexOf('Total Payout')
    const idxDivisor = html.indexOf('Monthly Divisor')
    const idxPerDay = html.indexOf('Per Day Costing')

    // Header button order: Recalculate -> Finalize -> MonthYearPicker -> cards
    expect(idxRecalc).toBeGreaterThan(-1)
    expect(idxFinalize).toBeGreaterThan(idxRecalc)
    expect(idxMonthPicker).toBeGreaterThan(idxFinalize)
    expect(idxEligible).toBeGreaterThan(idxMonthPicker)

    // 4-card row order: Eligible Employees -> Total Payout -> Monthly Divisor -> Per Day Costing
    expect(idxEligible).toBeLessThan(idxPayout)
    expect(idxPayout).toBeLessThan(idxDivisor)
    expect(idxDivisor).toBeLessThan(idxPerDay)
  })

  it('updates Monthly Divisor and Per Day Costing subtext when month changes (e.g. October 2026 -> 27 days)', () => {
    const html = renderToStaticMarkup(
      <PayrollClientPage
        title="Payroll Management"
        initialEmployees={[]}
        month={10}
        year={2026}
      />
    )

    expect(html).toContain('27 Days')
    expect(html).toContain('Total Payout / 27 days')
    expect(html).toContain('October 2026')
  })
})
