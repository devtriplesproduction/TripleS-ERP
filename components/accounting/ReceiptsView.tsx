'use client'

import { useState, useMemo } from 'react'
import {
  CreditCard,
  Plus,
  Search,
  Download,
  Mail,
  Receipt,
  CheckCircle2,
  DollarSign,
  Building2,
  Calendar,
  Layers,
  Coins,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { AccountingNavTabs } from './AccountingNavTabs'
import { RecordPaymentModal } from './RecordPaymentModal'
import { ReceiptsTable } from './ReceiptsTable'
import { sendDocumentEmailAction } from '@/lib/actions/accounting-documents'
import { generatePaymentReceiptPDF } from '@/lib/utils/accounting-pdf-generator'
import type {
  PaymentReceipt,
  Invoice,
  AccountingCompanySettings,
  BankAccount,
} from '@/types/accounting'

interface ReceiptsViewProps {
  initialReceipts: PaymentReceipt[]
  companySettings: AccountingCompanySettings
  invoices: Invoice[]
  bankAccounts: BankAccount[]
  existingClients: Array<{ id: string; name: string; email?: string; location?: string; phone?: string }>
}

export function ReceiptsView({
  initialReceipts = [],
  companySettings,
  invoices = [],
  bankAccounts = [],
  existingClients = [],
}: ReceiptsViewProps) {
  const [receipts, setReceipts] = useState<PaymentReceipt[]>(initialReceipts)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'MONEY_RECEIPT' | 'ADVANCE_RECEIPT_VOUCHER'>('ALL')
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false)

  // Email modal state
  const [emailModalDoc, setEmailModalDoc] = useState<PaymentReceipt | null>(null)
  const [recipientEmail, setRecipientEmail] = useState('')
  const [customEmailNote, setCustomEmailNote] = useState('')
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  // Metrics
  const metrics = useMemo(() => {
    let totalReceived = 0
    let totalTds = 0
    let totalAdvance = 0
    let settledInvoicesCount = 0

    for (const r of receipts) {
      totalReceived += r.amount_received || 0
      totalTds += r.tds_amount || 0
      totalAdvance += r.advance_amount || 0
      if (r.allocations && r.allocations.length > 0) {
        settledInvoicesCount += r.allocations.length
      }
    }

    return {
      totalReceived,
      totalTds,
      totalAdvance,
      settledInvoicesCount,
      count: receipts.length,
    }
  }, [receipts])

  // Filtered receipts
  const filteredReceipts = useMemo(() => {
    return receipts.filter((r) => {
      const matchesSearch =
        r.receipt_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.client_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.payment_reference && r.payment_reference.toLowerCase().includes(searchQuery.toLowerCase()))

      if (!matchesSearch) return false

      if (activeFilter === 'ALL') return true
      return r.receipt_type === activeFilter
    })
  }, [receipts, searchQuery, activeFilter])

  // Handlers
  const handleDownloadPDF = (receipt: PaymentReceipt) => {
    try {
      const matchingClient = existingClients.find(
        (c) =>
          (receipt.client_id && c.id === receipt.client_id) ||
          c.name.trim().toLowerCase() === (receipt.client_name || '').trim().toLowerCase()
      )
      const clientMeta = matchingClient
        ? {
            address: matchingClient.location,
            phone: matchingClient.phone,
            email: matchingClient.email,
          }
        : undefined
      const doc = generatePaymentReceiptPDF(receipt, companySettings, clientMeta)
      doc.save(`${receipt.receipt_number}.pdf`)
      toast.success(`Downloaded ${receipt.receipt_number}.pdf`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PDF generation failed'
      toast.error(msg)
    }
  }

  const handleOpenEmailModal = (receipt: PaymentReceipt) => {
    setEmailModalDoc(receipt)
    const client = existingClients.find((c) => c.name.toLowerCase() === receipt.client_name.toLowerCase())
    setRecipientEmail(client?.email || '')
    setCustomEmailNote('')
  }

  const handleSendEmail = async () => {
    if (!emailModalDoc) return
    if (!recipientEmail || !recipientEmail.includes('@')) {
      toast.error('Please enter a valid recipient email address.')
      return
    }

    setIsSendingEmail(true)
    try {
      const res = await sendDocumentEmailAction(
        'RECEIPT',
        emailModalDoc.id,
        recipientEmail.trim(),
        customEmailNote.trim() || undefined
      )

      if (res.success) {
        toast.success(`Receipt acknowledgment email sent to ${recipientEmail}!`)
        setEmailModalDoc(null)
      } else {
        toast.error(res.error || 'Failed to send email')
      }
    } catch {
      toast.error('An unexpected error occurred while sending email.')
    } finally {
      setIsSendingEmail(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Navigation Tabs */}
      <AccountingNavTabs />

      {/* Header & Record Action */}
      <PageHeader
        title="Payment Receipts"
        subtitle="Track client payments and settlements"
        icon={Receipt}
        actions={
          <Button
            onClick={() => setIsRecordModalOpen(true)}
            className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Record Payment Receipt
          </Button>
        }
      />

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Total Collections</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            ₹{metrics.totalReceived.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Across {metrics.count} payment receipts
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>TDS Withheld</span>
            <Coins className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-purple-600 dark:text-purple-400">
            ₹{metrics.totalTds.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Dr TDS Receivable (1050)
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Invoices Settled</span>
            <Receipt className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            {metrics.settledInvoicesCount}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Direct invoice allocations
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Advances Held</span>
            <CheckCircle2 className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            ₹{metrics.totalAdvance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Unallocated client advances
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveFilter('ALL')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              activeFilter === 'ALL'
                ? 'glass-active'
                : 'glass text-muted-foreground hover:text-foreground'
            )}
          >
            All Receipts
          </button>
          <button
            onClick={() => setActiveFilter('MONEY_RECEIPT')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              activeFilter === 'MONEY_RECEIPT'
                ? 'glass-active'
                : 'glass text-muted-foreground hover:text-foreground'
            )}
          >
            Money Receipts (Invoices)
          </button>
          <button
            onClick={() => setActiveFilter('ADVANCE_RECEIPT_VOUCHER')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              activeFilter === 'ADVANCE_RECEIPT_VOUCHER'
                ? 'glass-active'
                : 'glass text-muted-foreground hover:text-foreground'
            )}
          >
            Advance Vouchers (GST)
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search receipt #, client, UTR..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Receipts Table */}
      <ReceiptsTable
        receipts={filteredReceipts}
        invoices={invoices}
        onDownloadPDF={handleDownloadPDF}
        onOpenEmailModal={handleOpenEmailModal}
      />

      {/* Record Payment Modal */}
      <RecordPaymentModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSuccess={(newReceipt) => {
          setReceipts((prev) => [newReceipt, ...prev])
        }}
        allInvoices={invoices}
        bankAccounts={bankAccounts}
        existingClients={existingClients}
      />

      {/* Send Email Modal */}
      {emailModalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl p-5 text-card-foreground">
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-500" />
              Send Receipt {emailModalDoc.receipt_number}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Email receipt acknowledgment for ₹{emailModalDoc.amount_received.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>

            <div className="mt-4 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-muted-foreground uppercase">Recipient Email</Label>
                <Input
                  type="email"
                  placeholder="client@company.com"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  className="h-9 text-xs rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-muted-foreground uppercase">Custom Note</Label>
                <Input
                  type="text"
                  placeholder="e.g. Thank you for your payment..."
                  value={customEmailNote}
                  onChange={(e) => setCustomEmailNote(e.target.value)}
                  className="h-9 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button variant="outline" size="sm" onClick={() => setEmailModalDoc(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSendEmail}
                disabled={isSendingEmail}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                {isSendingEmail ? 'Sending...' : 'Send Receipt'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
