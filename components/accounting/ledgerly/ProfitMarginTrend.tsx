'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { TrendingUp } from 'lucide-react'
import { format, parseISO } from 'date-fns'

interface ProfitMarginTrendProps {
  income: Array<{ amount: number; date: string; status: string }>
  expenses: Array<{ amount: number; date: string; status: string }>
}

export function ProfitMarginTrend({ income, expenses }: ProfitMarginTrendProps) {
  const monthlyStats: Record<string, { date: Date; revenue: number; expense: number }> = {}
  const getMonthKey = (dateStr: string) => format(parseISO(dateStr), 'yyyy-MM')

  income.forEach((item) => {
    if (item.status !== 'RECEIVED') return
    const key = getMonthKey(item.date)
    if (!monthlyStats[key]) monthlyStats[key] = { date: new Date(item.date), revenue: 0, expense: 0 }
    monthlyStats[key].revenue += Number(item.amount)
  })

  expenses.forEach((item) => {
    if (item.status !== 'PAID') return
    const key = getMonthKey(item.date)
    if (!monthlyStats[key]) monthlyStats[key] = { date: new Date(item.date), revenue: 0, expense: 0 }
    monthlyStats[key].expense += Number(item.amount)
  })

  const chartData = Object.entries(monthlyStats)
    .map(([key, val]) => {
      const netProfit = val.revenue - val.expense
      const margin = val.revenue > 0 ? (netProfit / val.revenue) * 100 : 0
      return {
        name: format(val.date, 'MMM'),
        fullDate: key,
        Revenue: val.revenue,
        NetProfit: netProfit,
        Margin: parseFloat(margin.toFixed(1)),
      }
    })
    .sort((a, b) => a.fullDate.localeCompare(b.fullDate))
    .slice(-12)

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length >= 3) {
      return (
        <div className="bg-popover text-popover-foreground border border-border p-3 rounded-lg shadow-lg min-w-[160px]">
          <p className="text-muted-foreground text-[10px] mb-2 font-semibold uppercase tracking-wider">{label}</p>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs items-center">
              <span className="text-muted-foreground font-medium">Revenue</span>
              <span className="font-mono text-muted-foreground font-bold">₹{Number(payload[0].value).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-xs items-center">
              <span className="text-foreground font-medium">Net Profit</span>
              <span className="font-mono text-foreground font-bold">₹{Number(payload[1].value).toLocaleString()}</span>
            </div>
            <div className="border-t border-border pt-1.5 flex justify-between text-xs items-center">
              <span className="text-foreground font-medium">Margin</span>
              <span className="font-mono font-bold text-foreground">{payload[2].value}%</span>
            </div>
          </div>
        </div>
      )
    }
    return null
  }

  return (
    <Card className="bg-card border border-border rounded-xl shadow-xs">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
          <TrendingUp size={15} className="text-primary" /> Profitability & Efficiency Trend
        </CardTitle>
      </CardHeader>
      <CardContent className="h-[340px] p-5">
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={chartData} margin={{ top: 20, right: 20, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} dy={10} />
            <YAxis
              yAxisId="left"
              stroke="var(--muted-foreground)"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => `₹${Math.round(val / 1000)}k`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="var(--foreground)"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => `${val}%`}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(128,128,128,0.08)' }} />
            <Legend
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
              formatter={(value) => <span className="text-muted-foreground font-medium ml-1">{value}</span>}
            />
            <Bar yAxisId="left" dataKey="Revenue" fill="#71717a" barSize={22} radius={[4, 4, 0, 0]} />
            <Bar yAxisId="left" dataKey="NetProfit" name="Net Profit" fill="var(--foreground)" barSize={22} radius={[4, 4, 0, 0]} />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="Margin"
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={{ r: 3, fill: 'var(--card)', stroke: 'var(--foreground)', strokeWidth: 1.5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
