'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X,
  Plus,
  Trash2,
  FileEdit,
  DollarSign,
  AlertCircle,
  Building2,
  Calendar,
  Percent,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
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
  type GSTLineCalculationInput,
} from '@/lib/utils/gst-calculator'
import { createQuotationAction } from '@/lib/actions/accounting-documents'
import { getProjects } from '@/lib/actions/projects'
import type { Quotation, CreateQuotationItemInput } from '@/types/accounting'

interface CreateQuotationModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (quotation: Quotation) => void
  companyState?: string
  existingClients?: Array<{ id: string; name: string; email?: string; location?: string }>
}

interface EditableLineItem extends GSTLineCalculationInput {
  id: string
  description: string
  hsn_sac: string
  quantity: number
  unit: string
  rate: number
  discount_rate: number
  gst_rate: number
}

const DEFAULT_LINE_ITEM: EditableLineItem = {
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
  const [showTerms, setShowTerms] = useState(false)
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')
  const [clientEmail, setClientEmail] = useState('')

  const [projectId, setProjectId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string; clientName?: string }>>([])

  const [quotationDate, setQuotationDate] = useState(getTodayIST())
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 30)
    return d.toISOString().split('T')[0]
  })
  const [placeOfSupply, setPlaceOfSupply] = useState(companyState)

  const [items, setItems] = useState<EditableLineItem[]>([{ ...DEFAULT_LINE_ITEM }])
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

  if (!isOpen) return null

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

  const handleUpdateItem = (idx: number, patch: Partial<EditableLineItem>) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    )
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

  const resolvedClientDisplay = (isCustomClient ? customClientInput : clientName).trim() || 'No Client'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-5xl sm:min-h-[510px] max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-border text-card-foreground rounded-2xl shadow-2xl p-5 sm:p-6 relative animate-in fade-in zoom-in-95 duration-150 flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
              <FileEdit className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                Create Quotation
              </h2>
              <p className="text-xs text-muted-foreground">
                Step {step} of 2 · {step === 1 ? 'Client & Dates' : 'Line Items & Review'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 flex-1 flex flex-col">
          {step === 1 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Client Name <span className="text-destructive">*</span>
                    </Label>
                    <button
                      type="button"
                      onClick={() => setIsCustomClient(!isCustomClient)}
                      className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {isCustomClient ? 'Existing Client' : '+ Custom'}
                    </button>
                  </div>
                  {isCustomClient ? (
                    <Input
                      type="text"
                      placeholder="Enter client or organization name..."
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
                          if (found?.email) setClientEmail(found.email)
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
                      { value: '', label: 'None / General Estimate' },
                      ...projectsList.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    placeholder="Select project..."
                    buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Quotation Date
                  </Label>
                  <DatePicker
                    value={quotationDate}
                    onChange={(d) => setQuotationDate(d || getTodayIST())}
                    placeholder="Date"
                    className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Valid Until
                  </Label>
                  <DatePicker
                    value={validUntil}
                    onChange={(d) => setValidUntil(d || getTodayIST())}
                    placeholder="Valid until"
                    className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Place of Supply
                    </Label>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Terms &amp; Conditions
                  </Label>
                  <Textarea
                    rows={3}
                    value={termsAndConditions}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                    className="text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Notes / Client Remarks
                  </Label>
                  <Textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="text-xs rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 mt-auto border-t border-border">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="button" onClick={handleNextStep} className="gap-1.5">
                  Next
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-muted/30 border border-border/80 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-foreground">{resolvedClientDisplay}</span>
                  <span className="text-muted-foreground">• {quotationDate} → {validUntil}</span>
                  <span className="text-muted-foreground">
                    • {supplyType === 'INTRA_STATE' ? 'Intra (CGST+SGST)' : 'Inter (IGST)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Edit Details
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Line Items
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddItem}
                    className="h-8 text-xs font-semibold gap-1.5 rounded-lg border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
                  </Button>
                </div>

                <div className="border border-border/80 rounded-xl overflow-x-auto bg-muted/10">
                  <table className="w-full text-left text-xs min-w-[680px]">
                    <thead className="bg-muted/40 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="py-2 px-3">Description</th>
                        <th className="py-2 px-2 w-24">HSN/SAC</th>
                        <th className="py-2 px-2 w-16 text-right">Qty</th>
                        <th className="py-2 px-2 w-24">Unit</th>
                        <th className="py-2 px-2 w-28 text-right">Rate (₹)</th>
                        <th className="py-2 px-2 w-16 text-right">Disc %</th>
                        <th className="py-2 px-2 w-28">GST %</th>
                        <th className="py-2 px-3 w-28 text-right">Total (₹)</th>
                        <th className="py-2 px-2 w-9"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {items.map((item, idx) => {
                        const lineTax = calculateLineItemTaxes(item, supplyType, false)
                        return (
                          <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                            <td className="p-2">
                              <Input
                                type="text"
                                placeholder="Service / item description..."
                                value={item.description}
                                onChange={(e) => handleUpdateItem(idx, { description: e.target.value })}
                                className="h-8 text-xs rounded-md"
                                required
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="text"
                                placeholder="998314"
                                value={item.hsn_sac}
                                onChange={(e) => handleUpdateItem(idx, { hsn_sac: e.target.value })}
                                className="h-8 text-xs rounded-md"
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="number"
                                min="0.01"
                                step="any"
                                value={item.quantity}
                                onChange={(e) => handleUpdateItem(idx, { quantity: parseFloat(e.target.value) || 1 })}
                                className="h-8 text-xs rounded-md text-right"
                                required
                              />
                            </td>
                            <td className="p-2">
                              <Dropdown
                                value={item.unit}
                                onChange={(val) => handleUpdateItem(idx, { unit: val })}
                                options={UNIT_OPTIONS}
                                buttonClassName="h-8 text-xs rounded-md w-full justify-between"
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                value={item.rate}
                                onChange={(e) => handleUpdateItem(idx, { rate: parseFloat(e.target.value) || 0 })}
                                className="h-8 text-xs rounded-md text-right font-medium"
                                required
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="number"
                                min="0"
                                max="100"
                                step="any"
                                value={item.discount_rate}
                                onChange={(e) => handleUpdateItem(idx, { discount_rate: parseFloat(e.target.value) || 0 })}
                                className="h-8 text-xs rounded-md text-right"
                              />
                            </td>
                            <td className="p-2">
                              <Dropdown
                                value={String(item.gst_rate)}
                                onChange={(val) => handleUpdateItem(idx, { gst_rate: parseFloat(val) || 0 })}
                                options={GST_RATE_OPTIONS}
                                buttonClassName="h-8 text-xs rounded-md w-full justify-between"
                              />
                            </td>
                            <td className="p-2 text-right font-semibold text-foreground">
                              ₹{lineTax.line_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(idx)}
                                className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-80 bg-muted/30 border border-border rounded-xl p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span>₹{documentTotals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {documentTotals.discount_total > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>Discount</span>
                      <span>-₹{documentTotals.discount_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-medium border-t border-border/60 pt-1">
                    <span>Taxable Value</span>
                    <span>₹{documentTotals.taxable_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {supplyType === 'INTRA_STATE' ? (
                    <div className="flex justify-between text-muted-foreground">
                      <span>CGST + SGST</span>
                      <span>₹{(documentTotals.cgst_amount + documentTotals.sgst_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-muted-foreground">
                      <span>IGST</span>
                      <span>₹{documentTotals.igst_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1.5 border-t border-border text-sm font-bold text-foreground">
                    <span>Grand Total</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ₹{documentTotals.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 mt-auto border-t border-border">
                <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={isSubmitting}>
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5"
                >
                  {isSubmitting ? 'Saving Estimate...' : 'Create Quotation'}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
