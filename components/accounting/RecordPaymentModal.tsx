'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X,
  CreditCard,
  Building2,
  Receipt,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Coins,
  ArrowRight,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'
import { roundPaise } from '@/lib/utils/gst-calculator'
import { recordReceiptAction } from '@/lib/actions/accounting-documents'
import type {
  Invoice,
  PaymentReceipt,
  ReceiptType,
  PaymentMethod,
  BankAccount,
} from '@/types/accounting'

interface RecordPaymentModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (receipt: PaymentReceipt) => void
  preselectedInvoice?: Invoice | null
  allInvoices?: Invoice[]
  bankAccounts?: BankAccount[]
  existingClients?: Array<{ id: string; name: string }>
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Cash',
  'Credit Card',
  'Debit Card',
]

export function RecordPaymentModal({
  isOpen,
  onClose,
  onSuccess,
  preselectedInvoice = null,
  allInvoices = [],
  bankAccounts = [],
  existingClients = [],
}: RecordPaymentModalProps) {
  const [receiptType, setReceiptType] = useState<ReceiptType>('MONEY_RECEIPT')
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)

  const [receiptDate, setReceiptDate] = useState(getTodayIST())
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer')
  const [selectedBankId, setSelectedBankId] = useState<string>(bankAccounts[0]?.id || '')

  const [receivedAmount, setReceivedAmount] = useState<string>('')
  const [tdsAmount, setTdsAmount] = useState<string>('')
  const [bankCharges, setBankCharges] = useState<string>('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')

  // Multi-invoice allocation map: { [invoiceId]: allocatedAmountString }
  const [allocations, setAllocations] = useState<Record<string, string>>({})
  const [tdsAllocations, setTdsAllocations] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Initialize from preselected invoice
  useEffect(() => {
    if (!isOpen) return
    if (preselectedInvoice) {
      setClientName(preselectedInvoice.client_name)
      setClientId(preselectedInvoice.client_id || null)
      setReceivedAmount(String(preselectedInvoice.amount_due || 0))
      setAllocations({
        [preselectedInvoice.id]: String(preselectedInvoice.amount_due || 0),
      })
    } else {
      setClientName('')
      setClientId(null)
      setReceivedAmount('')
      setAllocations({})
      setTdsAllocations({})
    }
    setTdsAmount('')
    setBankCharges('')
    setReferenceNumber(`UTR-${Date.now().toString().slice(-8)}`)
    setNotes('')
  }, [isOpen, preselectedInvoice])

  // Client's unpaid invoices (only the selected invoice when opened from a specific invoice row)
  const clientOutstandingInvoices = useMemo(() => {
    if (preselectedInvoice) {
      return (preselectedInvoice.amount_due || 0) > 0 ? [preselectedInvoice] : []
    }
    if (!clientName.trim()) return []
    return allInvoices
      .filter((inv) => {
        const matchesClient = inv.client_name.toLowerCase() === clientName.toLowerCase()
        const hasDue = (inv.amount_due || 0) > 0
        const isLive = inv.status !== 'CANCELLED' && inv.status !== 'DRAFT'
        return matchesClient && hasDue && isLive
      })
      .sort((a, b) => new Date(a.invoice_date).getTime() - new Date(b.invoice_date).getTime())
  }, [allInvoices, clientName, preselectedInvoice])

  // Calculation summaries
  const numReceived = parseFloat(receivedAmount) || 0
  const numTds = parseFloat(tdsAmount) || 0
  const numBankCharges = parseFloat(bankCharges) || 0

  const totalAllocatedAmount = useMemo(() => {
    return Object.values(allocations).reduce((sum, val) => sum + (parseFloat(val) || 0), 0)
  }, [allocations])

  const totalTdsAllocated = useMemo(() => {
    return Object.values(tdsAllocations).reduce((sum, val) => sum + (parseFloat(val) || 0), 0)
  }, [tdsAllocations])

  const advanceRemainder = useMemo(() => {
    const totalEffectivePayment = roundPaise(numReceived + numTds)
    const remainder = roundPaise(totalEffectivePayment - totalAllocatedAmount - totalTdsAllocated)
    return remainder > 0 ? remainder : 0
  }, [numReceived, numTds, totalAllocatedAmount, totalTdsAllocated])

  if (!isOpen) return null

  // Auto-allocate oldest invoices first
  const handleAutoAllocate = () => {
    if (numReceived <= 0 && numTds <= 0) {
      toast.error('Please enter the received amount first.')
      return
    }

    let remainingToAllocate = roundPaise(numReceived + numTds)
    const newAllocations: Record<string, string> = {}

    for (const inv of clientOutstandingInvoices) {
      if (remainingToAllocate <= 0) break
      const due = inv.amount_due || 0
      const allocated = Math.min(due, remainingToAllocate)
      newAllocations[inv.id] = String(allocated)
      remainingToAllocate = roundPaise(remainingToAllocate - allocated)
    }

    setAllocations(newAllocations)
    toast.success('Allocated oldest invoices first!')
  }

  const handleAllocationChange = (invId: string, val: string, due: number) => {
    const num = parseFloat(val) || 0
    if (num > due) {
      toast.warning(`Allocation cannot exceed amount due (₹${due.toLocaleString('en-IN')})`)
    }
    setAllocations((prev) => ({ ...prev, [invId]: val }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!clientName.trim()) {
      toast.error('Please select or specify a client.')
      return
    }
    if (numReceived <= 0) {
      toast.error('Received amount must be greater than 0.')
      return
    }

    const selectedBank = bankAccounts.find((b) => b.id === selectedBankId)

    // Build allocation inputs
    const formattedAllocations: Array<{ invoice_id: string; allocated_amount: number; tds_allocated?: number }> = []
    for (const [invId, amountStr] of Object.entries(allocations)) {
      const amt = parseFloat(amountStr) || 0
      const tds = parseFloat(tdsAllocations[invId]) || 0
      if (amt > 0 || tds > 0) {
        formattedAllocations.push({
          invoice_id: invId,
          allocated_amount: amt,
          tds_allocated: tds,
        })
      }
    }

    setIsSubmitting(true)
    try {
      const res = await recordReceiptAction({
        receipt_type: receiptType,
        client_name: clientName.trim(),
        client_id: clientId || undefined,
        receipt_date: receiptDate,
        amount_received: numReceived,
        payment_method: paymentMethod,
        bank_account_id: selectedBankId || undefined,
        bank_account_name: selectedBank?.account_name || 'HDFC Corporate Current',
        payment_reference: referenceNumber.trim() || undefined,
        tds_amount: numTds > 0 ? numTds : undefined,
        bank_charges: numBankCharges > 0 ? numBankCharges : undefined,
        allocations: formattedAllocations,
        notes: notes.trim() || undefined,
      })

      if (res.success && res.data) {
        toast.success(`Receipt ${res.data.receipt_number} recorded & GL journal posted!`)
        onSuccess(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to record payment receipt')
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred'
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-border text-card-foreground rounded-2xl shadow-2xl p-5 sm:p-7 relative animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
              <CreditCard className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                Record Payment Receipt & Settlement
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Collect client payments, allocate across invoices, deduct TDS, and post balanced GL journals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Receipt Type & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Receipt Type
              </Label>
              <Dropdown
                value={receiptType}
                onChange={(val) => setReceiptType(val as ReceiptType)}
                options={[
                  { value: 'MONEY_RECEIPT', label: 'Money Receipt (Against Invoices)' },
                  { value: 'ADVANCE_RECEIPT_VOUCHER', label: 'Advance Receipt Voucher (GST Advance)' },
                ]}
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border justify-between rounded-lg font-semibold"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Client <span className="text-destructive">*</span>
              </Label>
              {preselectedInvoice ? (
                <Input
                  type="text"
                  value={clientName}
                  disabled
                  className="h-10 text-sm font-semibold bg-muted/40 rounded-lg cursor-not-allowed"
                />
              ) : (
                <Dropdown
                  value={clientName}
                  onChange={(val) => {
                    setClientName(val)
                    const found = existingClients.find((c) => c.name === val)
                    setClientId(found?.id || null)
                  }}
                  options={existingClients.map((c) => ({ value: c.name, label: c.name }))}
                  placeholder="Select client..."
                  buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg font-medium"
                />
              )}
            </div>
          </div>

          {/* Payment Instrument Details */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Receipt Date
              </Label>
              <DatePicker
                value={receiptDate}
                onChange={(d) => setReceiptDate(d || getTodayIST())}
                placeholder="Date"
                className="w-full h-10 text-sm rounded-lg bg-background border-border justify-start"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Payment Mode
              </Label>
              <Dropdown
                value={paymentMethod}
                onChange={(val) => setPaymentMethod(val as PaymentMethod)}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
                buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Deposited To Account
              </Label>
              <Dropdown
                value={selectedBankId}
                onChange={(val) => setSelectedBankId(val)}
                options={bankAccounts.map((b) => ({
                  value: b.id,
                  label: `${b.account_name} (${b.bank_name} - ${b.account_number.slice(-4)})`,
                }))}
                placeholder="Select bank / cash ledger..."
                buttonClassName="w-full h-10 text-sm bg-background border-border justify-between rounded-lg"
              />
            </div>
          </div>

          {/* Money Amounts (Received, TDS, Bank Charges, Ref) */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 bg-muted/20 border border-border/80 rounded-xl">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Amount Received (₹) <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                min="0.01"
                step="any"
                placeholder="0.00"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                className="h-10 text-sm font-bold text-foreground rounded-lg"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                TDS Deducted (₹)
              </Label>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="0.00 (u/s 194C / 194J)"
                value={tdsAmount}
                onChange={(e) => setTdsAmount(e.target.value)}
                className="h-10 text-sm rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Bank Charges (₹)
              </Label>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={bankCharges}
                onChange={(e) => setBankCharges(e.target.value)}
                className="h-10 text-sm rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Ref / UTR / Cheque #
              </Label>
              <Input
                type="text"
                placeholder="e.g. UTR-8819201"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="h-10 text-xs font-mono rounded-lg"
              />
            </div>
          </div>

          {/* Multi-Invoice Allocation Grid */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Invoice Allocation Grid
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Allocate received payment against specific outstanding invoices
                </p>
              </div>

              {clientOutstandingInvoices.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAutoAllocate}
                  className="h-8 text-xs font-semibold gap-1.5 rounded-lg border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Allocate Oldest First
                </Button>
              )}
            </div>

            {clientOutstandingInvoices.length === 0 ? (
              <div className="p-4 bg-muted/20 border border-border rounded-xl text-center text-xs text-muted-foreground">
                {clientName
                  ? 'No outstanding invoices found for this client. Any received payment will be recorded as an Advance from Customer.'
                  : 'Please select a client to view their outstanding invoices.'}
              </div>
            ) : (
              <div className="border border-border/80 rounded-xl overflow-x-auto bg-muted/10">
                <table className="w-full text-left text-xs min-w-[650px]">
                  <thead className="bg-muted/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="py-2.5 px-3">Invoice #</th>
                      <th className="py-2.5 px-3">Invoice Date</th>
                      <th className="py-2.5 px-3 text-right">Total (₹)</th>
                      <th className="py-2.5 px-3 text-right">Due (₹)</th>
                      <th className="py-2.5 px-3 w-40 text-right">Allocate Amount (₹)</th>
                      <th className="py-2.5 px-3 w-32 text-right">TDS (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {clientOutstandingInvoices.map((inv) => {
                      const allocatedVal = allocations[inv.id] || ''
                      const tdsVal = tdsAllocations[inv.id] || ''
                      return (
                        <tr key={inv.id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-3 font-mono font-bold text-foreground">
                            {inv.invoice_number}
                          </td>
                          <td className="p-3 text-muted-foreground">
                            {inv.invoice_date}
                          </td>
                          <td className="p-3 text-right font-medium">
                            ₹{inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right font-bold text-rose-600 dark:text-rose-400">
                            ₹{inv.amount_due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-2 text-right">
                            <Input
                              type="number"
                              min="0"
                              max={inv.amount_due}
                              step="any"
                              placeholder="0.00"
                              value={allocatedVal}
                              onChange={(e) =>
                                handleAllocationChange(inv.id, e.target.value, inv.amount_due)
                              }
                              className="h-8 text-xs text-right font-semibold rounded-md"
                            />
                          </td>
                          <td className="p-2 text-right">
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0.00"
                              value={tdsVal}
                              onChange={(e) =>
                                setTdsAllocations((prev) => ({
                                  ...prev,
                                  [inv.id]: e.target.value,
                                }))
                              }
                              className="h-8 text-xs text-right rounded-md"
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Settlement Breakdown Summary */}
          <div className="bg-muted/30 border border-border rounded-xl p-4 space-y-2 text-xs">
            <div className="flex justify-between py-1 text-muted-foreground">
              <span>Total Received (Bank/Cash)</span>
              <span className="font-semibold text-foreground">₹{numReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            {numTds > 0 && (
              <div className="flex justify-between py-0.5 text-muted-foreground">
                <span>TDS Withheld by Client (Dr TDS Receivable)</span>
                <span>₹{numTds.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            <div className="flex justify-between py-1 font-medium border-t border-border/60">
              <span>Total Invoices Allocated (Cr Accounts Receivable)</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                ₹{totalAllocatedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            {advanceRemainder > 0 && (
              <div className="flex justify-between py-1 bg-amber-500/10 border border-amber-500/20 px-2 rounded-lg text-amber-700 dark:text-amber-400 font-semibold">
                <span>Unallocated Remainder (Cr Advance from Customers)</span>
                <span>₹{advanceRemainder.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
          </div>

          {/* Footer buttons */}
          <div className="flex items-center justify-center gap-3 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 shadow-sm"
            >
              {isSubmitting ? 'Recording Payment...' : 'Record Payment'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
