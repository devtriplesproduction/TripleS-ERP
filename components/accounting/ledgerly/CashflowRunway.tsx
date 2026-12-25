'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Activity } from 'lucide-react'
import { format, parseISO } from 'date-fns'

interface CashflowRunwayProps {
  income: Array<{ amount: number; date: string; status: string }>
  expenses: Array<{ amount: number; date: string; status: string }>
  totalLiquidity: number
}

export function CashflowRunway({ income, expenses, totalLiquidity }: CashflowRunwayProps) {
  const monthlyStats: Record<string, { date: Date; inflow: number; burn: number }> = {}
  const getMonthKey = (dateStr: string) => format(parseISO(dateStr), 'yyyy-MM')

  income.forEach((item) => {
    if (item.status !== 'RECEIVED') return
    const key = getMonthKey(item.date)
    if (!monthlyStats[key]) monthlyStats[key] = { date: new Date(item.date), inflow: 0, burn: 0 }
    monthlyStats[key].inflow += Number(item.amount)
  })

  expenses.forEach((item) => {
    if (item.status !== 'PAID') return
    const key = getMonthKey(item.date)
    if (!monthlyStats[key]) monthlyStats[key] = { date: new Date(item.date), inflow: 0, burn: 0 }
    monthlyStats[key].burn += Number(item.amount)
  })

  const chartData = Object.entries(monthlyStats)
    .map(([key, val]) => ({
      name: format(val.date, 'MMM'),
      fullDate: key,
      inflow: val.inflow,
      burn: val.burn,
      net: val.inflow - val.burn,
    }))
    .sort((a, b) => a.fullDate.localeCompare(b.fullDate))
    .slice(-6)

  const recentBurnMonths = chartData.slice(-3)
  const avgBurn =
    recentBurnMonths.length > 0
      ? recentBurnMonths.reduce((sum, m) => sum + m.burn, 0) / recentBurnMonths.length
      : 0

  const runwayMonths = avgBurn > 0 ? (Math.max(0, totalLiquidity) / avgBurn).toFixed(1) : '∞'

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length >= 3) {
      return (
        <div className="bg-popover text-popover-foreground border border-border p-3 rounded-lg shadow-lg min-w-[160px]">
          <p className="text-muted-foreground text-[10px] mb-2 font-semibold uppercase tracking-wider">{label}</p>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs items-center">
              <span className="text-foreground font-medium">Inflow</span>
              <span className="font-mono text-foreground font-bold">₹{Number(payload[0].value).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-xs items-center">
              <span className="text-muted-foreground font-medium">Burn</span>
              <span className="font-mono text-muted-foreground font-bold">₹{Number(payload[1].value).toLocaleString()}</span>
            </div>
            <div className="border-t border-border pt-1.5 flex justify-between text-xs items-center">
              <span className="text-primary font-medium">Net Flow</span>
              <span className="font-mono font-bold text-primary">
                {Number(payload[2].value) >= 0 ? '+' : ''}₹{Number(payload[2].value).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )
    }
    return null
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
      <div className="flex flex-col gap-6 lg:col-span-1">
        <Card className="bg-card border border-border rounded-xl shadow-xs flex-1 flex flex-col justify-between">
          <CardHeader className="px-5 py-4 pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Est. Runway
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-1">
            <div className="text-3xl font-extrabold text-foreground">
              {runwayMonths} <span className="text-sm font-medium text-muted-foreground ml-1">Months</span>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Time until cash depletion at current burn rate.
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs flex-1 flex flex-col justify-between">
          <CardHeader className="px-5 py-4 pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Avg. Monthly Burn
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-1">
            <div className="text-3xl font-extrabold text-primary">₹{(avgBurn / 1000).toFixed(1)}k</div>
            <p className="text-xs text-muted-foreground mt-2">
              Average expenses over the last 3 months.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card border border-border rounded-xl shadow-xs lg:col-span-2 flex flex-col">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Activity size={15} className="text-primary" /> Cashflow Health (Inflow vs Burn)
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[270px] px-5 pt-3 pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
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
              <Bar dataKey="inflow" name="Inflow" fill="var(--foreground)" barSize={22} radius={[4, 4, 0, 0]} />
              <Bar dataKey="burn" name="Burn" fill="#71717a" barSize={22} radius={[4, 4, 0, 0]} />
              <Line
                type="monotone"
                dataKey="net"
                name="Net Flow"
                stroke="var(--foreground)"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3.5, fill: 'var(--card)', stroke: 'var(--foreground)', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  )
}
