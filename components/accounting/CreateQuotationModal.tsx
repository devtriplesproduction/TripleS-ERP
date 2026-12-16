'use client'

import { useState, useEffect, useMemo } from 'react'
import { FileEdit, ArrowLeft, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'
import {
  INDIAN_STATE_GST_CODES,
  determineSupplyType,
  calculateLineItemTaxes,
  calculateDocumentTotals,
} from '@/lib/utils/gst-calculator'
import { createQuotationAction } from '@/lib/actions/accounting-documents'
import { getProjects } from '@/lib/actions/projects'
import type { Quotation, CreateQuotationItemInput } from '@/types/accounting'
import { AccountingWizardShell } from './AccountingWizardShell'
import { LineItemsEditor, type EditableLineItemBase } from './LineItemsEditor'

interface CreateQuotationModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (quotation: Quotation) => void
  companyState?: string
  existingClients?: Array<{ id: string; name: string; email?: string; location?: string }>
}

const DEFAULT_LINE_ITEM: EditableLineItemBase = {
  id: 'item-1',
  description: 'Creative & Digital Production Services',
  hsn_sac: '998314',
  quantity: 1,
  unit: 'Nos',
  rate: 25000,
  discount_rate: 0,
  gst_rate: 18,
}

const GST_RATE_OPTIONS = [
  { value: '0', label: '0% (Exempt/Nil)' },
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18% (Standard)' },
  { value: '28', label: '28%' },
]

const UNIT_OPTIONS = [
  { value: 'Nos', label: 'Nos / Units' },
  { value: 'Hours', label: 'Hours' },
  { value: 'Days', label: 'Days' },
  { value: 'Month', label: 'Month' },
  { value: 'Project', label: 'Project' },
  { value: 'Milestone', label: 'Milestone' },
]

