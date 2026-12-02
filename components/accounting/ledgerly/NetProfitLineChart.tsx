'use client'

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-popover text-popover-foreground border border-border p-3 rounded-lg shadow-lg">
        <p className="text-muted-foreground text-[10px] mb-1 font-semibold uppercase">{label}</p>
        <p className="text-foreground text-sm font-bold">
          ₹{Number(payload[0].value || 0).toLocaleString()}
        </p>
      </div>
    )
  }
  return null
}

interface NetProfitLineChartProps {
  data: { name: string; profit: number }[]
}

export function NetProfitLineChart({ data }: NetProfitLineChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 text-sm">
        No profit data available
      </div>
    )
  }

  return (
    <div className="h-full w-full min-h-[250px] p-2">
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data} margin={{ top: 10, right: 30, left: 10, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="name"
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            dy={10}
          />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => `₹${Math.round(value / 1000)}k`}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1, strokeDasharray: '4 4' }}
          />
          <Line
            type="monotone"
            dataKey="profit"
            stroke="var(--foreground)"
            strokeWidth={2.5}
            dot={{ r: 4, fill: 'var(--card)', stroke: 'var(--foreground)', strokeWidth: 2 }}
            activeDot={{ r: 6, fill: 'var(--foreground)' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
