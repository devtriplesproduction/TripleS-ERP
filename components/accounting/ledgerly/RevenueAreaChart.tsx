'use client'

import { useEffect, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getLedgerlyForecastAction, type LedgerlyForecastPoint } from '@/lib/actions/ledgerly-accounting'

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-popover border border-border p-3 rounded-xl shadow-xl backdrop-blur-md">
        <p className="text-muted-foreground text-[10px] mb-1 uppercase tracking-wider font-bold">{label}</p>
        <div className="space-y-1">
          <p className="text-popover-foreground text-xs font-bold">
            Expected In: <span className="text-emerald-600 dark:text-emerald-400">₹{Number(payload[0].value || 0).toLocaleString('en-IN')}</span>
          </p>
          <p className="text-muted-foreground text-xs font-bold">
            Expected Out: <span>₹{Number(payload[1].value || 0).toLocaleString('en-IN')}</span>
          </p>
          <div className="h-px bg-border my-1" />
          <p className="underline underline-offset-4 text-[10px] text-muted-foreground font-medium">
            Forward Ledger Based
          </p>
        </div>
      </div>
    )
  }
  return null
}

export function RevenueAreaChart({ range = '30' }: { range?: string }) {
  const [data, setData] = useState<LedgerlyForecastPoint[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    const fetchData = async () => {
      setIsLoading(true)
      const res = await getLedgerlyForecastAction(parseInt(range, 10) || 30)
      if (active && res.success && res.data) {
        setData(res.data)
      }
      if (active) setIsLoading(false)
    }
    fetchData()
    return () => {
      active = false
    }
  }, [range])

  if (isLoading) {
    return (
      <div className="h-full w-full min-h-[300px] flex items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <div className="h-5 w-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Syncing Ledger...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 w-full h-full min-h-[260px]">
      <ResponsiveContainer width="100%" height="100%" minHeight={260}>
        <AreaChart data={data} margin={{ top: 12, right: 20, left: 20, bottom: 4 }}>
          <defs>
            <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--muted-foreground)" stopOpacity={0.14} />
              <stop offset="95%" stopColor="var(--muted-foreground)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} opacity={0.6} />
          <XAxis
            dataKey="name"
            stroke="var(--border)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)' }}
            dy={6}
          />
          <YAxis hide domain={[0, 'auto']} />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="income"
            stroke="var(--primary)"
            strokeWidth={2.5}
            fillOpacity={1}
            fill="url(#colorIncome)"
            animationDuration={1500}
          />
          <Area
            type="monotone"
            dataKey="expense"
            stroke="var(--muted-foreground)"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#colorExpense)"
            animationDuration={2000}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
