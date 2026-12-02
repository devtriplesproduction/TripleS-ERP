'use client'

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-popover text-popover-foreground border border-border p-2.5 rounded-lg shadow-lg">
        <p className="text-foreground text-xs font-bold">{payload[0].name}</p>
        <p className="text-muted-foreground text-xs">₹{Number(payload[0].value || 0).toLocaleString()}</p>
      </div>
    )
  }
  return null
}

interface ExpensePieChartProps {
  data: { name: string; value: number; color: string }[]
}

export function ExpensePieChart({ data }: ExpensePieChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 text-sm">
        No expense data available
      </div>
    )
  }

  return (
    <div className="h-full w-full flex flex-col justify-between gap-2">
      <div className="flex-1 min-h-[175px]">
        <ResponsiveContainer width="100%" height={185}>
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={52}
              outerRadius={74}
              paddingAngle={4}
              dataKey="value"
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} stroke="rgba(0,0,0,0)" />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-flow-col grid-rows-3 auto-cols-fr gap-x-5 gap-y-1.5 w-full pt-1 overflow-x-auto">
        {data.map((entry) => (
          <div key={entry.name} className="flex items-center gap-2 min-w-0">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-[11px] font-medium text-muted-foreground truncate">
              {entry.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
