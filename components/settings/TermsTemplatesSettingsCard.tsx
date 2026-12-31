'use client'

import { useState, useMemo } from 'react'
import { toast } from 'sonner'
import { FileText, Plus, Pencil, Trash2, Star, CheckCircle2, Search } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Dropdown } from '@/components/ui/Dropdown'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  getTermsTemplatesAction,
  upsertTermsTemplateAction,
  deleteTermsTemplateAction,
} from '@/lib/actions/accounting-terms'
import type {
  AccountingTermsTemplate,
  AccountingTermsTemplateType,
} from '@/types/accounting'
import { cn } from '@/lib/utils'

interface TermsTemplatesSettingsCardProps {
  initialTemplates: AccountingTermsTemplate[]
}

const TYPE_LABELS: Record<string, string> = {
  PAYMENT: 'Payment',
  MILESTONE: 'Milestone',
  RETAINER: 'Retainer',
  DELIVERY: 'Delivery',
  TAX: 'Tax',
  GENERAL: 'General',
  CUSTOM: 'Custom',
}

function formatTypeLabel(val: string): string {
  return TYPE_LABELS[val] || val
}

const BASE_FILTER_PILLS: Array<{ key: string; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'PAYMENT', label: 'Payment' },
  { key: 'MILESTONE', label: 'Milestone' },
  { key: 'RETAINER', label: 'Retainer' },
  { key: 'DELIVERY', label: 'Delivery' },
  { key: 'GENERAL', label: 'General' },
]

const BASE_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'PAYMENT', label: 'Payment' },
  { value: 'MILESTONE', label: 'Milestone' },
  { value: 'RETAINER', label: 'Retainer' },
  { value: 'DELIVERY', label: 'Delivery' },
  { value: 'TAX', label: 'Tax' },
  { value: 'GENERAL', label: 'General' },
  { value: 'CUSTOM', label: 'Custom' },
]

const CREATE_NEW_TYPE_VALUE = '__CREATE_NEW_TYPE__'

