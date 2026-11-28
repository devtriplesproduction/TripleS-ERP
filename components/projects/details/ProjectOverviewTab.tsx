'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Project, Task, ProjectTeamMemberStats, ProjectActivity } from '@/types/project-management'
import { getProjectFinancialSummaryAction } from '@/lib/actions/accounting'
import { updateProjectAction } from '@/lib/actions/projects'
import { ProjectFinancialSummary } from '@/types/accounting'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Target, FileText, CheckCircle2, Clock, Activity, Calendar, Users, Pencil, IndianRupee, Milestone, Trash2, Loader2, Check, X } from 'lucide-react'
import { formatProjectServices } from '@/lib/constants/project-services'
import dayjs from 'dayjs'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

function TruncatedText({ text, maxLines = 4 }: { text: string; maxLines?: number }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const isLong = text.length > 200 || text.split('\n').length > maxLines

  if (!isLong) {
    return <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{text}</p>
  }

  return (
    <div>
      <p
        className={cn(
          "text-sm text-foreground leading-relaxed whitespace-pre-wrap",
          !isExpanded && (maxLines === 3 ? "line-clamp-3" : "line-clamp-4")
        )}
      >
        {text}
      </p>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="text-xs font-semibold text-primary hover:underline mt-1.5 inline-flex items-center gap-1 cursor-pointer select-none"
      >
        {isExpanded ? 'Show less' : 'Show more'}
      </button>
    </div>
  )
}

function EditCardIconButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-7 w-7 rounded-lg border border-border/80 bg-secondary/40 hover:bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
      title={label}
      aria-label={label}
    >
      <Pencil className="h-3.5 w-3.5" />
    </button>
  )
}

