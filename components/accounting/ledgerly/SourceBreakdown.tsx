'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { PieChart as PieChartIcon, Users, Building2 } from 'lucide-react'

const COLORS = ['#f4f4f5', '#a1a1aa', '#71717a', '#52525b', '#3f3f46']
const DEPT_COLORS: Record<string, string> = {
  Content: '#f4f4f5',
  Development: '#a1a1aa',
  Other: '#52525b',
}

interface SourceBreakdownProps {
  data: Array<{
    amount: number
    status: string
    category?: string
    client_name?: string
    department?: string
  }>
}

function DonutCardContent({
  items,
  emptyLabel,
  getColor,
}: {
  items: Array<{ name: string; value: number }>
  emptyLabel: string
  getColor: (name: string, index: number) => string
}) {
  const total = items.reduce((sum, i) => sum + i.value, 0)

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-popover text-popover-foreground border border-border px-2.5 py-2 rounded-lg shadow-lg">
          <p className="text-muted-foreground text-[10px] mb-0.5 font-medium">{payload[0].name}</p>
          <p className="text-foreground text-xs font-bold font-mono">
            ₹{Number(payload[0].value || 0).toLocaleString('en-IN')}
          </p>
        </div>
      )
    }
    return null
  }

  if (items.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
        {emptyLabel}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full justify-between gap-3">
      <div className="h-[168px] w-full shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={items}
              cx="50%"
              cy="50%"
              innerRadius={48}
              outerRadius={68}
              paddingAngle={4}
              dataKey="value"
              stroke="none"
            >
              {items.map((item, index) => (
                <Cell key={`${item.name}-${index}`} fill={getColor(item.name, index)} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-2 overflow-y-auto pr-0.5">
        {items.map((item, index) => {
          const share = total > 0 ? (item.value / total) * 100 : 0
          return (
            <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: getColor(item.name, index) }}
                />
                <span className="text-muted-foreground truncate" title={item.name}>
                  {item.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] text-muted-foreground/80 tabular-nums">
                  {share.toFixed(0)}%
                </span>
                <span className="font-semibold text-foreground font-mono tabular-nums">
                  ₹{item.value.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function SourceBreakdown({ data }: SourceBreakdownProps) {
  const serviceMap: Record<string, number> = {}
  const clientMap: Record<string, number> = {}
  const departmentMap: Record<string, number> = {}

  data.forEach((item) => {
    if (item.status !== 'RECEIVED') return
    const amount = Number(item.amount) || 0
    const service = item.category || 'Uncategorized'
    serviceMap[service] = (serviceMap[service] || 0) + amount

    const client = item.client_name || 'Unknown Client'
    clientMap[client] = (clientMap[client] || 0) + amount

    const department = item.department || 'Other'
    departmentMap[department] = (departmentMap[department] || 0) + amount
  })

  const toChartData = (map: Record<string, number>) =>
    Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)

  const rankedClients = Object.entries(clientMap)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)

  const totalClientRevenue = rankedClients.reduce((sum, c) => sum + c.value, 0)
  const topClientRevenue = rankedClients[0]?.value || 1

  const serviceData = toChartData(serviceMap)
  const departmentData = toChartData(departmentMap)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* 1. Revenue by Client — Ranked List */}
      <Card className="bg-card border border-border rounded-xl shadow-xs py-0 gap-0">
        <CardHeader className="px-5 py-4 border-b border-border flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Users size={15} className="text-primary" /> Revenue by Client
          </CardTitle>
          <span className="text-[11px] font-medium text-muted-foreground">
            {rankedClients.length} {rankedClients.length === 1 ? 'client' : 'clients'}
          </span>
        </CardHeader>
        <CardContent className="h-[340px] p-5 overflow-y-auto">
          {rankedClients.length === 0 ? (
            <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
              No client revenue data
            </div>
          ) : (
            <div className="space-y-3.5">
              {rankedClients.map((client, index) => {
                const share = totalClientRevenue > 0 ? (client.value / totalClientRevenue) * 100 : 0
                const barWidth = Math.max(4, (client.value / topClientRevenue) * 100)
                return (
                  <div key={client.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] font-semibold text-muted-foreground">
                          {index + 1}
                        </span>
                        <span className="font-medium text-foreground truncate" title={client.name}>
                          {client.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {share.toFixed(0)}%
                        </span>
                        <span className="font-semibold text-foreground font-mono tabular-nums">
                          ₹{client.value.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-foreground/80 transition-all"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Revenue by Service */}
      <Card className="bg-card border border-border rounded-xl shadow-xs py-0 gap-0">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <PieChartIcon size={15} className="text-primary" /> Revenue by Service
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[340px] p-5">
          <DonutCardContent
            items={serviceData}
            emptyLabel="No service revenue data"
            getColor={(_, i) => COLORS[i % COLORS.length]}
          />
        </CardContent>
      </Card>

      {/* 3. Revenue by Department */}
      <Card className="bg-card border border-border rounded-xl shadow-xs py-0 gap-0">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Building2 size={15} className="text-primary" /> Revenue by Department
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[340px] p-5">
          <DonutCardContent
            items={departmentData}
            emptyLabel="No department revenue data"
            getColor={(name, i) => DEPT_COLORS[name] || COLORS[i % COLORS.length]}
          />
        </CardContent>
      </Card>
    </div>
  )
}
