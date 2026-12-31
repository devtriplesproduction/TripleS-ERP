'use client'

import { useState, useEffect, useMemo } from 'react'
import { FileEdit, ArrowLeft, ArrowRight, Eye, X, Download } from 'lucide-react'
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
import { createQuotationAction, updateQuotationAction } from '@/lib/actions/accounting-documents'
import { getProjects } from '@/lib/actions/projects'
import { generateQuotationPDF } from '@/lib/utils/accounting-pdf-generator'
import type { Quotation, CreateQuotationItemInput } from '@/types/accounting'
import { AccountingWizardShell } from './AccountingWizardShell'
import { LineItemsEditor, type EditableLineItemBase } from './LineItemsEditor'

interface CreateQuotationModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (quotation: Quotation) => void
  companyState?: string
  existingClients?: Array<{ id: string; name: string; email?: string; location?: string }>
  editingQuotation?: Quotation | null
}

const DEFAULT_LINE_ITEM: EditableLineItemBase = {
  id: 'item-1',
  description: 'Creative & Digital Production Services',
  hsn_sac: '',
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
  { value: 'Month', label: 'Month' },
  { value: 'Days', label: 'Days' },
  { value: 'Project', label: 'Project' },
  { value: 'Milestone', label: 'Milestone' },
]

