'use client'

import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn, formatCurrency } from '@/lib/utils'

export interface TrendDataPoint {
  month: string
  incomeHeight: string // e.g. "30%"
  expenseHeight: string // e.g. "18%"
  incomeAmount?: number
  expenseAmount?: number
}

export interface PerformanceTrendChartProps {
  data?: TrendDataPoint[]
  title?: string
  subtitle?: string
  primaryLabel?: string
  secondaryLabel?: string
  showCard?: boolean
  className?: string
  cardClassName?: string
  height?: string
  yAxisLabels?: string[]
}

export const DEFAULT_PERFORMANCE_DATA: TrendDataPoint[] = [
  { month: 'Jan 2026', incomeHeight: '30%', expenseHeight: '18%', incomeAmount: 84000, expenseAmount: 50400 },
  { month: 'Mar 2026', incomeHeight: '48%', expenseHeight: '55%', incomeAmount: 134400, expenseAmount: 154000 },
  { month: 'May 2026', incomeHeight: '52%', expenseHeight: '38%', incomeAmount: 145600, expenseAmount: 106400 },
  { month: 'Jul 2026', incomeHeight: '42%', expenseHeight: '36%', incomeAmount: 117600, expenseAmount: 100800 },
  { month: 'Sep 2026', incomeHeight: '85%', expenseHeight: '60%', incomeAmount: 238000, expenseAmount: 168000 },
  { month: 'Nov 2026', incomeHeight: '92%', expenseHeight: '50%', incomeAmount: 257600, expenseAmount: 140000 },
]

const DEFAULT_Y_AXIS = ['₹280k', '₹210k', '₹140k', '₹70k', '₹0k']

export function PerformanceTrendChart({
  data = DEFAULT_PERFORMANCE_DATA,
  title = 'Performance Trend',
  subtitle,
  primaryLabel = 'Revenue',
  secondaryLabel = 'Expense',
  showCard = true,
  className,
  cardClassName,
  height = 'h-60',
  yAxisLabels = DEFAULT_Y_AXIS,
}: PerformanceTrendChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const chartContent = (
    <div className={cn('w-full flex flex-col justify-between pt-2', height, className)}>
      {/* Header / Legend if title or labels provided */}
      {(title || primaryLabel || secondaryLabel) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 gap-2">
          {title && (
            <div>
              <h3 className="text-base font-bold text-foreground">{title}</h3>
              {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
            </div>
          )}

          {/* Legend */}
          <div className="flex items-center gap-2 text-xs font-medium self-start sm:self-auto">
            <Badge variant="outline" className="flex items-center gap-1.5 bg-card py-1 px-2.5 border-border">
              <span className="w-2.5 h-2.5 rounded-xs bg-orange-500 shrink-0" />
              <span className="text-foreground font-semibold text-[11px]">{primaryLabel}</span>
            </Badge>
            <Badge variant="outline" className="flex items-center gap-1.5 bg-card py-1 px-2.5 border-border">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#475569] shrink-0" />
              <span className="text-muted-foreground text-[11px]">{secondaryLabel}</span>
            </Badge>
          </div>
        </div>
      )}

      {/* Bar Chart Canvas with horizontal dashed guide lines */}
      <div className="relative h-48 w-full flex items-end justify-between px-2">
        {/* Horizontal dashed guides matching reference image */}
        <div className="absolute inset-x-0 top-0 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-1/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-2/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-3/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 border-b border-border pointer-events-none" />

        {/* Y-axis labels */}
        <div className="absolute -left-1 text-[10px] text-muted-foreground font-mono space-y-7 pointer-events-none -top-1">
          {yAxisLabels.map((lbl, idx) => (
            <div key={idx}>{lbl}</div>
          ))}
        </div>

        {/* Bar Groups for Months */}
        <div className="w-full flex items-end justify-around pl-12 h-full z-10">
          {data.map((bar, idx) => {
            const isHovered = hoveredIndex === idx
            return (
              <div
                key={bar.month}
                className="flex flex-col items-center gap-2 h-full justify-end relative group cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {/* Tooltip on hover */}
                {isHovered && (
                  <div className="absolute -top-14 z-30 bg-popover border border-border text-popover-foreground rounded-md shadow-xl p-2 text-[10px] whitespace-nowrap pointer-events-none animate-in fade-in zoom-in-95 duration-100">
                    <p className="font-bold text-foreground mb-0.5">{bar.month}</p>
                    <div className="flex items-center gap-2 text-orange-500 font-mono font-semibold">
                      <span>{primaryLabel}:</span>
                      <span>{bar.incomeAmount ? formatCurrency(bar.incomeAmount) : bar.incomeHeight}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground font-mono">
                      <span>{secondaryLabel}:</span>
                      <span>{bar.expenseAmount ? formatCurrency(bar.expenseAmount) : bar.expenseHeight}</span>
                    </div>
                  </div>
                )}

                {/* Dual Bars: Orange (Primary) & Dark Slate (Secondary) */}
                <div className="flex items-end gap-1.5 h-full">
                  {/* Primary Bar (Orange #f97316) */}
                  <div
                    className={cn(
                      'w-3 sm:w-4 bg-orange-500 dark:bg-orange-500 rounded-t-xs transition-all duration-200',
                      isHovered ? 'opacity-100 ring-2 ring-orange-500/40' : 'hover:opacity-90'
                    )}
                    style={{ height: bar.incomeHeight }}
                    title={`${primaryLabel}: ${bar.incomeAmount ? formatCurrency(bar.incomeAmount) : bar.incomeHeight}`}
                  />
                  {/* Secondary Bar (Dark Grey #475569) */}
                  <div
                    className={cn(
                      'w-3 sm:w-4 bg-[#475569] dark:bg-[#475569] rounded-t-xs transition-all duration-200',
                      isHovered ? 'opacity-100 ring-2 ring-slate-400/30' : 'hover:opacity-90'
                    )}
                    style={{ height: bar.expenseHeight }}
                    title={`${secondaryLabel}: ${bar.expenseAmount ? formatCurrency(bar.expenseAmount) : bar.expenseHeight}`}
                  />
                </div>

                {/* Month label */}
                <span className="text-[10px] text-muted-foreground whitespace-nowrap group-hover:text-foreground transition-colors font-medium">
                  {bar.month}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )

  if (!showCard) {
    return chartContent
  }

  return (
    <Card className={cn('border-border shadow-xs bg-card rounded-md', cardClassName)}>
      <CardContent className="p-5">{chartContent}</CardContent>
    </Card>
  )
}
