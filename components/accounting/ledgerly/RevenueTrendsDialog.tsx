'use client'

import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IncomeExpenseBarChart } from './IncomeExpenseBarChart'
import { BarChart3 } from 'lucide-react'

interface RevenueTrendsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  dateRange: { from: Date; to: Date }
}

export function RevenueTrendsDialog({ open, onOpenChange, dateRange }: RevenueTrendsDialogProps) {
  const now = new Date()
  const isAllTime =
    dateRange.from.getFullYear() <= 2001 || dateRange.to.getFullYear() > now.getFullYear() + 1
  const isSingleMonth =
    !isAllTime && format(dateRange.from, 'yyyy-MM') === format(dateRange.to, 'yyyy-MM')

  const trendFrom = isAllTime
    ? startOfMonth(subMonths(now, 11))
    : startOfMonth(dateRange.from)
  const trendTo = isAllTime ? endOfMonth(now) : endOfMonth(dateRange.to)
  const subtitle = isAllTime
    ? 'Income vs Expenses (12-Month Trend)'
    : isSingleMonth
      ? `Income vs Expenses (${format(dateRange.from, 'MMMM yyyy')} · Daily)`
      : `Income vs Expenses (${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')})`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px] gap-2">
        <DialogHeader className="pb-2">
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="text-primary" size={18} />
            Revenue Trends
          </DialogTitle>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </DialogHeader>

        <div className="h-[340px] w-full flex flex-col">
          <IncomeExpenseBarChart from={trendFrom} to={trendTo} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
