'use client'

import { useState } from 'react'
import { MilestoneConfig, MilestoneType } from '@/types/accounting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { formatCurrency, cn } from '@/lib/utils'
import { Plus, Trash2, Milestone, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react'

interface DynamicMilestoneStructureBuilderProps {
  structure: MilestoneConfig[]
  onChange: (newStructure: MilestoneConfig[]) => void
  monthlyPrice?: number
}

export function DynamicMilestoneStructureBuilder({
  structure,
  onChange,
  monthlyPrice = 0,
}: DynamicMilestoneStructureBuilderProps) {
  const [presetKey, setPresetKey] = useState<string>('custom')

  // Calculate allocation breakdown
  const stats = (() => {
    let allocatedPercent = 0
    let allocatedFixed = 0
    let hasRemainder = false

    for (const m of structure) {
      if (m.type === 'percent') allocatedPercent += Number(m.value) || 0
      if (m.type === 'fixed') allocatedFixed += Number(m.value) || 0
      if (m.type === 'remainder') hasRemainder = true
    }

    const price = monthlyPrice > 0 ? monthlyPrice : 0
    const fixedPercentEquiv = price > 0 ? (allocatedFixed / price) * 100 : 0
    const totalAllocatedPercent = Math.round((allocatedPercent + fixedPercentEquiv) * 100) / 100
    const remainingPercent = Math.max(0, Math.round((100 - totalAllocatedPercent) * 100) / 100)
    const remainingAmount = price > 0 ? Math.max(0, Math.round((price * (remainingPercent / 100)) * 100) / 100) : 0

    return {
      allocatedPercent,
      allocatedFixed,
      hasRemainder,
      totalAllocatedPercent,
      remainingPercent,
      remainingAmount,
      isBalanced: hasRemainder || Math.abs(totalAllocatedPercent - 100) < 0.05,
    }
  })()

  // Apply Presets
  const applyPreset = (key: string) => {
    setPresetKey(key)
    if (key === '50-50') {
      onChange([
        { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
        { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
      ])
    } else if (key === '100-upfront') {
      onChange([
        { name: 'Full 100% Upfront Retainer', type: 'percent', value: 100, day_offset: 1 },
      ])
    } else if (key === '3-way') {
      onChange([
        { name: 'Milestone 1 - Kickoff Advance (33%)', type: 'percent', value: 33, day_offset: 1 },
        { name: 'Milestone 2 - Mid-Month Sprint (33%)', type: 'percent', value: 33, day_offset: 15 },
        { name: 'Milestone 3 - Delivery & Sign-off (34%)', type: 'remainder', day_offset: 28 },
      ])
    } else if (key === '40-30-30') {
      onChange([
        { name: 'Milestone 1 - Advance Retainer (40%)', type: 'percent', value: 40, day_offset: 1 },
        { name: 'Milestone 2 - Intermediate Milestone (30%)', type: 'percent', value: 30, day_offset: 15 },
        { name: 'Milestone 3 - Final Settlement (30%)', type: 'remainder', day_offset: 28 },
      ])
    }
  }

  // Row operations
  const updateRow = (index: number, updates: Partial<MilestoneConfig>) => {
    setPresetKey('custom')
    const copy = [...structure]
    copy[index] = { ...copy[index], ...updates }
    onChange(copy)
  }

  const addRow = () => {
    setPresetKey('custom')
    const count = structure.length + 1
    const newRow: MilestoneConfig = {
      name: `Milestone ${count}`,
      type: structure.some((s) => s.type === 'remainder') ? 'percent' : 'remainder',
      value: 25,
      day_offset: Math.min(28, count * 7),
    }
    onChange([...structure, newRow])
  }

  const deleteRow = (index: number) => {
    if (structure.length <= 1) return
    setPresetKey('custom')
    const copy = structure.filter((_, i) => i !== index)
    onChange(copy)
  }

  return (
    <div className="space-y-3 p-3.5 rounded-lg border border-border/80 bg-muted/20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Milestone className="w-4 h-4 text-primary" />
          <Label className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Payment Milestone Structure (Dynamic)
          </Label>
        </div>

        {/* Quick Presets Dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-500" />
            Preset:
          </span>
          <select
            value={presetKey}
            onChange={(e) => applyPreset(e.target.value)}
            className="h-7 text-xs rounded-md bg-background border border-border px-2 text-foreground focus:outline-hidden"
          >
            <option value="custom">Custom Dynamic</option>
            <option value="50-50">50% / 50% (Day 1 & Day 15)</option>
            <option value="100-upfront">100% Upfront (Day 1)</option>
            <option value="3-way">3-Way Split (33% / 33% / 34%)</option>
            <option value="40-30-30">40% / 30% / 30%</option>
          </select>
        </div>
      </div>

      {/* Dynamic Rows */}
      <div className="space-y-2">
        {structure.map((item, idx) => {
          const isRemainder = item.type === 'remainder'
          let calculatedApprox = 0
          if (monthlyPrice > 0) {
            if (item.type === 'percent') {
              calculatedApprox = Math.round(((monthlyPrice * (item.value || 0)) / 100) * 100) / 100
            } else if (item.type === 'fixed') {
              calculatedApprox = item.value || 0
            } else if (item.type === 'remainder') {
              calculatedApprox = stats.remainingAmount
            }
          }

          return (
            <div
              key={idx}
              className="p-2.5 rounded-md border border-border/60 bg-background/90 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-xs"
            >
              {/* Milestone Name */}
              <div className="flex-1 min-w-[130px]">
                <Input
                  value={item.name}
                  onChange={(e) => updateRow(idx, { name: e.target.value })}
                  placeholder="Milestone title..."
                  className="h-8 text-xs bg-card"
                  required
                />
              </div>

              {/* Type Select */}
              <div className="w-full sm:w-28">
                <select
                  value={item.type}
                  onChange={(e) => updateRow(idx, { type: e.target.value as MilestoneType })}
                  className="w-full h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground focus:outline-hidden"
                >
                  <option value="percent">% of Total</option>
                  <option value="fixed">Fixed (₹)</option>
                  <option value="remainder">Remainder</option>
                </select>
              </div>

              {/* Value Input */}
              <div className="w-full sm:w-24">
                <Input
                  type="number"
                  step="any"
                  min="0"
                  disabled={isRemainder}
                  value={isRemainder ? '' : item.value || ''}
                  onChange={(e) => updateRow(idx, { value: parseFloat(e.target.value) || 0 })}
                  placeholder={isRemainder ? 'Auto Rem.' : item.type === 'percent' ? '%' : '₹'}
                  className={cn("h-8 text-xs font-mono bg-card", isRemainder && "opacity-60 italic")}
                />
              </div>

              {/* Day Offset (Day of Month) */}
              <div className="w-full sm:w-24 flex items-center gap-1">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Day:</span>
                <Input
                  type="number"
                  min="1"
                  max="28"
                  value={item.day_offset}
                  onChange={(e) => updateRow(idx, { day_offset: parseInt(e.target.value, 10) || 1 })}
                  className="h-8 text-xs font-mono w-14 bg-card"
                  title="Day of month when this milestone is scheduled (1 - 28)"
                  required
                />
              </div>

              {/* Approx Value Display */}
              {monthlyPrice > 0 && (
                <div className="hidden lg:block w-20 text-right font-mono text-[11px] text-muted-foreground shrink-0">
                  {formatCurrency(calculatedApprox)}
                </div>
              )}

              {/* Delete Button */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={structure.length <= 1}
                onClick={() => deleteRow(idx)}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive shrink-0 self-end sm:self-center"
                title="Remove milestone step"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          )
        })}
      </div>

      {/* Add Row Button & Status Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-border/40">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addRow}
          className="h-7 text-xs font-semibold px-2.5 gap-1 border-dashed hover:border-primary text-primary"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Milestone Step</span>
        </Button>

        <div className="flex items-center gap-2 text-xs">
          {stats.isBalanced ? (
            <Badge
              variant="outline"
              className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[11px] gap-1 font-semibold"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>100% Fully Distributed</span>
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 text-[11px] gap-1 font-semibold"
            >
              <AlertCircle className="w-3 h-3" />
              <span>Allocated: {stats.totalAllocatedPercent}% ({stats.remainingPercent}% unallocated)</span>
            </Badge>
          )}

          {monthlyPrice > 0 && (
            <span className="font-mono text-xs text-muted-foreground">
              Rate: {formatCurrency(monthlyPrice)}/mo
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
