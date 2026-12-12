'use client'

import { endOfMonth, startOfMonth, subMonths } from 'date-fns'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IncomeExpenseBarChart } from './IncomeExpenseBarChart'
import { BarChart3 } from 'lucide-react'

interface RevenueTrendsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  dateRange: { from: Date; to: Date }
}

export function RevenueTrendsDialog({ open, onOpenChange, dateRange }: RevenueTrendsDialogProps) {
  const trendFrom = startOfMonth(subMonths(dateRange.to, 11))
  const trendTo = endOfMonth(dateRange.to)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px] gap-2">
        <DialogHeader className="pb-2">
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="text-primary" size={18} />
            Revenue Trends
          </DialogTitle>
          <p className="text-xs text-muted-foreground">Income vs Expenses (12-Month Trend)</p>
        </DialogHeader>

        <div className="h-[340px] w-full flex flex-col">
          <IncomeExpenseBarChart from={trendFrom} to={trendTo} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
