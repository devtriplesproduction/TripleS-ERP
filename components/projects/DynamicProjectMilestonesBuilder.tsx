'use client'

import { useState } from 'react'
import { ProjectMilestoneConfig, ProjectMilestoneType } from '@/types/project-management'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { formatCurrency, cn } from '@/lib/utils'
import { Plus, Trash2, Milestone, Sparkles, CheckCircle2, AlertCircle, Calendar } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown, DropdownOption } from '@/components/ui/Dropdown'

const PRESET_OPTIONS: DropdownOption[] = [
  { value: 'custom', label: 'Custom Milestones' },
  { value: '50-50', label: '50% / 50% (Kickoff & Delivery)' },
  { value: '40-30-30', label: '40% / 30% / 30% (3 Stages)' },
  { value: '3-way', label: '3-Way Split (33% / 33% / 34%)' },
  { value: '100-upfront', label: '100% Upfront Retainer' },
]

interface DynamicProjectMilestonesBuilderProps {
  milestones: ProjectMilestoneConfig[]
  onChange: (milestones: ProjectMilestoneConfig[]) => void
  totalBudget?: number
  currency?: string
}

export function DynamicProjectMilestonesBuilder({
  milestones,
  onChange,
  totalBudget = 0,
  currency = 'INR',
}: DynamicProjectMilestonesBuilderProps) {
  const [presetKey, setPresetKey] = useState<string>('custom')

  // Calculate allocation breakdown
  const stats = (() => {
    let allocatedPercent = 0
    let allocatedFixed = 0
    let hasRemainder = false

    for (const m of milestones) {
      if (m.type === 'percent') allocatedPercent += Number(m.value) || 0
      if (m.type === 'fixed') allocatedFixed += Number(m.value) || 0
      if (m.type === 'remainder') hasRemainder = true
    }

    const budget = totalBudget > 0 ? totalBudget : 0
    const fixedPercentEquiv = budget > 0 ? (allocatedFixed / budget) * 100 : 0
    const totalAllocatedPercent = Math.round((allocatedPercent + fixedPercentEquiv) * 100) / 100
    const remainingPercent = Math.max(0, Math.round((100 - totalAllocatedPercent) * 100) / 100)
    const remainingAmount = budget > 0 ? Math.max(0, Math.round((budget * (remainingPercent / 100)) * 100) / 100) : 0
    const totalCalculatedAmount = budget > 0 ? Math.round((allocatedFixed + (budget * (allocatedPercent / 100)) + (hasRemainder ? remainingAmount : 0)) * 100) / 100 : 0

    return {
      allocatedPercent,
      allocatedFixed,
      hasRemainder,
      totalAllocatedPercent,
      remainingPercent,
      remainingAmount,
      totalCalculatedAmount,
      isBalanced: hasRemainder || Math.abs(totalAllocatedPercent - 100) < 0.05,
      isOverallocated: totalAllocatedPercent > 100.05,
    }
  })()

  const makeMilestoneId = (idx: number) =>
    `ms-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`

  // Apply Presets
  const applyPreset = (key: string) => {
    setPresetKey(key)
    if (key === '50-50') {
      onChange([
        { id: makeMilestoneId(0), name: 'Milestone 1 - Upfront Kickoff (50%)', type: 'percent', value: 50, day_offset: 1 },
        { id: makeMilestoneId(1), name: 'Milestone 2 - Deliverable & Final Sign-off (50%)', type: 'remainder', day_offset: 30 },
      ])
    } else if (key === '100-upfront') {
      onChange([
        { id: makeMilestoneId(0), name: 'Full 100% Upfront Retainer', type: 'percent', value: 100, day_offset: 1 },
      ])
    } else if (key === '3-way') {
      onChange([
        { id: makeMilestoneId(0), name: 'Milestone 1 - Kickoff & System Architecture (33%)', type: 'percent', value: 33, day_offset: 1 },
        { id: makeMilestoneId(1), name: 'Milestone 2 - Beta Release & QA Review (33%)', type: 'percent', value: 33, day_offset: 15 },
        { id: makeMilestoneId(2), name: 'Milestone 3 - Production Deployment & Sign-off (34%)', type: 'remainder', day_offset: 30 },
      ])
    } else if (key === '40-30-30') {
      onChange([
        { id: makeMilestoneId(0), name: 'Milestone 1 - Advance Retainer & Design (40%)', type: 'percent', value: 40, day_offset: 1 },
        { id: makeMilestoneId(1), name: 'Milestone 2 - Functional Modules Delivery (30%)', type: 'percent', value: 30, day_offset: 20 },
        { id: makeMilestoneId(2), name: 'Milestone 3 - Final Handover & Commissioning (30%)', type: 'remainder', day_offset: 45 },
      ])
    }
  }

  // Row operations
  const updateRow = (index: number, updates: Partial<ProjectMilestoneConfig>) => {
    setPresetKey('custom')
    const copy = [...milestones]
    copy[index] = { ...copy[index], ...updates }
    onChange(copy)
  }

  const addRow = () => {
    setPresetKey('custom')
    const count = milestones.length + 1
    const newRow: ProjectMilestoneConfig = {
      id: makeMilestoneId(milestones.length),
      name: `Milestone ${count}`,
      type: milestones.some((s) => s.type === 'remainder') ? 'percent' : 'remainder',
      value: 25,
      day_offset: Math.min(60, count * 15),
    }
    onChange([...milestones, newRow])
  }

  const deleteRow = (index: number) => {
    if (milestones.length <= 1) return
    setPresetKey('custom')
    const copy = milestones.filter((_, i) => i !== index)
    onChange(copy)
  }

  const formatMilestoneCurrency = (amount: number) => {
    if (currency === 'INR' || !currency) {
      return formatCurrency(amount)
    }
    return `${currency} ${amount.toLocaleString()}`
  }

  return (
    <div className="space-y-3 p-3.5 rounded-xl border border-border/70 bg-secondary/20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Milestone className="w-4 h-4 text-primary" />
          <Label className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Project Milestones & Deliverables
          </Label>
        </div>

        {/* Quick Presets Dropdown */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
            <Sparkles className="w-3 h-3 text-amber-500" />
            Preset:
          </span>
          <div className="w-[190px] sm:w-[220px]">
            <Dropdown
              value={presetKey}
              onChange={applyPreset}
              options={PRESET_OPTIONS}
              className="w-full space-y-0"
              buttonClassName="h-7 text-xs bg-background border-border text-foreground px-2"
              align="right"
            />
          </div>
        </div>
      </div>

      {/* Dynamic Rows */}
      <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5 custom-scrollbar">
        {milestones.length === 0 ? (
          <div className="text-center py-5 border border-dashed border-border/80 rounded-lg bg-card/40 space-y-2">
            <Milestone className="w-6 h-6 text-muted-foreground/60 mx-auto" />
            <p className="text-xs text-muted-foreground">No milestones configured yet for this project.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => applyPreset('50-50')}
              className="h-7 text-xs font-medium"
            >
              Add Default 50-50 Milestones
            </Button>
          </div>
        ) : (
          milestones.map((item, idx) => {
            const isRemainder = item.type === 'remainder'
            let calculatedApprox = 0
            if (totalBudget > 0) {
              if (item.type === 'percent') {
                calculatedApprox = Math.round(((totalBudget * (item.value || 0)) / 100) * 100) / 100
              } else if (item.type === 'fixed') {
                calculatedApprox = item.value || 0
              } else if (item.type === 'remainder') {
                calculatedApprox = stats.remainingAmount
              }
            }

            return (
              <div
                key={idx}
                className="p-2.5 rounded-lg border border-border/60 bg-background/95 hover:border-border transition-colors flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-xs"
              >
                {/* Milestone Name */}
                <div className="flex-1 min-w-[140px]">
                  <Input
                    value={item.name}
                    onChange={(e) => updateRow(idx, { name: e.target.value })}
                    placeholder="e.g. Phase 1 - Architecture & Design"
                    className="h-8 text-xs bg-card"
                    required
                  />
                </div>

                {/* Type Dropdown */}
                <div className="w-full sm:w-32 shrink-0">
                  <Dropdown
                    value={item.type}
                    onChange={(val) => updateRow(idx, { type: val as ProjectMilestoneType })}
                    options={[
                      { value: 'percent', label: '% of Budget' },
                      { value: 'fixed', label: `Fixed (${currency === 'INR' ? '₹' : currency})` },
                      { value: 'remainder', label: 'Remainder' },
                    ]}
                    className="w-full space-y-0"
                    buttonClassName="h-8 text-xs bg-card border-border px-2"
                  />
                </div>

                {/* Value Input */}
                <div className="w-full sm:w-24 shrink-0">
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    disabled={isRemainder}
                    value={isRemainder ? '' : item.value || ''}
                    onChange={(e) => updateRow(idx, { value: parseFloat(e.target.value) || 0 })}
                    placeholder={isRemainder ? 'Auto Rem.' : item.type === 'percent' ? '%' : currency === 'INR' ? '₹' : '$'}
                    className={cn('h-8 text-xs font-mono bg-card', isRemainder && 'opacity-60 italic')}
                  />
                </div>

                {/* Target Due Date */}
                <div className="w-full sm:w-36 shrink-0">
                  <DatePicker
                    value={item.due_date || ''}
                    onChange={(date) => updateRow(idx, { due_date: date || null })}
                    placeholder="Target date"
                    className="h-8 text-xs bg-card"
                  />
                </div>

                {/* Calculated Approx Value Display */}
                {totalBudget > 0 && (
                  <div className="w-24 text-right font-mono text-[11px] font-semibold text-foreground shrink-0 self-center">
                    {formatMilestoneCurrency(calculatedApprox)}
                  </div>
                )}

                {/* Delete Button */}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={milestones.length <= 1}
                  onClick={() => deleteRow(idx)}
                  className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive shrink-0 self-end sm:self-center cursor-pointer"
                  title="Remove milestone step"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            )
          })
        )}
      </div>

      {/* Add Row Button & Status Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-border/40">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addRow}
          className="h-7 text-xs font-semibold px-2.5 gap-1 border-dashed hover:border-primary text-primary cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Milestone Step</span>
        </Button>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {stats.isOverallocated ? (
            <Badge
              variant="outline"
              className="bg-destructive/10 text-destructive border-destructive/30 text-[11px] gap-1 font-semibold"
            >
              <AlertCircle className="w-3 h-3" />
              <span>Exceeds Budget: {stats.totalAllocatedPercent}%</span>
            </Badge>
          ) : stats.isBalanced ? (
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

          {totalBudget > 0 && (
            <span className="font-mono text-xs text-muted-foreground">
              Budget: {formatMilestoneCurrency(totalBudget)}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