export function CreateQuotationModal({
  isOpen,
  onClose,
  onSuccess,
  companyState = '07-Delhi',
  existingClients = [],
  editingQuotation = null,
}: CreateQuotationModalProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')

  const [projectId, setProjectId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<
    Array<{ id: string; name: string; clientId?: string | null; clientName?: string }>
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
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null)

  // Reset or prefill form state whenever modal opens
  useEffect(() => {
    if (!isOpen) return
    setStep(1)
    if (editingQuotation) {
      const matchedClient = existingClients.find(
        (c) =>
          (editingQuotation.client_id && c.id === editingQuotation.client_id) ||
          c.name.toLowerCase() === (editingQuotation.client_name || '').toLowerCase()
      )
      setClientName(matchedClient ? matchedClient.name : '')
      setClientId(editingQuotation.client_id || matchedClient?.id || null)
      setIsCustomClient(!matchedClient)
      setCustomClientInput(matchedClient ? '' : editingQuotation.client_name || '')
      setProjectId(editingQuotation.project_id || '')
      setQuotationDate(editingQuotation.issue_date || getTodayIST())
      setValidUntil(editingQuotation.expiry_date || getTodayIST())
      setPlaceOfSupply(editingQuotation.place_of_supply || companyState)
      setItems(
        editingQuotation.items && editingQuotation.items.length > 0
          ? editingQuotation.items.map((it) => ({
              id: it.id,
              description: it.description,
              hsn_sac: it.hsn_sac || '',
              quantity: it.quantity,
              unit: it.unit || 'Nos',
              rate: it.rate,
              discount_rate: it.discount_rate || 0,
              gst_rate: it.gst_rate || 0,
            }))
          : [{ ...DEFAULT_LINE_ITEM }]
      )
      setTermsAndConditions(
        editingQuotation.terms_and_conditions ||
          '1. Validity: 30 days from date of issue.\n2. Payment terms: 50% advance on approval, balance upon milestone completion.\n3. Taxes extra as applicable at time of invoicing.'
      )
      setNotes(editingQuotation.notes || 'Thank you for considering Triple S Production.')
      return
    }
    setClientName('')
    setClientId(null)
    setIsCustomClient(false)
    setCustomClientInput('')
    setProjectId('')
    setQuotationDate(getTodayIST())
    const d = new Date()
    d.setDate(d.getDate() + 30)
    setValidUntil(d.toISOString().split('T')[0])
    setPlaceOfSupply(companyState)
    setItems([{ ...DEFAULT_LINE_ITEM }])
    setTermsAndConditions(
      '1. Validity: 30 days from date of issue.\n2. Payment terms: 50% advance on approval, balance upon milestone completion.\n3. Taxes extra as applicable at time of invoicing.'
    )
    setNotes('Thank you for considering Triple S Production.')
  }, [isOpen, companyState, editingQuotation, existingClients])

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
        console.error('Failed to load projects for quotation:', err)
      }
    }
    fetchProjects()
  }, [isOpen])

  const filteredProjects = useMemo(() => {
    const activeName = (isCustomClient ? customClientInput : clientName).trim().toLowerCase()
    if (!clientId && !activeName) return projectsList
    return projectsList.filter((p) => {
      if (clientId && p.clientId && p.clientId === clientId) return true
      if (activeName && (p.clientName || '').trim().toLowerCase() === activeName) return true
      return false
    })
  }, [projectsList, clientId, clientName, customClientInput, isCustomClient])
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
        hsn_sac: '',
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

      const res = editingQuotation
        ? await updateQuotationAction({
            id: editingQuotation.id,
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
        : await createQuotationAction({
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
        toast.success(
          editingQuotation
            ? `Quotation ${res.data.quotation_number} updated!`
            : `Quotation ${res.data.quotation_number} created successfully!`
        )
        onSuccess(res.data)
        onClose()
      } else {
        toast.error(res.error || (editingQuotation ? 'Failed to update quotation' : 'Failed to create quotation'))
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

  const handlePreviewDraft = () => {
    try {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
      const draftQuotation: Quotation = {
        id: 'preview',
        quotation_number: 'PREVIEW',
        version: 1,
        client_id: clientId,
        client_name: resolvedClientDisplay,
        project_id: projectId || null,
        issue_date: quotationDate,
        expiry_date: validUntil,
        supply_type: supplyType,
        place_of_supply: placeOfSupply,
        subtotal: documentTotals.subtotal,
        discount_total: documentTotals.discount_total,
        taxable_value: documentTotals.taxable_value,
        cgst_amount: documentTotals.cgst_amount,
        sgst_amount: documentTotals.sgst_amount,
        igst_amount: documentTotals.igst_amount,
        grand_total: documentTotals.grand_total,
        status: 'DRAFT',
        terms_and_conditions: termsAndConditions,
        notes,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items: items.map((it, idx) => {
          const calc = calculateLineItemTaxes(it, supplyType, false)
          return {
            id: it.id,
            quotation_id: 'preview',
            item_order: idx + 1,
            description: it.description || 'Service Item',
            hsn_sac: it.hsn_sac || null,
            quantity: calc.quantity,
            unit: it.unit,
            rate: calc.rate,
            discount_rate: calc.discount_rate,
            discount_amount: calc.discount_amount,
            taxable_amount: calc.taxable_amount,
            gst_rate: calc.gst_rate,
            cgst_rate: calc.cgst_rate,
            cgst_amount: calc.cgst_amount,
            sgst_rate: calc.sgst_rate,
            sgst_amount: calc.sgst_amount,
            igst_rate: calc.igst_rate,
            igst_amount: calc.igst_amount,
            line_total: calc.line_total,
          }
        }),
      }
      const doc = generateQuotationPDF(draftQuotation, {
        company_name: 'Triple S Production',
        state: companyState,
      })
      const blob = doc.output('blob')
      setPreviewPdfUrl(URL.createObjectURL(blob))
    } catch {
      toast.error('Failed to generate preview')
    }
  }

  const closePreview = () => {
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
    setPreviewPdfUrl(null)
  }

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <Button
          type="button"
          variant="outline"
          onClick={handlePreviewDraft}
          disabled={isSubmitting}
          className="w-full sm:w-auto gap-1.5"
        >
          <Eye className="w-4 h-4" />
          Preview
        </Button>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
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
            {isSubmitting
              ? 'Saving Estimate...'
              : editingQuotation
                ? 'Save Changes'
                : 'Create Quotation'}
          </Button>
        </div>
      </div>
    )

  return (
    <AccountingWizardShell
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      icon={<FileEdit className="w-4 h-4" />}
      title={editingQuotation ? `Edit Quotation · ${editingQuotation.quotation_number}` : 'Create Quotation'}
      subtitle={`Step ${step} of 2 · ${step === 1 ? 'Client & Dates' : 'Line Items & Review'}`}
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
        <div className="space-y-4">
          {/* Section A — Client & Project */}
          <div className="rounded-xl border border-border/60 bg-muted/15 p-3.5 sm:p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Client &amp; Project
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      }
                    }}
                    options={clientDropdownOptions}
                    placeholder="Select client..."
                    buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg font-medium"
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
                    { value: '', label: 'None / Direct Estimate' },
                    ...filteredProjects.map((p) => ({ value: p.id, label: p.name })),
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
              Dates &amp; Tax
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Quotation Date
                  </Label>
                </div>
                <DatePicker
                  value={quotationDate}
                  onChange={(d) => setQuotationDate(d || getTodayIST())}
                  placeholder="Quotation Date"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="min-h-[22px] flex items-center">
                  <Label className="text-xs font-medium text-muted-foreground">Valid Until</Label>
                </div>
                <DatePicker
                  value={validUntil}
                  onChange={(d) => setValidUntil(d || getTodayIST())}
                  placeholder="Valid Until"
                  className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                />
              </div>

              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <div className="min-h-[22px] flex items-center justify-between gap-2">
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

      {previewPdfUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs">
          <div className="w-[95vw] max-w-4xl h-[90dvh] flex flex-col overflow-hidden bg-card border border-border rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border shrink-0">
              <h3 className="text-sm sm:text-base font-bold text-foreground truncate">
                Quotation Preview · {resolvedClientDisplay}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewPdfUrl}
                  download={`Quotation-Preview-${resolvedClientDisplay.replace(/\s+/g, '-')}.pdf`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Close preview"
                  className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-muted/20 p-2 sm:p-3 min-h-0">
              <iframe
                src={previewPdfUrl}
                title="Quotation Draft Preview"
                className="w-full h-full rounded-xl border border-border bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </AccountingWizardShell>
  )
}
