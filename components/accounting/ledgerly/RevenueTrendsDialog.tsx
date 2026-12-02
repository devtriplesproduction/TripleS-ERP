'use client'

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IncomeExpenseBarChart } from './IncomeExpenseBarChart'
import { BarChart3 } from 'lucide-react'

interface RevenueTrendsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  dateRange: { from: Date; to: Date }
}

export function RevenueTrendsDialog({ open, onOpenChange, dateRange }: RevenueTrendsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="text-primary" size={18} />
            Revenue Trends
          </DialogTitle>
          <p className="text-xs text-muted-foreground">Income vs Expenses for selected period</p>
        </DialogHeader>

        <div className="pt-2 h-[360px] w-full">
          <IncomeExpenseBarChart from={dateRange.from} to={dateRange.to} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