export function TermsTemplatesSettingsCard({
  initialTemplates,
}: TermsTemplatesSettingsCardProps) {
  const [templates, setTemplates] = useState<AccountingTermsTemplate[]>(initialTemplates)
  const [typeFilter, setTypeFilter] = useState<'ALL' | AccountingTermsTemplateType>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<AccountingTermsTemplate | null>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountingTermsTemplateType>('PAYMENT')
  const [isCreatingCustomType, setIsCreatingCustomType] = useState(false)
  const [customTypeInput, setCustomTypeInput] = useState('')
  const [content, setContent] = useState('')
  const [isDefault, setIsDefault] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<AccountingTermsTemplate | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const customTemplateTypes = useMemo(() => {
    const known = new Set(BASE_TYPE_OPTIONS.map((o) => o.value))
    const extras: string[] = []
    for (const t of templates) {
      if (t.type && !known.has(t.type) && !extras.includes(t.type)) {
        extras.push(t.type)
      }
    }
    return extras
  }, [templates])

  const filterPills = useMemo(() => {
    const knownKeys = new Set(BASE_FILTER_PILLS.map((p) => p.key))
    const extraPills = customTemplateTypes
      .filter((t) => !knownKeys.has(t))
      .map((t) => ({ key: t, label: formatTypeLabel(t) }))
    return [...BASE_FILTER_PILLS, ...extraPills]
  }, [customTemplateTypes])

  const typeOptions = useMemo(() => {
    const extras = customTemplateTypes.map((t) => ({ value: t, label: formatTypeLabel(t) }))
    return [
      ...BASE_TYPE_OPTIONS,
      ...extras,
      { value: CREATE_NEW_TYPE_VALUE, label: '+ Create New Type...' },
    ]
  }, [customTemplateTypes])

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return templates.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false
      if (q && !t.name.toLowerCase().includes(q) && !t.content.toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [templates, typeFilter, searchQuery])

  const refreshTemplates = async () => {
    const res = await getTermsTemplatesAction()
    if (res.success && res.data) {
      setTemplates(res.data)
    }
  }

  const openNewModal = () => {
    setEditingTemplate(null)
    setName('')
    setType('PAYMENT')
    setIsCreatingCustomType(false)
    setCustomTypeInput('')
    setContent('')
    setIsDefault(false)
    setIsModalOpen(true)
  }

  const openEditModal = (tpl: AccountingTermsTemplate) => {
    setEditingTemplate(tpl)
    setName(tpl.name)
    setType(tpl.type)
    setIsCreatingCustomType(false)
    setCustomTypeInput('')
    setContent(tpl.content)
    setIsDefault(tpl.is_default)
    setIsModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Template name is required')
      return
    }
    const finalType = isCreatingCustomType ? customTypeInput.trim() : type
    if (!finalType) {
      toast.error('Template type is required')
      return
    }
    if (!content.trim()) {
      toast.error('Terms & Conditions content is required')
      return
    }

    setIsSaving(true)
    try {
      const res = await upsertTermsTemplateAction({
        id: editingTemplate?.id,
        name: name.trim(),
        type: finalType,
        content: content.trim(),
        is_default: isDefault,
        is_active: editingTemplate?.is_active ?? true,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to save template')
        return
      }
      toast.success(editingTemplate ? 'Template updated' : 'Template created')
      setIsModalOpen(false)
      await refreshTemplates()
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggleDefault = async (tpl: AccountingTermsTemplate) => {
    setTogglingId(tpl.id)
    try {
      const res = await upsertTermsTemplateAction({
        id: tpl.id,
        name: tpl.name,
        type: tpl.type,
        content: tpl.content,
        is_default: !tpl.is_default,
        is_active: tpl.is_active,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to update default status')
        return
      }
      toast.success(
        !tpl.is_default
          ? `"${tpl.name}" set as default for new invoices`
          : `Removed default flag from "${tpl.name}"`
      )
      await refreshTemplates()
    } finally {
      setTogglingId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      const res = await deleteTermsTemplateAction(deleteTarget.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete template')
        return
      }
      toast.success(`Deleted "${deleteTarget.name}"`)
      setDeleteTarget(null)
      await refreshTemplates()
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <Card size="sm" className="md:col-span-2 !bg-card border border-border rounded-xl shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-xl flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                Terms &amp; Conditions Templates
              </CardTitle>
              <CardDescription className="mt-1">
                Create reusable payment, delivery, and billing terms templates for invoices.
              </CardDescription>
            </div>

            <Button
              type="button"
              onClick={openNewModal}
              className="w-full sm:w-auto h-9 btn-primary-glow"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              New Template
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Toolbar: Search + Filter Pills */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative w-full lg:w-72">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates..."
                className="h-9 pl-8 text-xs"
              />
            </div>

            <div className="flex w-full lg:w-auto overflow-x-auto no-scrollbar items-center min-h-9 p-1 rounded-xl bg-muted/40 border border-border/60 gap-1">
              {filterPills.map((pill) => {
                const count =
                  pill.key === 'ALL'
                    ? templates.length
                    : templates.filter((t) => t.type === pill.key).length
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setTypeFilter(pill.key)}
                    className={cn(
                      'shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 h-7 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer',
                      typeFilter === pill.key
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {pill.label} ({count})
                  </button>
                )
              })}
            </div>
          </div>

          {/* Templates Grid */}
          {filteredTemplates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 bg-muted/15 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No templates in this category</p>
              <p className="text-xs text-muted-foreground mt-1">
                Click &ldquo;New Template&rdquo; to create a reusable Terms &amp; Conditions block.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className={cn(
                    'bg-background/50 rounded-xl p-4 flex flex-col justify-between gap-3 border transition-colors',
                    tpl.is_default ? 'border-primary/40' : 'border-border/70'
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-sm font-semibold text-foreground truncate">
                            {tpl.name}
                          </h4>
                          <Badge variant="outline" className="text-[10px] font-medium px-1.5 py-0">
                            {formatTypeLabel(tpl.type)}
                          </Badge>
                          {tpl.is_default && (
                            <Badge className="text-[10px] font-semibold px-1.5 py-0 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              <CheckCircle2 className="w-2.5 h-2.5 mr-1" />
                              Default
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={cn(
                            'h-7 w-7',
                            tpl.is_default
                              ? 'text-amber-500 hover:text-amber-600'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                          title={tpl.is_default ? 'Remove Default' : 'Set as Default'}
                          disabled={togglingId === tpl.id}
                          onClick={() => handleToggleDefault(tpl)}
                        >
                          <Star
                            className={cn('h-3.5 w-3.5', tpl.is_default && 'fill-amber-500')}
                          />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          title="Edit Template"
                          onClick={() => openEditModal(tpl)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Delete Template"
                          onClick={() => setDeleteTarget(tpl)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-3 leading-relaxed">
                      {tpl.content}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      {tpl.is_default
                        ? 'Auto-selected on new invoices'
                        : 'Optional checkbox in Create Invoice'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleDefault(tpl)}
                      disabled={togglingId === tpl.id}
                      className="text-primary hover:underline font-medium cursor-pointer"
                    >
                      {tpl.is_default ? 'Unset Default' : 'Set Default'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Template Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[520px] bg-card border-border text-foreground rounded-2xl p-5 sm:p-6 gap-3">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-lg font-bold">
              {editingTemplate ? 'Edit Terms Template' : 'New Terms Template'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Template Name *
                </Label>
                <Input
                  className="h-9"
                  placeholder="e.g. Payment Terms"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Template Type *
                  </Label>
                  {isCreatingCustomType && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingCustomType(false)
                        setCustomTypeInput('')
                      }}
                      className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                    >
                      Choose Existing
                    </button>
                  )}
                </div>
                {isCreatingCustomType ? (
                  <Input
                    className="h-9"
                    placeholder="e.g. Warranty, SLA, IP Rights"
                    value={customTypeInput}
                    onChange={(e) => setCustomTypeInput(e.target.value)}
                    autoFocus
                    required
                  />
                ) : (
                  <Dropdown
                    value={type}
                    onChange={(val) => {
                      if (val === CREATE_NEW_TYPE_VALUE) {
                        setIsCreatingCustomType(true)
                        setCustomTypeInput('')
                      } else {
                        setType(val as AccountingTermsTemplateType)
                      }
                    }}
                    options={typeOptions}
                    buttonClassName="w-full h-9 text-sm"
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Terms &amp; Conditions Content *
              </Label>
              <Textarea
                rows={5}
                placeholder="Enter reusable terms & conditions text..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="text-sm rounded-lg min-h-[116px] resize-none"
                required
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <Checkbox
                checked={isDefault}
                onCheckedChange={(checked) => setIsDefault(Boolean(checked))}
              />
              <span className="text-xs font-medium text-foreground">
                Use as default on new invoices
              </span>
            </label>

            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-center gap-2.5 pt-4 border-t border-border">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto h-9"
                onClick={() => setIsModalOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="w-full sm:w-auto h-9 btn-primary-glow"
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save Template'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Terms Template"
        description={`Are you sure you want to delete "${deleteTarget?.name || ''}"? Already-created invoices will keep their saved terms snapshot.`}
        confirmText="Delete Template"
        variant="danger"
        isLoading={isDeleting}
      />
    </>
  )
}
