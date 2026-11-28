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
  primaryColorClassName?: string
  secondaryColorClassName?: string
  primarySwatchClassName?: string
  secondarySwatchClassName?: string
}

export const DEFAULT_PERFORMANCE_DATA: TrendDataPoint[] = [
  { month: 'Jun 2026', incomeHeight: '45%', expenseHeight: '32%', incomeAmount: 125000, expenseAmount: 88000 },
  { month: 'Jul 2026', incomeHeight: '52%', expenseHeight: '36%', incomeAmount: 145000, expenseAmount: 98000 },
  { month: 'Aug 2026', incomeHeight: '60%', expenseHeight: '42%', incomeAmount: 168000, expenseAmount: 115000 },
  { month: 'Sep 2026', incomeHeight: '75%', expenseHeight: '50%', incomeAmount: 210000, expenseAmount: 138000 },
  { month: 'Oct 2026', incomeHeight: '84%', expenseHeight: '56%', incomeAmount: 235000, expenseAmount: 154000 },
  { month: 'Nov 2026', incomeHeight: '92%', expenseHeight: '48%', incomeAmount: 257600, expenseAmount: 132000 },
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
  height = 'h-48 sm:h-52',
  yAxisLabels = DEFAULT_Y_AXIS,
  primaryColorClassName = 'bg-zinc-900 dark:bg-zinc-100',
  secondaryColorClassName = 'bg-zinc-400 dark:bg-zinc-600',
  primarySwatchClassName,
  secondarySwatchClassName,
}: PerformanceTrendChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const chartContent = (
    <div className={cn('w-full flex flex-col justify-between', height, className)}>
      {/* Header / Legend if title or labels provided */}
      {(title || primaryLabel || secondaryLabel) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 gap-2">
          {title && (
            <div>
              <h3 className="text-sm font-semibold text-foreground">{title}</h3>
              {subtitle && <p className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</p>}
            </div>
          )}

          {/* Single Outline Pill Legend */}
          <div className="flex items-center gap-3 sm:gap-4 bg-background border border-border/80 rounded-full px-3 py-1 text-xs self-start sm:self-auto shadow-xs">
            <div className="flex items-center gap-1.5">
              <span className={cn('w-2.5 h-2.5 rounded-xs shrink-0', primarySwatchClassName || primaryColorClassName)} />
              <span className="text-foreground font-semibold text-xs">{primaryLabel}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={cn('w-2.5 h-2.5 rounded-xs shrink-0', secondarySwatchClassName || secondaryColorClassName)} />
              <span className="text-muted-foreground font-medium text-xs">{secondaryLabel}</span>
            </div>
          </div>
        </div>
      )}

      {/* Bar Chart Canvas with horizontal dashed guide lines */}
      <div className="relative h-36 sm:h-40 w-full flex items-end justify-between px-1">
        {/* Horizontal dashed guides matching reference image */}
        <div className="absolute inset-x-0 top-0 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-1/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-2/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-3/4 border-b border-dashed border-border/70 pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 border-b border-border pointer-events-none" />

        {/* Y-axis labels evenly distributed */}
        <div className="absolute left-0 text-[10px] text-muted-foreground font-mono flex flex-col justify-between h-full pointer-events-none pb-4 -top-2">
          {yAxisLabels.map((lbl, idx) => (
            <div key={idx} className="leading-none">{lbl}</div>
          ))}
        </div>

        {/* Bar Groups for Months */}
        <div className="w-full flex items-end justify-around pl-10 h-full z-10">
          {data.map((bar, idx) => {
            const isHovered = hoveredIndex === idx
            return (
              <div
                key={bar.month}
                className="flex flex-col items-center gap-1.5 h-full justify-end relative group cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {/* Tooltip on hover */}
                {isHovered && (
                  <div className="absolute -top-14 z-30 bg-popover border border-border text-popover-foreground rounded-md shadow-xl p-2 text-[10px] whitespace-nowrap pointer-events-none animate-in fade-in zoom-in-95 duration-100">
                    <p className="font-bold text-foreground mb-0.5">{bar.month}</p>
                    <div className="flex items-center gap-2 text-foreground font-mono font-semibold">
                      <span>{primaryLabel}:</span>
                      <span>{bar.incomeAmount !== undefined ? formatCurrency(bar.incomeAmount) : bar.incomeHeight}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground font-mono">
                      <span>{secondaryLabel}:</span>
                      <span>{bar.expenseAmount !== undefined ? formatCurrency(bar.expenseAmount) : bar.expenseHeight}</span>
                    </div>
                  </div>
                )}

                {/* Dual Bars */}
                <div className="flex items-end gap-1 sm:gap-1.5 h-full">
                  {/* Primary Bar */}
                  <div
                    className={cn(
                      'w-3 sm:w-4 rounded-t-xs transition-all duration-200',
                      primaryColorClassName,
                      isHovered ? 'opacity-100 ring-2 ring-foreground/30' : 'hover:opacity-90'
                    )}
                    style={{ height: bar.incomeHeight }}
                    title={`${primaryLabel}: ${bar.incomeAmount !== undefined ? formatCurrency(bar.incomeAmount) : bar.incomeHeight}`}
                  />
                  {/* Secondary Bar */}
                  <div
                    className={cn(
                      'w-3 sm:w-4 rounded-t-xs transition-all duration-200',
                      secondaryColorClassName,
                      isHovered ? 'opacity-100 ring-2 ring-muted-foreground/30' : 'hover:opacity-90'
                    )}
                    style={{ height: bar.expenseHeight }}
                    title={`${secondaryLabel}: ${bar.expenseAmount !== undefined ? formatCurrency(bar.expenseAmount) : bar.expenseHeight}`}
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
    <Card className={cn('border-border shadow-xs bg-card rounded-xl', cardClassName)}>
      <CardContent className="p-3.5 sm:p-4">{chartContent}</CardContent>
    </Card>
  )
}