function InlineEditableCardField({
  value,
  placeholder,
  emptyFallbackText,
  textareaAriaLabel,
  isEditing,
  draftValue,
  isSaving,
  onDraftChange,
  onSave,
  onCancel,
}: {
  value: string | null | undefined
  placeholder: string
  emptyFallbackText: string
  textareaAriaLabel: string
  isEditing: boolean
  draftValue: string
  isSaving: boolean
  onDraftChange: (next: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  if (isEditing) {
    return (
      <div className="space-y-3">
        <Textarea
          value={draftValue}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={placeholder}
          aria-label={textareaAriaLabel}
          rows={4}
          disabled={isSaving}
          className="resize-y min-h-[96px] text-sm leading-relaxed"
        />
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={isSaving}
            className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onSave}
            disabled={isSaving}
            className="h-8 px-3 text-xs font-semibold cursor-pointer gap-1.5"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </Button>
        </div>
      </div>
    )
  }

  return value ? (
    <TruncatedText text={value} maxLines={4} />
  ) : (
    <span className="text-muted-foreground italic text-xs">{emptyFallbackText}</span>
  )
}

interface ProjectOverviewTabProps {
  project: Project
  totalOperationalHours: number
  tasks: Task[]
  teamStats: ProjectTeamMemberStats[]
  activities: ProjectActivity[]
  canEdit?: boolean
  canDelete?: boolean
  canViewBudget?: boolean
  onSelectTab?: (tab: string) => void
  onTaskClick?: (task: Task) => void
  onEditMembers?: () => void
  onDelete?: () => void
}

export function ProjectOverviewTab({
  project,
  totalOperationalHours,
  tasks,
  teamStats,
  activities,
  canEdit = false,
  canDelete = false,
  canViewBudget = false,
  onSelectTab,
  onTaskClick,
  onEditMembers,
  onDelete,
}: ProjectOverviewTabProps) {
  const router = useRouter()
  const summary = project.task_summary || { total: 0, done: 0, in_progress: 0, in_review: 0, todo: 0, on_hold: 0 }
  const activeTasks = tasks.filter(t => t.status === 'IN_PROGRESS' || t.status === 'IN_REVIEW').slice(0, 5)
  const recentActivities = activities.slice(0, 5)

  const [financeSummary, setFinanceSummary] = useState<ProjectFinancialSummary | null>(null)
  const [savedOverrides, setSavedOverrides] = useState<{
    description?: { base: string | null | undefined; value: string | null }
    objective?: { base: string | null | undefined; value: string | null }
  }>({})
  const [isEditingDescription, setIsEditingDescription] = useState(false)
  const [isEditingObjective, setIsEditingObjective] = useState(false)
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [objectiveDraft, setObjectiveDraft] = useState('')
  const [savingField, setSavingField] = useState<'description' | 'objective' | null>(null)

  const descriptionText =
    savedOverrides.description && savedOverrides.description.base === project.description
      ? savedOverrides.description.value
      : project.description
  const objectiveText =
    savedOverrides.objective && savedOverrides.objective.base === project.objective
      ? savedOverrides.objective.value
      : project.objective

  const handleStartEdit = (field: 'description' | 'objective') => {
    if (!canEdit) return
    if (field === 'description') {
      setDescriptionDraft(descriptionText || '')
      setIsEditingDescription(true)
    } else {
      setObjectiveDraft(objectiveText || '')
      setIsEditingObjective(true)
    }
  }

  const handleCancelEdit = (field: 'description' | 'objective') => {
    if (savingField === field) return
    if (field === 'description') {
      setDescriptionDraft(descriptionText || '')
      setIsEditingDescription(false)
    } else {
      setObjectiveDraft(objectiveText || '')
      setIsEditingObjective(false)
    }
  }

  const handleSaveField = async (field: 'description' | 'objective') => {
    if (!canEdit || savingField) return
    const rawValue = field === 'description' ? descriptionDraft : objectiveDraft
    if (rawValue.length > 5000) {
      toast.error(
        field === 'description'
          ? 'Description must be 5,000 characters or fewer.'
          : 'Objective must be 5,000 characters or fewer.'
      )
      return
    }

    setSavingField(field)
    try {
      const payload =
        field === 'description'
          ? { id: project.id, description: rawValue }
          : { id: project.id, objective: rawValue }

      const res = await updateProjectAction(payload)
      if (!res.success) {
        toast.error(res.error || `Failed to update project ${field}.`)
        return
      }

      const trimmed = rawValue.trim() || null
      if (field === 'description') {
        const nextVal = res.data?.description ?? trimmed
        setSavedOverrides((prev) => ({
          ...prev,
          description: { base: project.description, value: nextVal },
        }))
        setIsEditingDescription(false)
        toast.success('Project description updated.')
      } else {
        const nextVal = res.data?.objective ?? trimmed
        setSavedOverrides((prev) => ({
          ...prev,
          objective: { base: project.objective, value: nextVal },
        }))
        setIsEditingObjective(false)
        toast.success('Project objective updated.')
      }
      router.refresh()
    } catch (err: any) {
      toast.error(err?.message || `Failed to update project ${field}.`)
    } finally {
      setSavingField(null)
    }
  }

  useEffect(() => {
    if (!canViewBudget) {
      setFinanceSummary(null)
      return
    }
    async function fetchFinance() {
      try {
        const res = await getProjectFinancialSummaryAction(project.id)
        if (res.success && res.data) {
          setFinanceSummary(res.data)
        }
      } catch { }
    }
    fetchFinance()
  }, [project.id, canViewBudget])

  // Progress based on Execution Checklist items across project tasks (falls back to task ratio if no checklists)
  const totalChecklist = tasks.reduce((sum, t) => sum + (t.checklist_total ?? t.checklist?.length ?? 0), 0)
  const completedChecklist = tasks.reduce((sum, t) => sum + (t.checklist_completed ?? t.checklist?.filter(c => c.is_completed).length ?? 0), 0)
  const calculatedProgress = totalChecklist > 0
    ? Math.round((completedChecklist / totalChecklist) * 100)
    : (project.progress || (summary.total > 0 ? Math.round((summary.done / summary.total) * 100) : 0))

  return (
    <div className="space-y-4">
      <h3 className="text-2xl font-bold tracking-tight text-foreground">
        Project Overview
      </h3>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">

        {/* LEFT / MAIN COLUMN: Description & Scope (above Recent Activity, same width) */}
        <div className="lg:col-span-2 space-y-3">

          {/* Description & Scope */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Description & Scope
              </CardTitle>
              {canEdit && !isEditingDescription && (
                <EditCardIconButton
                  label="Edit Description & Scope"
                  onClick={() => handleStartEdit('description')}
                />
              )}
            </CardHeader>
            <CardContent className="pt-4 text-sm text-foreground leading-relaxed">
              <InlineEditableCardField
                value={descriptionText}
                placeholder="Enter project description & scope..."
                emptyFallbackText="No description provided for this project."
                textareaAriaLabel="Project Description & Scope"
                isEditing={isEditingDescription}
                draftValue={descriptionDraft}
                isSaving={savingField === 'description'}
                onDraftChange={setDescriptionDraft}
                onSave={() => handleSaveField('description')}
                onCancel={() => handleCancelEdit('description')}
              />
              {project.notes && (
                <div className="mt-3 pt-3 border-t border-border/50">
                  <span className="font-semibold text-xs text-muted-foreground uppercase tracking-wider block mb-1">Additional Notes</span>
                  <TruncatedText text={project.notes} maxLines={3} />
                </div>
              )}
              <div className="mt-4 pt-3 border-t border-border/50 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="font-semibold text-muted-foreground uppercase tracking-wider block mb-1">Services</span>
                  <span className="text-foreground font-medium">{formatProjectServices(project.services)}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground uppercase tracking-wider block mb-1">Department</span>
                  <span className="text-foreground font-medium">{project.department || '-'}</span>
                </div>
              </div>
              {canDelete && onDelete && (
                <div className="mt-4 pt-3 border-t border-border/50 flex justify-end">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={onDelete}
                    className="h-8 px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Project</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                Recent Activity
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 px-4 pb-4 space-y-4">
              {recentActivities.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-2">No recent activity.</div>
              ) : (
                <div className="space-y-4">
                  {recentActivities.map(act => (
                    <div key={act.id} className="flex gap-3">
                      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 border border-border">
                        <Activity className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                      <div className="space-y-0.5 flex-1 pt-0.5">
                        <p className="text-sm text-foreground">
                          <span className="font-semibold">{act.user_profile ? `${act.user_profile.first_name || ''}` : 'System'}</span> {act.activity_type.replace(/_/g, ' ').toLowerCase()}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {dayjs(act.created_at).fromNow()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Active Tasks */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Active Tasks
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 p-0">
              {activeTasks.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">No active tasks currently.</div>
              ) : (
                <div className="divide-y divide-border/50">
                  {activeTasks.map(t => (
                    <div
                      key={t.id}
                      onClick={() => onTaskClick?.(t)}
                      className="p-4 hover:bg-secondary/20 transition-colors flex items-center justify-between gap-4 cursor-pointer group"
                    >
                      <div className="space-y-1 overflow-hidden">
                        <div className="font-semibold text-sm text-foreground truncate">{t.title}</div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {t.due_date ? dayjs(t.due_date).format('DD MMM') : 'No date'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex items-center -space-x-1.5">
                          {(t.assignees || []).slice(0, 3).map((a, idx) => (
                            <Avatar key={idx} className="h-6 w-6 border border-card bg-secondary text-[10px]">
                              {a.profile?.profile_photo && <AvatarImage src={a.profile.profile_photo} />}
                              <AvatarFallback>{(a.profile?.first_name || 'U').charAt(0)}</AvatarFallback>
                            </Avatar>
                          ))}
                        </div>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 bg-background">{t.priority}</Badge>
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5 font-medium">{t.status.replace('_', ' ')}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Project Objective (above Project Health, same width) */}
        <div className="space-y-3">
          {/* Project Objective */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                Project Objective
              </CardTitle>
              {canEdit && !isEditingObjective && (
                <EditCardIconButton
                  label="Edit Project Objective"
                  onClick={() => handleStartEdit('objective')}
                />
              )}
            </CardHeader>
            <CardContent className="pt-4 text-sm text-foreground leading-relaxed">
              <InlineEditableCardField
                value={objectiveText}
                placeholder="Enter project objective..."
                emptyFallbackText="No primary objective stated for this project."
                textareaAriaLabel="Project Objective"
                isEditing={isEditingObjective}
                draftValue={objectiveDraft}
                isSaving={savingField === 'objective'}
                onDraftChange={setObjectiveDraft}
                onSave={() => handleSaveField('objective')}
                onCancel={() => handleCancelEdit('objective')}
              />
            </CardContent>
          </Card>

          {/* Allocated Budget Card (Admin / Super Admin only) */}
          {canViewBudget && (
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-primary" />
                <span>Allocated Budget</span>
              </CardTitle>
              <div className="flex items-center gap-2">
                {financeSummary && financeSummary.budget_utilization_pct !== undefined && (
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold px-2 py-0 border',
                      financeSummary.budget_utilization_pct >= 100
                        ? 'bg-destructive/10 text-destructive border-destructive/30'
                        : financeSummary.budget_utilization_pct >= 80
                          ? 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                          : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                    )}
                  >
                    {financeSummary.budget_utilization_pct}% Utilized
                  </Badge>
                )}
                {project.allocated_budget !== undefined && project.allocated_budget !== null && project.allocated_budget > 0 && (
                  <Badge variant="outline" className="text-[10px] font-mono px-2 py-0 border-border">
                    {project.budget_currency || 'INR'}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-sm">
              {(project.allocated_budget !== undefined && project.allocated_budget !== null && project.allocated_budget > 0) || (project.milestones && project.milestones.length > 0) ? (
                <>
                  {project.allocated_budget !== undefined && project.allocated_budget !== null && project.allocated_budget > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-2xl font-bold font-mono text-foreground tracking-tight">
                            {project.budget_currency === 'INR' || !project.budget_currency ? '₹' : ''}
                            {project.allocated_budget.toLocaleString('en-IN')}
                          </span>
                          {project.budget_currency && project.budget_currency !== 'INR' && (
                            <span className="text-xs font-semibold text-muted-foreground ml-1">{project.budget_currency}</span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-muted-foreground">Total Allocation</span>
                      </div>

                      {financeSummary && (
                        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/40">
                          <span>Actual Spent: <strong className="font-mono text-foreground">₹{financeSummary.total_expenses.toLocaleString('en-IN')}</strong></span>
                          <span>Remaining: <strong className={cn('font-mono', financeSummary.budget_remaining < 0 ? 'text-destructive' : 'text-emerald-500')}>₹{financeSummary.budget_remaining.toLocaleString('en-IN')}</strong></span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Category Breakdown (if present) */}
                  {project.budget_breakdown && project.budget_breakdown.length > 0 && (
                    <div className="pt-2 border-t border-border/50 space-y-2">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Category Allocation
                      </div>
                      <div className="space-y-1.5">
                        {project.budget_breakdown.map((item, idx) => {
                          const pct = project.allocated_budget && project.allocated_budget > 0
                            ? Math.round((item.amount / project.allocated_budget) * 100)
                            : 0
                          return (
                            <div key={idx} className="flex items-center justify-between text-xs">
                              <span className="text-muted-foreground truncate max-w-[150px]">{item.category}</span>
                              <div className="flex items-center gap-2 font-mono">
                                <span className="font-semibold text-foreground">
                                  {project.budget_currency === 'INR' || !project.budget_currency ? '₹' : ''}
                                  {item.amount.toLocaleString('en-IN')}
                                </span>
                                <span className="text-[10px] text-muted-foreground/80 w-8 text-right">({pct}%)</span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Project Milestones (if present) */}
                  {project.milestones && project.milestones.length > 0 && (
                    <div className="pt-2 border-t border-border/50 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        <span>Project Milestones</span>
                        <span>{project.milestones.length} Stages</span>
                      </div>
                      <div className="space-y-1.5">
                        {project.milestones.map((m, idx) => {
                          let approxVal = 0
                          if (project.allocated_budget && project.allocated_budget > 0) {
                            if (m.type === 'percent') {
                              approxVal = Math.round((project.allocated_budget * (m.value || 0)) / 100)
                            } else if (m.type === 'fixed') {
                              approxVal = m.value || 0
                            } else if (m.type === 'remainder') {
                              const allocatedSoFar = project.milestones!.reduce((sum, item) => {
                                if (item.type === 'percent') return sum + (project.allocated_budget! * (item.value || 0)) / 100
                                if (item.type === 'fixed') return sum + (item.value || 0)
                                return sum
                              }, 0)
                              approxVal = Math.max(0, project.allocated_budget - allocatedSoFar)
                            }
                          }
                          return (
                            <div key={idx} className="flex items-center justify-between text-xs p-1.5 rounded-md bg-secondary/30">
                              <div className="flex items-center gap-1.5 truncate max-w-[170px]">
                                <Milestone className="w-3 h-3 text-primary shrink-0" />
                                <span className="text-foreground font-medium truncate">{m.name}</span>
                              </div>
                              <div className="flex items-center gap-2 font-mono shrink-0">
                                {approxVal > 0 && (
                                  <span className="font-semibold text-foreground">
                                    {project.budget_currency === 'INR' || !project.budget_currency ? '₹' : ''}
                                    {approxVal.toLocaleString('en-IN')}
                                  </span>
                                )}
                                {m.type === 'percent' && (
                                  <span className="text-[10px] text-muted-foreground">({m.value}%)</span>
                                )}
                                {m.type === 'remainder' && (
                                  <span className="text-[10px] text-muted-foreground">(Rem.)</span>
                                )}
                                {m.due_date && (
                                  <span className="text-[10px] text-primary/80 font-sans">{dayjs(m.due_date).format('DD MMM')}</span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-muted-foreground italic text-xs py-1">
                  No budget or milestones allocated for this project.
                </div>
              )}
            </CardContent>
          </Card>
          )}

          {/* Project Health */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                Project Health
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-5 text-sm">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-medium">
                  <span className="text-muted-foreground">Progress</span>
                  <span>{calculatedProgress}%</span>
                </div>
                <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${calculatedProgress}%` }} />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-muted-foreground font-medium block">Deadline</span>
                <div className="flex items-center gap-2 font-medium">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span className={project.is_overdue ? 'text-destructive font-bold' : 'text-foreground'}>
                    {project.deadline ? dayjs(project.deadline).format('DD MMM YYYY') : 'Not set'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span>Project Members</span>
                <Badge variant="secondary" className="text-xs font-mono ml-1">{teamStats.length}</Badge>
              </CardTitle>
              {canEdit && onEditMembers && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onEditMembers}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer flex items-center gap-1 font-medium"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Edit</span>
                </Button>
              )}
            </CardHeader>
            <CardContent className="pt-4 px-4 pb-4">
              {teamStats.length === 0 ? (
                <div className="text-center text-xs text-muted-foreground py-4">
                  No project members assigned yet.
                </div>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  {teamStats.map((member: any) => {
                    const initials = member.name.slice(0, 2).toUpperCase()
                    const isManager = !!project.project_manager_id && member.userId === project.project_manager_id
                    return (
                      <div
                        key={member.userId}
                        className="flex items-center gap-2 py-1 px-3 bg-secondary/40 border border-border rounded-full text-xs shadow-2xs"
                      >
                        <Avatar className="h-6 w-6 border border-card bg-secondary text-[10px]">
                          {member.profilePhoto && <AvatarImage src={member.profilePhoto} alt={member.name} />}
                          <AvatarFallback>{initials}</AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-foreground truncate max-w-[140px]">{member.name}</span>
                        {isManager && (
                          <Badge variant="secondary" className="text-[9px] font-semibold px-1.5 py-0 h-4 bg-primary/15 text-primary border border-primary/30 rounded-full">
                            Manager
                          </Badge>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
