'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts'
import { PieChart as PieChartIcon } from 'lucide-react'

const COLORS = ['var(--foreground)', '#71717a', '#a1a1aa', '#52525b', '#d4d4d8', '#3f3f46']

interface SourceBreakdownProps {
  data: Array<{
    amount: number
    status: string
    category?: string
    client_name?: string
  }>
}

export function SourceBreakdown({ data }: SourceBreakdownProps) {
  const serviceMap: Record<string, number> = {}
  const clientMap: Record<string, number> = {}

  data.forEach((item) => {
    if (item.status !== 'RECEIVED') return
    const amount = Number(item.amount) || 0
    const service = item.category || 'Uncategorized'
    serviceMap[service] = (serviceMap[service] || 0) + amount

    const client = item.client_name || 'Unknown Client'
    clientMap[client] = (clientMap[client] || 0) + amount
  })

  const toChartData = (map: Record<string, number>) =>
    Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)

  const serviceData = toChartData(serviceMap)
  const clientData = toChartData(clientMap)

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-popover text-popover-foreground border border-border p-2.5 rounded-lg shadow-lg">
          <p className="text-muted-foreground text-[10px] mb-1 font-medium">{payload[0].name}</p>
          <p className="text-foreground text-sm font-bold">₹{Number(payload[0].value || 0).toLocaleString()}</p>
        </div>
      )
    }
    return null
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card className="bg-card border border-border rounded-xl shadow-xs">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <PieChartIcon size={15} className="text-primary" /> Revenue by Service
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[340px] p-5">
          {serviceData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-zinc-500 text-sm">
              No service revenue data
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={serviceData}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                >
                  {serviceData.map((_, index) => (
                    <Cell key={`svc-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  layout="vertical"
                  verticalAlign="middle"
                  align="right"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '11px' }}
                  formatter={(value) => <span className="text-zinc-500 font-medium ml-1">{value}</span>}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border border-border rounded-xl shadow-xs">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <PieChartIcon size={15} className="text-primary" /> Revenue by Client
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[340px] p-5">
          {clientData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-zinc-500 text-sm">
              No client revenue data
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={clientData}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                >
                  {clientData.map((_, index) => (
                    <Cell key={`cli-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  layout="vertical"
                  verticalAlign="middle"
                  align="right"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '11px' }}
                  formatter={(value) => <span className="text-zinc-500 font-medium ml-1">{value}</span>}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
