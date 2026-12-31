'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { Receipt, ShieldAlert, ArrowLeft, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { getTodayIST } from '@/lib/utils/date'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  INDIAN_STATE_GST_CODES,
  determineSupplyType,
  calculateLineItemTaxes,
  calculateDocumentTotals,
  validateGSTIN,
  extractStateCode,
} from '@/lib/utils/gst-calculator'
import { createInvoiceAction, issueInvoiceAction } from '@/lib/actions/accounting-documents'
import { getTermsTemplatesAction } from '@/lib/actions/accounting-terms'
import { getProjects } from '@/lib/actions/projects'
import type {
  Invoice,
  CreateInvoiceItemInput,
  InvoiceType,
  BankAccount,
  AccountingTermsTemplate,
} from '@/types/accounting'
import { AccountingWizardShell } from './AccountingWizardShell'
import { LineItemsEditor, type EditableLineItemBase } from './LineItemsEditor'

interface CreateInvoiceModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (invoice: Invoice) => void
  companyState?: string
  bankAccounts?: BankAccount[]
  existingClients?: Array<{ id: string; name: string; email?: string; location?: string }>
  termsTemplates?: AccountingTermsTemplate[]
}

const DEFAULT_LINE_ITEM: EditableLineItemBase = {
  id: 'inv-item-1',
  description: 'Media & Digital Production Retainer',
  hsn_sac: '',
  quantity: 1,
  unit: 'Month',
  rate: 50000,
  discount_rate: 0,
  gst_rate: 18,
}

const INVOICE_TYPE_OPTIONS = [
  { value: 'TAX_INVOICE', label: 'Tax Invoice (Regular GST)' },
  { value: 'PROFORMA', label: 'Proforma Invoice (Advance Estimate)' },
  { value: 'BILL_OF_SUPPLY', label: 'Bill of Supply (Exempt / Nil-Rated)' },
]

const GST_RATE_OPTIONS = [
  { value: '0', label: '0% (Exempt/Nil)' },
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18% (Standard)' },
  { value: '28', label: '28%' },
]

const UNIT_OPTIONS = [
  { value: 'Month', label: 'Month' },
  { value: 'Days', label: 'Days' },
  { value: 'Project', label: 'Project' },
  { value: 'Milestone', label: 'Milestone' },
]

