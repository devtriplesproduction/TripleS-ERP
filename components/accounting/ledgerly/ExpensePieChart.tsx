'use client'

import { useMemo } from 'react'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'

const PALETTE = [
  '#f4f4f5',
  '#e4e4e7',
  '#d4d4d8',
  '#a1a1aa',
  '#8b8b94',
  '#71717a',
  '#63636b',
  '#52525b',
  '#3f3f46',
  '#27272a',
]

const formatCompactINR = (val: number) => {
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)}Cr`
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)}L`
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}K`
  return `₹${Math.round(val).toLocaleString('en-IN')}`
}

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const item = payload[0]?.payload
    return (
      <div className="bg-popover text-popover-foreground border border-border px-3 py-2 rounded-lg shadow-lg text-xs">
        <p className="font-semibold text-foreground">{item?.name}</p>
        <p className="text-muted-foreground font-mono mt-0.5">
          ₹{Number(item?.value || 0).toLocaleString('en-IN')} ({item?.percentLabel}%)
        </p>
      </div>
    )
  }
  return null
}

interface ExpensePieChartProps {
  data: { name: string; value: number; color: string }[]
}

export function ExpensePieChart({ data }: ExpensePieChartProps) {
  const { items, total } = useMemo(() => {
    const valid = (data || []).filter((d) => Number(d.value) > 0)
    const sum = valid.reduce((acc, d) => acc + Number(d.value || 0), 0)
    const sorted = [...valid].sort((a, b) => Number(b.value) - Number(a.value))
    return {
      total: sum,
      items: sorted.map((d, idx) => {
        const val = Number(d.value || 0)
        const pct = sum > 0 ? (val / sum) * 100 : 0
        return {
          ...d,
          value: val,
          color: PALETTE[idx % PALETTE.length],
          percent: pct,
          percentLabel: pct.toFixed(1),
        }
      }),
    }
  }, [data])

  if (!items || items.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-muted-foreground text-sm">
        No expense data available
      </div>
    )
  }

  return (
    <div className="h-full w-full flex flex-col sm:flex-row items-center gap-5">
      {/* Donut with Center Total */}
      <div className="relative w-44 h-44 sm:w-48 sm:h-48 shrink-0">
        <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center px-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Total
          </span>
          <span className="text-sm font-extrabold font-mono text-foreground tabular-nums mt-0.5">
            {formatCompactINR(total)}
          </span>
        </div>
        <div className="relative z-10 w-full h-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={items}
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={78}
                paddingAngle={items.length > 1 ? 2.5 : 0}
                dataKey="value"
                stroke="rgba(128,128,128,0.2)"
                strokeWidth={1}
              >
                {items.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                content={<CustomTooltip />}
                wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Readable Category Breakdown List */}
      <div className="flex-1 w-full h-full max-h-[250px] overflow-y-auto custom-scrollbar pr-1.5 space-y-2.5">
        {items.map((entry) => (
          <div key={entry.name} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="font-medium text-foreground truncate" title={entry.name}>
                  {entry.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="text-[11px] text-muted-foreground">
                  {entry.percentLabel}%
                </span>
                <span className="font-mono font-semibold text-foreground">
                  ₹{entry.value.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
            <div className="h-1 w-full rounded-full bg-muted/60 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(2, Math.min(100, entry.percent))}%`,
                  backgroundColor: entry.color,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
