'use client'

import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format } from 'date-fns'
import { getLedgerlyPerformanceTrendAction, type LedgerlyBarPoint } from '@/lib/actions/ledgerly-accounting'

interface IncomeExpenseBarChartProps {
  from?: Date
  to?: Date
  initialData?: LedgerlyBarPoint[]
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const inc = Number(payload[0]?.value || 0)
    const exp = Number(payload[1]?.value || 0)
    const net = inc - exp
    return (
      <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-xl shadow-xl min-w-[140px]">
        <p className="text-muted-foreground text-[10px] mb-1.5 uppercase tracking-wider font-bold">{label}</p>
        <div className="space-y-1">
          <p className="text-popover-foreground text-xs font-bold flex items-center justify-between gap-3">
            <span className="text-muted-foreground font-medium">In</span>
            <span>₹{inc.toLocaleString('en-IN')}</span>
          </p>
          <p className="text-muted-foreground text-xs font-bold flex items-center justify-between gap-3">
            <span className="font-medium">Out</span>
            <span>₹{exp.toLocaleString('en-IN')}</span>
          </p>
          <div className="h-px bg-border/70 my-1" />
          <p className="text-xs font-bold flex items-center justify-between gap-3">
            <span className="text-muted-foreground font-medium">Net</span>
            <span className={net >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
              {net >= 0 ? '+' : '-'}₹{Math.abs(net).toLocaleString('en-IN')}
            </span>
          </p>
        </div>
      </div>
    )
  }
  return null
}

export function IncomeExpenseBarChart({ from, to, initialData }: IncomeExpenseBarChartProps) {
  const [data, setData] = useState<LedgerlyBarPoint[]>(initialData || [])
  const [isLoading, setIsLoading] = useState(!initialData)

  useEffect(() => {
    if (initialData && !from && !to) {
      setData(initialData)
      setIsLoading(false)
      return
    }

    let active = true
    const fetchData = async () => {
      setIsLoading(true)
      const fromStr = from ? format(from, 'yyyy-MM-dd') : undefined
      const toStr = to ? format(to, 'yyyy-MM-dd') : undefined
      const res = await getLedgerlyPerformanceTrendAction(fromStr, toStr)
      if (active && res.success && res.data) {
        setData(res.data)
      }
      if (active) setIsLoading(false)
    }

    fetchData()
    return () => {
      active = false
    }
  }, [from, to, initialData])

  if (isLoading) {
    return <div className="h-full min-h-[250px] w-full flex items-center justify-center text-xs text-muted-foreground">Loading chart...</div>
  }

  const displayData = data.some((d) => d.income > 0 || d.expense > 0)
    ? data
    : [{ name: 'No Data', income: 0, expense: 0 }]

  return (
    <div className="flex-1 w-full h-full min-h-[260px]">
      <ResponsiveContainer width="100%" height="100%" minHeight={260}>
        <BarChart data={displayData} barGap={4} maxBarSize={22} margin={{ top: 10, right: 8, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} opacity={0.6} />
          <XAxis
            dataKey="name"
            stroke="var(--border)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)' }}
            dy={10}
          />
          <YAxis
            width={56}
            stroke="var(--border)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)' }}
            tickFormatter={(value) => `₹${Math.round(value / 1000)}k`}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: 'rgba(148, 163, 184, 0.08)', stroke: 'none', radius: 8 }}
          />
          <Bar
            dataKey="income"
            name="Income"
            fill="var(--primary)"
            radius={[4, 4, 0, 0]}
            activeBar={{ fillOpacity: 0.88 }}
          />
          <Bar
            dataKey="expense"
            name="Expense"
            fill="var(--muted-foreground)"
            fillOpacity={0.35}
            radius={[4, 4, 0, 0]}
            activeBar={{ fillOpacity: 0.6 }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