export function CreateInvoiceModal({
  isOpen,
  onClose,
  onSuccess,
  companyState = '07-Delhi',
  bankAccounts = [],
  existingClients = [],
  termsTemplates = [],
}: CreateInvoiceModalProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('TAX_INVOICE')
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')
  const [clientGstin, setClientGstin] = useState('')
  const [billingAddress, setBillingAddress] = useState('')

  const [projectId, setProjectId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<
    Array<{ id: string; name: string; clientId?: string | null; clientName?: string }>
  >([])

  const [invoiceDate, setInvoiceDate] = useState(getTodayIST())
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 15)
    return d.toISOString().split('T')[0]
  })

  const [placeOfSupply, setPlaceOfSupply] = useState(companyState)
  const [reverseCharge, setReverseCharge] = useState(false)
  const [selectedBankId, setSelectedBankId] = useState<string>(bankAccounts[0]?.id || '')

  const [items, setItems] = useState<EditableLineItemBase[]>([{ ...DEFAULT_LINE_ITEM }])
  const [availableTemplates, setAvailableTemplates] = useState<AccountingTermsTemplate[]>(termsTemplates)
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([])
  const [termsAndConditions, setTermsAndConditions] = useState('')
  const [notes, setNotes] = useState('Thank you for choosing Triple S Production.')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [shouldIssueNow, setShouldIssueNow] = useState(true)

  // GSTIN live validation
  const gstinValidation = useMemo(() => {
    if (!clientGstin.trim()) return null
    return validateGSTIN(clientGstin)
  }, [clientGstin])

  // State mismatch warning
  const stateMismatchWarning = useMemo(() => {
    if (!gstinValidation || !gstinValidation.isValid || !gstinValidation.stateCode) return null
    const placeCode = extractStateCode(placeOfSupply)
    if (gstinValidation.stateCode !== placeCode) {
      return `Client GSTIN indicates State ${gstinValidation.stateCode} (${gstinValidation.stateName}), but Place of Supply is set to ${placeCode}. Please verify!`
    }
    return null
  }, [gstinValidation, placeOfSupply])

  // Reset form state whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setStep(1)
      setInvoiceType('TAX_INVOICE')
      setClientName('')
      setClientId(null)
      setIsCustomClient(false)
      setCustomClientInput('')
      setClientGstin('')
      setBillingAddress('')
      setProjectId('')
      setInvoiceDate(getTodayIST())
      const d = new Date()
      d.setDate(d.getDate() + 15)
      setDueDate(d.toISOString().split('T')[0])
      setPlaceOfSupply(companyState)
      setReverseCharge(false)
      setSelectedBankId(bankAccounts[0]?.id || '')
      setItems([{ ...DEFAULT_LINE_ITEM }])
      setNotes('Thank you for choosing Triple S Production.')
      setShouldIssueNow(true)

      const applyDefaults = (list: AccountingTermsTemplate[]) => {
        const defaults = list.filter((t) => t.is_active !== false && t.is_default)
        setSelectedTemplateIds(defaults.map((t) => t.id))
        const combined = defaults
          .map((t) => t.content.trim())
          .filter(Boolean)
          .filter((val, idx, arr) => arr.indexOf(val) === idx)
          .join('\n\n')
        setTermsAndConditions(combined)
      }

      if (termsTemplates.length > 0) {
        setAvailableTemplates(termsTemplates)
        applyDefaults(termsTemplates)
      }

      getTermsTemplatesAction({ activeOnly: true })
        .then((res) => {
          if (res.success && res.data) {
            setAvailableTemplates(res.data)
            applyDefaults(res.data)
          }
        })
        .catch(() => {})
    }
  }, [isOpen, companyState, bankAccounts, termsTemplates])

  // Load projects
  useEffect(() => {
    if (!isOpen) return
    async function fetchProjects() {
      try {
        const res = await getProjects()
        if (res.success && res.data) {
          setProjectsList(
            res.data.map((p) => ({
              id: p.id,
              name: p.name,
              clientId: (p as any).client_id || (p as any).clients?.id || null,
              clientName: (p as any).clients?.name || (p as any).client_name || '',
            }))
          )
        }
      } catch (err) {
        console.error('Failed to load projects for invoice:', err)
      }
    }
    fetchProjects()
  }, [isOpen])

  // Auto-set place of supply if GSTIN changes
  useEffect(() => {
    if (gstinValidation?.isValid && gstinValidation.stateCode && gstinValidation.stateName) {
      setPlaceOfSupply(`${gstinValidation.stateCode}-${gstinValidation.stateName}`)
    }
  }, [gstinValidation])

  const filteredProjects = useMemo(() => {
    const activeName = (isCustomClient ? customClientInput : clientName).trim().toLowerCase()
    if (!clientId && !activeName) return projectsList
    return projectsList.filter((p) => {
      if (clientId && p.clientId && p.clientId === clientId) return true
      if (activeName && (p.clientName || '').trim().toLowerCase() === activeName) return true
      return false
    })
  }, [projectsList, clientId, clientName, customClientInput, isCustomClient])

  // Derive supply type
  const supplyType = useMemo(() => {
    return determineSupplyType(placeOfSupply, companyState)
  }, [placeOfSupply, companyState])

  // Compute live line taxes and totals
  const lineResults = useMemo(() => {
    return items.map((it) => calculateLineItemTaxes(it, supplyType, reverseCharge))
  }, [items, supplyType, reverseCharge])

  const documentTotals = useMemo(() => {
    return calculateDocumentTotals(lineResults, true)
  }, [lineResults])

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: 'inv-item-' + (prev.length + 1) + '-' + Date.now(),
        description: '',
        hsn_sac: '',
        quantity: 1,
        unit: 'Nos',
        rate: 0,
        discount_rate: 0,
        gst_rate: invoiceType === 'BILL_OF_SUPPLY' ? 0 : 18,
      },
    ])
  }

  const handleRemoveItem = (idx: number) => {
    if (items.length <= 1) {
      toast.error('At least one line item is required.')
      return
    }
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleUpdateItem = (idx: number, patch: Partial<EditableLineItemBase>) => {
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)))
  }

  const stateOptions = Object.entries(INDIAN_STATE_GST_CODES).map(([code, name]) => ({
    value: `${code}-${name}`,
    label: `${code} - ${name}`,
  }))

  const clientDropdownOptions = [
    ...existingClients.map((c) => ({ value: c.name, label: c.name })),
    { value: '__CUSTOM__', label: '+ Enter New Client Name...' },
  ]

  const handleNextStep = () => {
    const finalClient = (isCustomClient ? customClientInput : clientName).trim()
    if (!finalClient) {
      toast.error('Please select or enter a client name.')
      return
    }
    setStep(2)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (step !== 2) return
    const finalClient = (isCustomClient ? customClientInput : clientName).trim()
    if (!finalClient) {
      toast.error('Client name is required.')
      return
    }

    if (items.some((it) => !it.description.trim() || it.rate <= 0)) {
      toast.error('All line items must have a description and a rate greater than 0.')
      return
    }

    const selectedBank = bankAccounts.find((b) => b.id === selectedBankId)

    setIsSubmitting(true)
    try {
      const formattedItems: CreateInvoiceItemInput[] = items.map((it) => ({
        description: it.description.trim(),
        hsn_sac: it.hsn_sac.trim() || undefined,
        quantity: it.quantity,
        unit: it.unit,
        rate: it.rate,
        discount_rate: it.discount_rate || 0,
        gst_rate: invoiceType === 'BILL_OF_SUPPLY' ? 0 : it.gst_rate,
      }))

      // Step 1: Create Invoice Draft
      const res = await createInvoiceAction({
        invoice_type: invoiceType,
        client_name: finalClient,
        client_id: clientId || undefined,
        project_id: projectId || undefined,
        project_name: projectsList.find((p) => p.id === projectId)?.name || undefined,
        invoice_date: invoiceDate,
        due_date: dueDate,
        place_of_supply: placeOfSupply,
        supply_type: supplyType,
        is_reverse_charge: reverseCharge,
        billing_address: billingAddress.trim() || undefined,
        items: formattedItems,
        terms_and_conditions: termsAndConditions,
        notes: notes,
      })

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to create invoice')
        return
      }

      let finalInvoice = res.data

      // Step 2: Issue Invoice if selected (assigns gap-free number and posts GL journal)
      if (shouldIssueNow) {
        const issueRes = await issueInvoiceAction(res.data.id)
        if (issueRes.success && issueRes.data) {
          finalInvoice = issueRes.data
          toast.success(`Invoice ${finalInvoice.invoice_number} issued and GL journal posted!`)
        } else {
          toast.warning(
            `Invoice created as draft (${res.data.invoice_number}), but issue failed: ${issueRes.error}`
          )
        }
      } else {
        toast.success(`Draft invoice ${finalInvoice.invoice_number} saved!`)
      }

      onSuccess(finalInvoice)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred'
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const resolvedClientDisplay =
    (isCustomClient ? customClientInput : clientName).trim() || 'No Client'
  const invoiceTypeLabel =
    INVOICE_TYPE_OPTIONS.find((o) => o.value === invoiceType)?.label.split(' (')[0] ||
    'Tax Invoice'

  const footer =
    step === 1 ? (
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} className="w-full sm:w-auto">
          Cancel
        </Button>
        <Button
          key="btn-next"
          type="button"
          onClick={(e) => {
            e.preventDefault()
            handleNextStep()
          }}
          className="w-full sm:w-auto gap-1.5"
        >
          Next
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    ) : (
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={shouldIssueNow}
            onChange={(e) => setShouldIssueNow(e.target.checked)}
            className="w-4 h-4 rounded accent-primary cursor-pointer"
          />
          <span>Issue Immediately (Assign INV #)</span>
        </label>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep(1)}
            disabled={isSubmitting}
            className="w-full sm:w-auto"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            Back
          </Button>
          <Button
            key="btn-submit"
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto px-5 font-semibold"
          >
            {isSubmitting ? 'Saving...' : shouldIssueNow ? 'Issue Invoice' : 'Save Draft'}
          </Button>
        </div>
      </div>
    )

  const handleToggleTemplate = (tpl: AccountingTermsTemplate) => {
    const isChecked = selectedTemplateIds.includes(tpl.id)
    const block = tpl.content.trim()

    if (isChecked) {
      setSelectedTemplateIds((prev) => prev.filter((id) => id !== tpl.id))
      if (!block) return
      setTermsAndConditions((prev) => {
        const normalized = prev.replace(/\r\n/g, '\n')
        const normBlock = block.replace(/\r\n/g, '\n')
        if (!normalized.includes(normBlock)) return prev
        const next = normalized
          .replace(normBlock, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
        return next
      })
    } else {
      setSelectedTemplateIds((prev) => [...prev, tpl.id])
      if (!block) return
      setTermsAndConditions((prev) => {
        const current = prev.trim()
        if (!current) return block
        if (current.replace(/\r\n/g, '\n').includes(block.replace(/\r\n/g, '\n'))) {
          return prev
        }
        return `${current}\n\n${block}`
      })
    }
  }

  return (
    <AccountingWizardShell
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      icon={<Receipt className="w-4 h-4" />}
      title="Create Invoice"
      subtitle={`Step ${step} of 2 · ${step === 1 ? 'Client & Billing Details' : 'Line Items & Review'}`}
      step={step}
      steps={[
        { num: 1, label: 'Client & Dates' },
        { num: 2, label: 'Line Items' },
      ]}
      onStepClick={(target) => {
        if (target === 1) setStep(1)
      }}
      footer={footer}
    >
      {step === 1 ? (
        <div className="space-y-3">
          {/* Section A — Client & Billing */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3 sm:p-3.5 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Client &amp; Billing
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">Invoice Type</Label>
                </div>
                <Dropdown
                  value={invoiceType}
                  onChange={(val) => setInvoiceType(val as InvoiceType)}
                  options={INVOICE_TYPE_OPTIONS}
                  className="space-y-0"
                  buttonClassName="w-full !h-10 !py-0 text-xs sm:text-sm bg-background border-border justify-between rounded-lg font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <div className="min-h-[22px] flex items-center justify-between gap-2">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Client Name <span className="text-destructive">*</span>
                  </Label>
                  <button
                    type="button"
                    onClick={() => setIsCustomClient(!isCustomClient)}
                    className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary border border-primary/25 hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    {isCustomClient ? 'Existing Client' : '+ Custom'}
                  </button>
                </div>
                {isCustomClient ? (
                  <Input
                    type="text"
                    placeholder="Enter client name..."
                    value={customClientInput}
                    onChange={(e) => setCustomClientInput(e.target.value)}
                    className="h-10 text-sm rounded-lg"
                    required
                  />
                ) : (
                  <Dropdown
                    value={clientName}
                    onChange={(val) => {
                      if (val === '__CUSTOM__') {
                        setIsCustomClient(true)
                        setClientName('')
                        setClientId(null)
                        setProjectId('')
                      } else {
                        setClientName(val)
                        const found = existingClients.find((c) => c.name === val)
                        setClientId(found?.id || null)
                        setProjectId('')
                        if (found?.location) setBillingAddress(found.location)
                      }
                    }}
                    options={clientDropdownOptions}
                    placeholder="Select client..."
                    className="space-y-0"
                    buttonClassName="w-full !h-10 !py-0 text-sm bg-background border-border justify-between rounded-lg font-medium"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Associated Project (Optional)
                  </Label>
                </div>
                <Dropdown
                  value={projectId}
                  onChange={(val) => setProjectId(val)}
                  options={[
                    { value: '', label: 'None / Direct Billing' },
                    ...filteredProjects.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                  placeholder="Select project..."
                  className="space-y-0"
                  buttonClassName="w-full !h-10 !py-0 text-sm bg-background border-border justify-between rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Section B — Schedule & Tax Jurisdiction */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3 sm:p-3.5 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Dates &amp; Tax
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4 items-end">
              <div className="space-y-1.5 min-w-0">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">Invoice Date</Label>
                </div>
                <DatePicker
                  value={invoiceDate}
                  onChange={(d) => setInvoiceDate(d || getTodayIST())}
                  placeholder="Invoice Date"
                  popoverSide="bottom"
                  contentClassName="z-[220]"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">Due Date</Label>
                </div>
                <DatePicker
                  value={dueDate}
                  onChange={(d) => setDueDate(d || getTodayIST())}
                  placeholder="Due Date"
                  popoverSide="bottom"
                  contentClassName="z-[220]"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <div className="min-h-[22px] hidden sm:flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">Tax Mode</Label>
                </div>
                <label className="w-full h-10 flex items-center gap-2 px-3 bg-background/60 border border-border rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reverseCharge}
                    onChange={(e) => setReverseCharge(e.target.checked)}
                    className="w-4 h-4 rounded accent-primary cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-muted-foreground truncate">
                    Reverse Charge Applicable
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Section C — Terms & Conditions */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3 sm:p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Terms &amp; Conditions
                </p>
                {availableTemplates.length > 0 && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                    {selectedTemplateIds.length} selected
                  </span>
                )}
              </div>
              <Link
                href="/accounting/settings?tab=terms"
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Manage Templates →
              </Link>
            </div>

            {availableTemplates.length > 0 ? (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Select Terms Templates
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[120px] overflow-y-auto custom-scrollbar pr-1">
                  {availableTemplates.map((tpl) => {
                    const checked = selectedTemplateIds.includes(tpl.id)
                    return (
                      <label
                        key={tpl.id}
                        title={tpl.content}
                        className={cn(
                          'flex items-center justify-between gap-2 h-9 px-3 rounded-lg border text-xs font-medium cursor-pointer select-none transition-all',
                          checked
                            ? 'bg-primary/10 border-primary/50 text-foreground shadow-2xs'
                            : 'bg-background/60 border-border/70 text-muted-foreground hover:text-foreground hover:border-border'
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => handleToggleTemplate(tpl)}
                          />
                          <span className="truncate">{tpl.name}</span>
                        </span>
                        <span className="text-[10px] font-normal text-muted-foreground shrink-0 capitalize">
                          {tpl.type.toLowerCase()}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No active terms templates found. Create templates in Accounting Settings.
              </p>
            )}
          </div>
        </div>
      ) : (
        <LineItemsEditor
            items={items}
            supplyType={supplyType}
            reverseCharge={reverseCharge}
            onAdd={handleAddItem}
            onUpdate={handleUpdateItem}
            onRemove={handleRemoveItem}
            gstOptions={GST_RATE_OPTIONS}
            unitOptions={UNIT_OPTIONS}
            totals={documentTotals}
          />
      )}
    </AccountingWizardShell>
  )
}
