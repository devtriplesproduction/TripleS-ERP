'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X,
  Plus,
  Trash2,
  Receipt,
  DollarSign,
  AlertCircle,
  Building2,
  Calendar,
  Percent,
  CheckCircle2,
  ShieldAlert,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  type GSTLineCalculationInput,
} from '@/lib/utils/gst-calculator'
import {
  createInvoiceAction,
  issueInvoiceAction,
} from '@/lib/actions/accounting-documents'
import { getProjects } from '@/lib/actions/projects'
import type {
  Invoice,
  CreateInvoiceItemInput,
  InvoiceType,
  BankAccount,
} from '@/types/accounting'

interface CreateInvoiceModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (invoice: Invoice) => void
  companyState?: string
  bankAccounts?: BankAccount[]
  existingClients?: Array<{ id: string; name: string; email?: string; location?: string }>
}

interface EditableInvoiceItem extends GSTLineCalculationInput {
  id: string
  description: string
  hsn_sac: string
  quantity: number
  unit: string
  rate: number
  discount_rate: number
  gst_rate: number
}

const DEFAULT_LINE_ITEM: EditableInvoiceItem = {
  id: 'inv-item-1',
  description: 'Media & Digital Production Retainer',
  hsn_sac: '998314',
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
  { value: 'Nos', label: 'Nos / Units' },
  { value: 'Hours', label: 'Hours' },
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
}: CreateInvoiceModalProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [showTerms, setShowTerms] = useState(false)
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('TAX_INVOICE')
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')
  const [clientGstin, setClientGstin] = useState('')
  const [billingAddress, setBillingAddress] = useState('')

  const [projectId, setProjectId] = useState<string>('')
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string; clientName?: string }>>([])

  const [invoiceDate, setInvoiceDate] = useState(getTodayIST())
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 15)
    return d.toISOString().split('T')[0]
  })

  const [placeOfSupply, setPlaceOfSupply] = useState(companyState)
  const [reverseCharge, setReverseCharge] = useState(false)
  const [selectedBankId, setSelectedBankId] = useState<string>(bankAccounts[0]?.id || '')

  const [items, setItems] = useState<EditableInvoiceItem[]>([{ ...DEFAULT_LINE_ITEM }])
  const [termsAndConditions, setTermsAndConditions] = useState(
    '1. Payment is due within 15 days of invoice date.\n2. Please mention the invoice number in the bank transfer reference / remarks.\n3. Delayed payments beyond 30 days are subject to 1.5% interest per month.'
  )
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

  if (!isOpen) return null

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: 'inv-item-' + (prev.length + 1) + '-' + Date.now(),
        description: '',
        hsn_sac: '998314',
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

  const handleUpdateItem = (idx: number, patch: Partial<EditableInvoiceItem>) => {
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
        client_gstin: clientGstin.trim() || undefined,
        company_bank_details: selectedBank
          ? {
              bank_name: selectedBank.bank_name,
              account_name: selectedBank.account_name,
              account_number: selectedBank.account_number,
              ifsc_code: selectedBank.ifsc_code || '',
              upi_id: (selectedBank as any).upi_id || '',
            }
          : undefined,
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
          toast.warning(`Invoice created as draft (${res.data.invoice_number}), but issue failed: ${issueRes.error}`)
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

  const resolvedClientDisplay = (isCustomClient ? customClientInput : clientName).trim() || 'No Client'
  const invoiceTypeLabel =
    INVOICE_TYPE_OPTIONS.find((o) => o.value === invoiceType)?.label.split(' (')[0] || 'Tax Invoice'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-5xl sm:min-h-[530px] max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-border text-card-foreground rounded-2xl shadow-2xl p-5 sm:p-6 relative animate-in fade-in zoom-in-95 duration-150 flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
              <Receipt className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                Create Invoice
              </h2>
              <p className="text-xs text-muted-foreground">
                Step {step} of 2 · {step === 1 ? 'Client & Billing Details' : 'Line Items & Issue'}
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
              {/* Step 1: Client & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Invoice Type
                  </Label>
                  <Dropdown
                    value={invoiceType}
                    onChange={(val) => setInvoiceType(val as InvoiceType)}
                    options={INVOICE_TYPE_OPTIONS}
                    buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border justify-between rounded-lg font-medium"
                  />
                </div>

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
                          if (found?.location) setBillingAddress(found.location)
                        }
                      }}
                      options={clientDropdownOptions}
                      placeholder="Select client..."
                      buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg font-medium"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Invoice Date
                  </Label>
                  <DatePicker
                    value={invoiceDate}
                    onChange={(d) => setInvoiceDate(d || getTodayIST())}
                    placeholder="Invoice Date"
                    className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Due Date
                  </Label>
                  <DatePicker
                    value={dueDate}
                    onChange={(d) => setDueDate(d || getTodayIST())}
                    placeholder="Due Date"
                    className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Associated Project (Optional)
                  </Label>
                  <Dropdown
                    value={projectId}
                    onChange={(val) => setProjectId(val)}
                    options={[
                      { value: '', label: 'None / Direct Billing' },
                      ...projectsList.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    placeholder="Select project..."
                    buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Remit Bank Account
                  </Label>
                  <Dropdown
                    value={selectedBankId}
                    onChange={(val) => setSelectedBankId(val)}
                    options={bankAccounts.map((b) => ({
                      value: b.id,
                      label: `${b.bank_name} - ${b.account_number.slice(-4)}`,
                    }))}
                    placeholder="Select bank..."
                    buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Client GSTIN (Optional)
                    </Label>
                    {gstinValidation && (
                      <span
                        className={cn(
                          'text-[10px] font-semibold',
                          gstinValidation.isValid ? 'text-emerald-600' : 'text-rose-600'
                        )}
                      >
                        {gstinValidation.isValid ? `✓ ${gstinValidation.stateName}` : '✕ Invalid'}
                      </span>
                    )}
                  </div>
                  <Input
                    type="text"
                    placeholder="e.g. 07AAAAA0000A1Z5"
                    value={clientGstin}
                    onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                    className="h-10 text-xs font-mono rounded-lg"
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

              {stateMismatchWarning && (
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-500" />
                  <span>{stateMismatchWarning}</span>
                </div>
              )}

              <label className="flex items-center gap-2 p-2.5 bg-muted/20 border border-border/80 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={reverseCharge}
                  onChange={(e) => setReverseCharge(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <span className="text-xs text-muted-foreground">
                  Reverse Charge Applicable (Tax payable by recipient)
                </span>
              </label>

              {/* Step 1 Footer */}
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
              {/* Step 2: Summary Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-muted/30 border border-border/80 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-foreground">{resolvedClientDisplay}</span>
                  <span className="text-muted-foreground">• {invoiceTypeLabel}</span>
                  <span className="text-muted-foreground">• {invoiceDate} → {dueDate}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Edit Details
                </button>
              </div>

              {/* Line Items Table */}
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
                        const lineTax = calculateLineItemTaxes(item, supplyType, reverseCharge)
                        return (
                          <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                            <td className="p-2">
                              <Input
                                type="text"
                                placeholder="Description..."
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

              {/* Notes/Terms Toggle + Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowTerms((v) => !v)}
                    className="text-xs font-semibold text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
                  >
                    {showTerms ? 'Hide Terms & Notes' : '+ Edit Terms & Notes (Optional)'}
                  </button>
                  {showTerms && (
                    <div className="space-y-2.5 pt-1">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Terms &amp; Conditions</Label>
                        <Textarea
                          rows={2}
                          value={termsAndConditions}
                          onChange={(e) => setTermsAndConditions(e.target.value)}
                          className="text-xs rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Notes</Label>
                        <Input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="h-8 text-xs rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-muted/30 border border-border rounded-xl p-3.5 space-y-1.5 text-xs">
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

              {/* Step 2 Footer */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 mt-auto border-t border-border">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shouldIssueNow}
                    onChange={(e) => setShouldIssueNow(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>Issue Immediately (Assign INV #)</span>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={isSubmitting}>
                    <ArrowLeft className="w-4 h-4 mr-1" />
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5"
                  >
                    {isSubmitting
                      ? 'Saving...'
                      : shouldIssueNow
                        ? 'Issue Invoice'
                        : 'Save Draft'}
                  </Button>
                </div>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
