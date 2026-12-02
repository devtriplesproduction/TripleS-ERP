'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Wallet } from 'lucide-react'
import { format, parseISO } from 'date-fns'

interface OutstandingTrackerProps {
  income: Array<{ amount: number; date: string; status: string }>
}

export function OutstandingTracker({ income }: OutstandingTrackerProps) {
  const monthlyStats: Record<string, { date: Date; received: number; pending: number; overdue: number }> = {}
  const getMonthKey = (dateStr: string) => format(parseISO(dateStr), 'yyyy-MM')

  income.forEach((item) => {
    const key = getMonthKey(item.date)
    if (!monthlyStats[key]) {
      monthlyStats[key] = { date: new Date(item.date), received: 0, pending: 0, overdue: 0 }
    }

    const amount = Number(item.amount)
    if (item.status === 'RECEIVED') monthlyStats[key].received += amount
    else if (item.status === 'OVERDUE') monthlyStats[key].overdue += amount
    else if (item.status === 'PENDING') monthlyStats[key].pending += amount
  })

  const chartData = Object.entries(monthlyStats)
    .map(([key, val]) => ({
      name: format(val.date, 'MMM'),
      fullDate: key,
      Received: val.received,
      Pending: val.pending,
      Overdue: val.overdue,
    }))
    .sort((a, b) => a.fullDate.localeCompare(b.fullDate))
    .slice(-6)

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-popover text-popover-foreground border border-border p-3 rounded-lg shadow-lg min-w-[150px]">
          <p className="text-muted-foreground text-[10px] mb-2 font-semibold uppercase tracking-wider">{label}</p>
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex justify-between text-xs mb-1.5 items-center">
              <span className="font-medium text-muted-foreground">{entry.name}</span>
              <span className="font-mono text-foreground font-bold">₹{Number(entry.value).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )
    }
    return null
  }

  return (
    <Card className="bg-card border border-border rounded-xl shadow-xs">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Wallet size={15} className="text-primary" /> Collection Status (Outstanding vs Received)
        </CardTitle>
      </CardHeader>
      <CardContent className="h-[340px] p-5">
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={chartData} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} dy={10} />
            <YAxis
              stroke="var(--muted-foreground)"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => `₹${Math.round(val / 1000)}k`}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(128,128,128,0.08)' }} />
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
              formatter={(value) => <span className="text-muted-foreground font-medium ml-1">{value}</span>}
            />
            <Bar dataKey="Received" stackId="a" fill="var(--foreground)" barSize={32} radius={[0, 0, 0, 0]} />
            <Bar dataKey="Pending" stackId="a" fill="#71717a" barSize={32} radius={[0, 0, 0, 0]} />
            <Bar dataKey="Overdue" stackId="a" fill="#d4d4d8" radius={[4, 4, 0, 0]} barSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
