'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  JournalEntry,
  LedgerAccount,
  JournalEntryStatus,
} from '@/types/accounting'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { createJournalEntryAction, updateJournalEntryAction, getCostCenters } from '@/lib/actions/accounting'
import { getProjects } from '@/lib/actions/projects'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import { Plus, Trash2, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react'

interface JournalLineFormItem {
  id: string
  account_id: string
  description: string
  debit: string
  credit: string
  reference_notes: string
  project_id?: string
  cost_center_id?: string
}

interface JournalEntryModalProps {
  isOpen: boolean
  onClose: () => void
  entryToEdit?: JournalEntry | null
  ledgerAccounts: LedgerAccount[]
  onSuccess: (entry: JournalEntry) => void
}

export function JournalEntryModal({
  isOpen,
  onClose,
  entryToEdit,
  ledgerAccounts,
  onSuccess,
}: JournalEntryModalProps) {
  const [entryDate, setEntryDate] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [campaignProject, setCampaignProject] = useState('')
  const [projectId, setProjectId] = useState<string>('')
  const [costCenterId, setCostCenterId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string }>>([])
  const [costCentersList, setCostCentersList] = useState<Array<{ id: string; name: string }>>([])
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<JournalEntryStatus>('Posted')
  const [lines, setLines] = useState<JournalLineFormItem[]>([
    { id: '1', account_id: '', description: '', debit: '0', credit: '0', reference_notes: '' },
    { id: '2', account_id: '', description: '', debit: '0', credit: '0', reference_notes: '' },
  ])
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Filter only active accounts
  const activeAccounts = useMemo(() => {
    return ledgerAccounts.filter((a) => a.status === 'Active')
  }, [ledgerAccounts])

  useEffect(() => {
    if (!isOpen) return
    async function loadData() {
      try {
        const [projRes, ccRes] = await Promise.all([getProjects(), getCostCenters()])
        if (projRes.success && projRes.data) {
          setProjectsList(projRes.data.map((p) => ({ id: p.id, name: p.name })))
        }
        if (ccRes.success && ccRes.data) {
          setCostCentersList(ccRes.data.map((cc) => ({ id: cc.id, name: `${cc.name} (${cc.department})` })))
        }
      } catch (err) {
        console.error('[JournalEntryModal] Error loading reference data:', err)
      }
    }
    loadData()
  }, [isOpen])

  useEffect(() => {
    if (entryToEdit) {
      setEntryDate(entryToEdit.entry_date)
      setReferenceNumber(entryToEdit.reference_number || '')
      setCampaignProject(entryToEdit.campaign_project || '')
      setProjectId(entryToEdit.lines[0]?.project_id || '')
      setCostCenterId(entryToEdit.lines[0]?.cost_center_id || '')
      setDescription(entryToEdit.description)
      setStatus(entryToEdit.status)
      setLines(
        entryToEdit.lines.map((l, idx) => ({
          id: l.id || `line-${idx}`,
          account_id: l.account_id,
          description: l.description || '',
          debit: (l.debit || 0).toString(),
          credit: (l.credit || 0).toString(),
          reference_notes: l.reference_notes || '',
          project_id: l.project_id || undefined,
          cost_center_id: l.cost_center_id || undefined,
        }))
      )
    } else {
      setEntryDate(new Date().toISOString().slice(0, 10))
      setReferenceNumber('')
      setCampaignProject('')
      setProjectId('')
      setCostCenterId('')
      setDescription('')
      setStatus('Posted')
      setLines([
        { id: '1', account_id: '', description: '', debit: '0', credit: '0', reference_notes: '' },
        { id: '2', account_id: '', description: '', debit: '0', credit: '0', reference_notes: '' },
      ])
    }
  }, [entryToEdit, isOpen])

  const totals = useMemo(() => {
    let debits = 0
    let credits = 0
    for (const l of lines) {
      const d = parseFloat(l.debit) || 0
      const c = parseFloat(l.credit) || 0
      debits += d
      credits += c
    }
    debits = Math.round(debits * 100) / 100
    credits = Math.round(credits * 100) / 100
    const difference = Math.round(Math.abs(debits - credits) * 100) / 100
    const isBalanced = difference === 0 && debits > 0
    return { debits, credits, difference, isBalanced }
  }, [lines])

  const handleLineChange = (id: string, field: keyof JournalLineFormItem, value: string) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line

        const updated = { ...line, [field]: value }
        // Auto-clear opposing side if positive number entered
        if (field === 'debit' && parseFloat(value) > 0) {
          updated.credit = '0'
        } else if (field === 'credit' && parseFloat(value) > 0) {
          updated.debit = '0'
        }
        return updated
      })
    )
  }

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        account_id: '',
        description: '',
        debit: '0',
        credit: '0',
        reference_notes: '',
      },
    ])
  }

  const handleRemoveLine = (id: string) => {
    if (lines.length <= 2) {
      toast.error('A journal entry must contain at least 2 lines')
      return
    }
    setLines((prev) => prev.filter((l) => l.id !== id))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!entryDate) {
      toast.error('Entry Date is required')
      return
    }
    if (!description.trim()) {
      toast.error('Narration / Description is required')
      return
    }

    // Validate each line
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (!l.account_id) {
        toast.error(`Line ${i + 1}: Account must be selected`)
        return
      }
      const d = parseFloat(l.debit) || 0
      const c = parseFloat(l.credit) || 0
      if (d === 0 && c === 0) {
        toast.error(`Line ${i + 1}: Either Debit or Credit amount must be entered`)
        return
      }
    }

    if (status === 'Posted' && !totals.isBalanced) {
      toast.error(
        `Total Debits (${formatCurrency(totals.debits)}) must equal Total Credits (${formatCurrency(totals.credits)}) to post entry.`
      )
      return
    }

    setIsSubmitting(true)
    try {
      const formattedLines = lines.map((l) => {
        const acc = ledgerAccounts.find((a) => a.id === l.account_id)
        return {
          account_id: l.account_id,
          account_name: acc ? acc.account_name : '',
          account_code: acc ? acc.account_code : '',
          description: l.description.trim() || null,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
          reference_notes: l.reference_notes.trim() || null,
          project_id: l.project_id || (projectId || null),
          cost_center_id: l.cost_center_id || (costCenterId || null),
        }
      })

      if (entryToEdit) {
        const res = await updateJournalEntryAction({
          id: entryToEdit.id,
          entry_date: entryDate,
          reference_number: referenceNumber.trim() || null,
          campaign_project: campaignProject.trim() || null,
          description: description.trim(),
          status,
          lines: formattedLines,
        })

        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to update journal entry')
          return
        }

        toast.success('Journal entry updated successfully')
        onSuccess(res.data)
        onClose()
      } else {
        const res = await createJournalEntryAction({
          entry_date: entryDate,
          reference_number: referenceNumber.trim() || null,
          campaign_project: campaignProject.trim() || null,
          description: description.trim(),
          status,
          lines: formattedLines,
        })

        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to create journal entry')
          return
        }

        toast.success(`Journal entry ${res.data.entry_number} recorded successfully`)
        onSuccess(res.data)
        onClose()
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto bg-card text-card-foreground border-border">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            {entryToEdit ? `Edit Journal Entry (${entryToEdit.entry_number})` : 'Create Journal Voucher'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Header Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="entryDate">Entry Date *</Label>
              <Input
                id="entryDate"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="referenceNumber">Ref / Cheque #</Label>
              <Input
                id="referenceNumber"
                placeholder="e.g. INV-1042 / UTR"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="projectId">Project Dimension</Label>
              <Select
                value={projectId || 'none'}
                onValueChange={(val: string | null) => {
                  const safeVal = val && val !== 'none' ? val : ''
                  setProjectId(safeVal)
                  const match = projectsList.find((p) => p.id === safeVal)
                  if (match) setCampaignProject(match.name)
                }}
                disabled={isSubmitting}
              >
                <SelectTrigger id="projectId">
                  <SelectValue placeholder="No Project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Project</SelectItem>
                  {projectsList.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="costCenterId">Cost Center</Label>
              <Select
                value={costCenterId || 'none'}
                onValueChange={(val: string | null) => setCostCenterId(val && val !== 'none' ? val : '')}
                disabled={isSubmitting}
              >
                <SelectTrigger id="costCenterId">
                  <SelectValue placeholder="No Cost Center" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Cost Center</SelectItem>
                  {costCentersList.map((cc) => (
                    <SelectItem key={cc.id} value={cc.id}>
                      {cc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="campaignProject">Project / Tag</Label>
              <Input
                id="campaignProject"
                placeholder="e.g. SEO Retainer"
                value={campaignProject}
                onChange={(e) => setCampaignProject(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status">Posting Mode</Label>
              <Select
                value={status}
                onValueChange={(val) => {
                  if (val) setStatus(val as JournalEntryStatus)
                }}
                disabled={isSubmitting}
              >
                <SelectTrigger id="status">
                  <SelectValue placeholder="Select mode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Posted">Post to Ledger</SelectItem>
                  <SelectItem value="Draft">Save as Draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Narration / Primary Memo *</Label>
            <Textarea
              id="description"
              placeholder="e.g. Being monthly office rent paid for November via bank transfer..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              rows={2}
              required
            />
          </div>

          {/* Compound Journal Lines */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold">Accounting Lines (Debit / Credit)</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddLine}
                disabled={isSubmitting}
                className="h-8 text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Add Line
              </Button>
            </div>

            <div className="border border-border rounded-lg overflow-hidden bg-background">
              <div className="grid grid-cols-12 gap-2 p-2.5 bg-muted/50 text-xs font-semibold text-muted-foreground border-b border-border">
                <div className="col-span-4">Account *</div>
                <div className="col-span-3">Line Description</div>
                <div className="col-span-2 text-right">Debit (₹)</div>
                <div className="col-span-2 text-right">Credit (₹)</div>
                <div className="col-span-1 text-center">Action</div>
              </div>

              <div className="divide-y divide-border">
                {lines.map((line, idx) => (
                  <div key={line.id} className="grid grid-cols-12 gap-2 p-2 items-center">
                    <div className="col-span-4">
                      <Select
                        value={line.account_id}
                        onValueChange={(val) => handleLineChange(line.id, 'account_id', val || '')}
                        disabled={isSubmitting}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select Account..." />
                        </SelectTrigger>
                        <SelectContent className="max-h-64">
                          {activeAccounts.map((a) => (
                            <SelectItem key={a.id} value={a.id} className="text-xs">
                              <span className="font-mono text-primary font-semibold mr-1.5">
                                {a.account_code}
                              </span>
                              {a.account_name} ({a.account_type})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="col-span-3">
                      <Input
                        placeholder="Line note..."
                        value={line.description}
                        onChange={(e) => handleLineChange(line.id, 'description', e.target.value)}
                        disabled={isSubmitting}
                        className="h-9 text-xs"
                      />
                    </div>

                    <div className="col-span-2">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={line.debit}
                        onChange={(e) => handleLineChange(line.id, 'debit', e.target.value)}
                        disabled={isSubmitting}
                        className="h-9 text-xs text-right font-mono"
                      />
                    </div>

                    <div className="col-span-2">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={line.credit}
                        onChange={(e) => handleLineChange(line.id, 'credit', e.target.value)}
                        disabled={isSubmitting}
                        className="h-9 text-xs text-right font-mono"
                      />
                    </div>

                    <div className="col-span-1 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        disabled={lines.length <= 2 || isSubmitting}
                        onClick={() => handleRemoveLine(line.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Balancing Verification Bar */}
          <div
            className={cn(
              'p-3 rounded-lg border flex flex-col sm:flex-row items-center justify-between gap-3',
              totals.isBalanced
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
            )}
          >
            <div className="flex items-center gap-2">
              {totals.isBalanced ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0" />
              )}
              <span className="text-sm font-semibold">
                {totals.isBalanced
                  ? 'Double-Entry In Balance'
                  : `Out of Balance by ${formatCurrency(totals.difference)}`}
              </span>
            </div>

            <div className="flex items-center gap-6 font-mono text-sm">
              <div>
                <span className="text-xs text-muted-foreground mr-1">Total Debit:</span>
                <span className="font-bold text-foreground">{formatCurrency(totals.debits)}</span>
              </div>
              <div>
                <span className="text-xs text-muted-foreground mr-1">Total Credit:</span>
                <span className="font-bold text-foreground">{formatCurrency(totals.credits)}</span>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || (status === 'Posted' && !totals.isBalanced)}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {status === 'Posted' ? 'Post Journal Entry' : 'Save Draft'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