export function CreateQuotationModal({
  isOpen,
  onClose,
  onSuccess,
  companyState = '07-Delhi',
  existingClients = [],
}: CreateQuotationModalProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')

  const [projectId, setProjectId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<
    Array<{ id: string; name: string; clientName?: string }>
  >([])

  const [quotationDate, setQuotationDate] = useState(getTodayIST())
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 30)
    return d.toISOString().split('T')[0]
  })
  const [placeOfSupply, setPlaceOfSupply] = useState(companyState)

  const [items, setItems] = useState<EditableLineItemBase[]>([{ ...DEFAULT_LINE_ITEM }])
  const [termsAndConditions, setTermsAndConditions] = useState(
    '1. Validity: 30 days from date of issue.\n2. Payment terms: 50% advance on approval, balance upon milestone completion.\n3. Taxes extra as applicable at time of invoicing.'
  )
  const [notes, setNotes] = useState('Thank you for considering Triple S Production.')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Reset to step 1 when modal opens
  useEffect(() => {
    if (isOpen) {
      setStep(1)
    }
  }, [isOpen])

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
              clientName: (p as any).clients?.name || (p as any).client_name,
            }))
          )
        }
      } catch (err) {
        console.error('Failed to load projects for quotation:', err)
      }
    }
    fetchProjects()
  }, [isOpen])

  // Derive supply type
  const supplyType = useMemo(() => {
    return determineSupplyType(placeOfSupply, companyState)
  }, [placeOfSupply, companyState])

  // Compute live line taxes and totals
  const lineResults = useMemo(() => {
    return items.map((it) => calculateLineItemTaxes(it, supplyType, false))
  }, [items, supplyType])

  const documentTotals = useMemo(() => {
    return calculateDocumentTotals(lineResults, true)
  }, [lineResults])

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: 'item-' + (prev.length + 1) + '-' + Date.now(),
        description: '',
        hsn_sac: '998314',
        quantity: 1,
        unit: 'Nos',
        rate: 0,
        discount_rate: 0,
        gst_rate: 18,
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

    setIsSubmitting(true)
    try {
      const formattedItems: CreateQuotationItemInput[] = items.map((it) => ({
        description: it.description.trim(),
        hsn_sac: it.hsn_sac.trim() || undefined,
        quantity: it.quantity,
        unit: it.unit,
        rate: it.rate,
        discount_rate: it.discount_rate || 0,
        gst_rate: it.gst_rate,
      }))

      const res = await createQuotationAction({
        client_name: finalClient,
        client_id: clientId || undefined,
        project_id: projectId || undefined,
        issue_date: quotationDate,
        expiry_date: validUntil,
        place_of_supply: placeOfSupply,
        supply_type: supplyType,
        items: formattedItems,
        terms_and_conditions: termsAndConditions,
        notes: notes,
      })

      if (res.success && res.data) {
        toast.success(`Quotation ${res.data.quotation_number} created successfully!`)
        onSuccess(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to create quotation')
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred'
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const resolvedClientDisplay =
    (isCustomClient ? customClientInput : clientName).trim() || 'No Client'

  const footer =
    step === 1 ? (
      <div className="flex items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          key="btn-next"
          type="button"
          onClick={(e) => {
            e.preventDefault()
            handleNextStep()
          }}
          className="gap-1.5"
        >
          Next
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    ) : (
      <div className="flex items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={isSubmitting}>
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back
        </Button>
        <Button key="btn-submit" type="submit" disabled={isSubmitting} className="px-5 font-semibold">
          {isSubmitting ? 'Saving Estimate...' : 'Create Quotation'}
        </Button>
      </div>
    )

  return (
    <AccountingWizardShell
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      icon={<FileEdit className="w-4 h-4" />}
      title="Create Quotation"
      subtitle={`Step ${step} of 2 · ${step === 1 ? 'Client & Dates' : 'Line Items & Review'}`}
      step={step}
      steps={[
        { num: 1, label: 'Client & Dates' },
        { num: 2, label: 'Line Items & Review' },
      ]}
      onStepClick={(target) => {
        if (target === 1) setStep(1)
      }}
      footer={footer}
    >
      {step === 1 ? (
        <div className="space-y-4">
          {/* Section A — Client & Project */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3.5 sm:p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Client &amp; Project
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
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
                      } else {
                        setClientName(val)
                        const found = existingClients.find((c) => c.name === val)
                        setClientId(found?.id || null)
                      }
                    }}
                    options={clientDropdownOptions}
                    placeholder="Select client..."
                    buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg font-medium"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Associated Project (Optional)
                </Label>
                <Dropdown
                  value={projectId}
                  onChange={(val) => setProjectId(val)}
                  options={[
                    { value: '', label: 'None / Direct Estimate' },
                    ...projectsList.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                  placeholder="Select project..."
                  buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Section B — Schedule & Tax Jurisdiction */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3.5 sm:p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Schedule &amp; Tax Jurisdiction
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Quotation Date
                </Label>
                <DatePicker
                  value={quotationDate}
                  onChange={(d) => setQuotationDate(d || getTodayIST())}
                  placeholder="Quotation Date"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Valid Until</Label>
                <DatePicker
                  value={validUntil}
                  onChange={(d) => setValidUntil(d || getTodayIST())}
                  placeholder="Valid Until"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Place of Supply
                  </Label>
                  <span className="rounded-md px-2 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary border border-primary/25 whitespace-nowrap">
                    {supplyType === 'INTRA_STATE' ? 'Intra (CGST+SGST)' : 'Inter (IGST)'}
                  </span>
                </div>
                <Dropdown
                  value={placeOfSupply}
                  onChange={(val) => setPlaceOfSupply(val)}
                  options={stateOptions}
                  placeholder="Select state..."
                  buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Section C — Terms & Notes */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3.5 sm:p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Terms &amp; Notes
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Terms &amp; Conditions
                </Label>
                <Textarea
                  rows={4}
                  value={termsAndConditions}
                  onChange={(e) => setTermsAndConditions(e.target.value)}
                  className="text-xs rounded-lg min-h-[96px]"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown on the PDF quotation footer.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Notes / Client Remarks
                </Label>
                <Textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-xs rounded-lg min-h-[96px]"
                />
                <p className="text-[11px] text-muted-foreground">
                  Optional greeting or scope clarification.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <LineItemsEditor
            items={items}
            supplyType={supplyType}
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
