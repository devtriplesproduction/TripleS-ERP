'use client'

import { useState, useMemo, useEffect } from 'react'
import {
  Receipt,
  Plus,
  Search,
  Download,
  Mail,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  XCircle,
  DollarSign,
  Clock,
  Ban,
  Calendar,
  Layers,
  Trash2,
  MoreVertical,
  Eye,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/ui/pagination'
import { useUrlPagination } from '@/hooks/useUrlPagination'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { getTodayIST } from '@/lib/utils/date'
import { CreateInvoiceModal } from './CreateInvoiceModal'
import { RecordPaymentModal } from './RecordPaymentModal'
import { ReceiptsTable } from './ReceiptsTable'
import {
  issueInvoiceAction,
  cancelInvoiceAction,
  deleteInvoiceAction,
  sendDocumentEmailAction,
} from '@/lib/actions/accounting-documents'
import {
  generateInvoicePDF,
  generatePaymentReceiptPDF,
} from '@/lib/utils/accounting-pdf-generator'
import type {
  Invoice,
  PaymentReceipt,
  AccountingCompanySettings,
  BankAccount,
  AccountingTermsTemplate,
} from '@/types/accounting'

interface InvoicesViewProps {
  initialInvoices: Invoice[]
  initialReceipts?: PaymentReceipt[]
  companySettings: AccountingCompanySettings
  bankAccounts: BankAccount[]
  existingClients: Array<{ id: string; name: string; email?: string; location?: string; phone?: string }>
  termsTemplates?: AccountingTermsTemplate[]
}

const STATUS_FILTERS = [
  { key: 'ALL', label: 'All Invoices' },
  { key: 'ISSUED', label: 'Issued / Open' },
  { key: 'OVERDUE', label: 'Overdue' },
  { key: 'RECEIPTS', label: 'Receipts' },
]

export function InvoicesView({
  initialInvoices = [],
  initialReceipts = [],
  companySettings,
  bankAccounts = [],
  existingClients = [],
  termsTemplates = [],
}: InvoicesViewProps) {
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices)
  const [receipts, setReceipts] = useState<PaymentReceipt[]>(initialReceipts)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('ALL')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  useEffect(() => {
    if (!openMenuId) return
    const handleOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest('[data-action-menu]')) {
        setOpenMenuId(null)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [openMenuId])
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null)
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null)
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null)

  // Email modal state
  const [emailModalDoc, setEmailModalDoc] = useState<{
    type: 'INVOICE' | 'RECEIPT'
    id: string
    number: string
    clientName: string
    amount: number
  } | null>(null)
  const [recipientEmail, setRecipientEmail] = useState('')
  const [customEmailNote, setCustomEmailNote] = useState('')
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  const todayStr = getTodayIST()

  // Compute metrics
  const metrics = useMemo(() => {
    let totalInvoiced = 0
    let totalReceived = 0
    let totalOutstanding = 0
    let overdueCount = 0
    let overdueAmount = 0

    for (const inv of invoices) {
      if (inv.status === 'CANCELLED' || inv.status === 'CREDIT_NOTED' || inv.status === 'DRAFT') {
        continue
      }
      totalInvoiced += inv.grand_total || 0
      totalReceived += inv.amount_paid || 0
      totalOutstanding += inv.amount_due || 0

      const isOverdue = inv.amount_due > 0 && inv.due_date < todayStr
      if (isOverdue) {
        overdueCount++
        overdueAmount += inv.amount_due
      }
    }

    return {
      totalInvoiced,
      totalReceived,
      totalOutstanding,
      overdueCount,
      overdueAmount,
    }
  }, [invoices, todayStr])

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const matchesSearch =
        inv.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inv.client_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (inv.project_name && inv.project_name.toLowerCase().includes(searchQuery.toLowerCase()))

      if (!matchesSearch) return false

      const isOverdue = inv.amount_due > 0 && inv.due_date < todayStr && inv.status !== 'CANCELLED'

      if (activeFilter === 'ALL') return true
      if (activeFilter === 'OVERDUE') return isOverdue
      if (activeFilter === 'ISSUED') {
        return (inv.status === 'ISSUED' || inv.status === 'PARTIALLY_PAID') && !isOverdue
      }
      return inv.status === activeFilter
    })
  }, [invoices, searchQuery, activeFilter, todayStr])

  const {
    page: invoicePage,
    pageSize: invoicePageSize,
    setPage: setInvoicePage,
    setPageSize: setInvoicePageSize,
    resetPage: resetInvoicePage,
  } = useUrlPagination({
    defaultPageSize: 10,
    total: filteredInvoices.length,
  })

  useEffect(() => {
    resetInvoicePage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, activeFilter])

  const paginatedInvoices = useMemo(() => {
    const start = (invoicePage - 1) * invoicePageSize
    return filteredInvoices.slice(start, start + invoicePageSize)
  }, [filteredInvoices, invoicePage, invoicePageSize])

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.toLowerCase()
    return receipts.filter(
      (r) =>
        r.receipt_number.toLowerCase().includes(q) ||
        r.client_name.toLowerCase().includes(q) ||
        (r.payment_reference && r.payment_reference.toLowerCase().includes(q))
    )
  }, [receipts, searchQuery])

  const getDocumentForInvoice = (invoice: Invoice) => {
    if (invoice.status === 'PAID') {
      const matchingReceipt = receipts.find(
        (r) =>
          (r.allocations || []).some(
            (a) => a.invoice_id === invoice.id || a.invoice_number === invoice.invoice_number
          ) ||
          (r.client_name?.toLowerCase() === invoice.client_name?.toLowerCase() &&
            Math.abs((r.amount_received || 0) - (invoice.amount_paid || invoice.grand_total)) < 0.01)
      )
      const matchingClient = existingClients.find(
        (c) =>
          (invoice.client_id && c.id === invoice.client_id) ||
          c.name.trim().toLowerCase() === (invoice.client_name || '').trim().toLowerCase()
      )
      const clientMeta = matchingClient
        ? {
            address: matchingClient.location,
            phone: matchingClient.phone,
            email: matchingClient.email,
          }
        : undefined
      if (matchingReceipt) {
        return generatePaymentReceiptPDF(matchingReceipt, companySettings, clientMeta)
      }
      const paidAmt = invoice.amount_paid || invoice.grand_total
      const fallbackReceipt: PaymentReceipt = {
        id: `rcpt-${invoice.id}`,
        receipt_number: invoice.invoice_number.replace(/^INV/i, 'RCPT'),
        receipt_type: 'MONEY_RECEIPT',
        client_id: invoice.client_id || null,
        client_name: invoice.client_name,
        receipt_date: (invoice.updated_at || invoice.invoice_date).slice(0, 10),
        payment_method: 'Bank Transfer',
        amount_received: paidAmt,
        tds_amount: invoice.tds_deducted || 0,
        bank_charges: 0,
        total_credit_amount: paidAmt + (invoice.tds_deducted || 0),
        advance_amount: 0,
        gst_rate: 0,
        cgst_amount: invoice.cgst_amount || 0,
        sgst_amount: invoice.sgst_amount || 0,
        igst_amount: invoice.igst_amount || 0,
        allocations: [
          {
            id: `alloc-${invoice.id}`,
            receipt_id: `rcpt-${invoice.id}`,
            invoice_id: invoice.id,
            invoice_number: invoice.invoice_number,
            allocated_amount: paidAmt,
            tds_allocated: invoice.tds_deducted || 0,
          },
        ],
        notes: invoice.items?.map((i) => i.description).filter(Boolean).join(', ') || undefined,
        created_at: invoice.updated_at || invoice.created_at,
        updated_at: invoice.updated_at || invoice.created_at,
      }
      return generatePaymentReceiptPDF(fallbackReceipt, companySettings, clientMeta)
    }
    const matchingClient = existingClients.find(
      (c) =>
        (invoice.client_id && c.id === invoice.client_id) ||
        c.name.trim().toLowerCase() === (invoice.client_name || '').trim().toLowerCase()
    )
    const clientMeta = matchingClient
      ? {
          address: matchingClient.location,
          phone: matchingClient.phone,
          email: matchingClient.email,
        }
      : undefined
    return generateInvoicePDF(invoice, companySettings, clientMeta)
  }

  const handlePreviewPDF = (invoice: Invoice) => {
    try {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
      const doc = getDocumentForInvoice(invoice)
      const blob = doc.output('blob')
      setPreviewPdfUrl(URL.createObjectURL(blob))
      setPreviewInvoice(invoice)
    } catch {
      toast.error('Failed to generate preview')
    }
  }

  const closePreviewModal = () => {
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
    setPreviewPdfUrl(null)
    setPreviewInvoice(null)
  }

  // Handlers
  const handleDownloadPDF = (invoice: Invoice) => {
    try {
      if (invoice.status === 'PAID') {
        const matchingReceipt = receipts.find(
          (r) =>
            (r.allocations || []).some(
              (a) => a.invoice_id === invoice.id || a.invoice_number === invoice.invoice_number
            ) ||
            (r.client_name?.toLowerCase() === invoice.client_name?.toLowerCase() &&
              Math.abs((r.amount_received || 0) - (invoice.amount_paid || invoice.grand_total)) < 0.01)
        )
        if (matchingReceipt) {
          handleDownloadReceiptPDF(matchingReceipt)
          return
        }
      }
      const doc = getDocumentForInvoice(invoice)
      const filename =
        invoice.status === 'PAID'
          ? `${invoice.invoice_number.replace(/^INV/i, 'RCPT')}.pdf`
          : `${invoice.invoice_number}.pdf`
      doc.save(filename)
      toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PDF generation failed'
      toast.error(msg)
    }
  }

  const handleDownloadReceiptPDF = (receipt: PaymentReceipt) => {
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

  const handleOpenEmailModal = (invoice: Invoice) => {
    setEmailModalDoc({
      type: 'INVOICE',
      id: invoice.id,
      number: invoice.invoice_number,
      clientName: invoice.client_name,
      amount: invoice.grand_total,
    })
    const client = existingClients.find((c) => c.name.toLowerCase() === invoice.client_name.toLowerCase())
    setRecipientEmail(client?.email || '')
    setCustomEmailNote('')
  }

  const handleOpenReceiptEmailModal = (receipt: PaymentReceipt) => {
    setEmailModalDoc({
      type: 'RECEIPT',
      id: receipt.id,
      number: receipt.receipt_number,
      clientName: receipt.client_name,
      amount: receipt.amount_received,
    })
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
        emailModalDoc.type,
        emailModalDoc.id,
        recipientEmail.trim(),
        customEmailNote.trim() || undefined
      )

      if (res.success) {
        toast.success(
          emailModalDoc.type === 'RECEIPT'
            ? `Receipt acknowledgment email sent to ${recipientEmail}!`
            : `Invoice email sent to ${recipientEmail}!`
        )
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

  const handleIssueDraft = async (id: string) => {
    setActionLoadingId(id)
    try {
      const res = await issueInvoiceAction(id)
      if (res.success && res.data) {
        toast.success(`Invoice ${res.data.invoice_number} issued and GL journal posted!`)
        setInvoices((prev) => prev.map((inv) => (inv.id === id ? res.data! : inv)))
      } else {
        toast.error(res.error || 'Failed to issue invoice')
      }
    } catch {
      toast.error('Issue failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleCancel = async (id: string) => {
    const reason = prompt('Please enter cancellation reason:')
    if (!reason) return

    setActionLoadingId(id)
    try {
      const res = await cancelInvoiceAction(id, reason)
      if (res.success && res.data) {
        toast.success(`Invoice cancelled and reversing journal posted.`)
        setInvoices((prev) => prev.map((inv) => (inv.id === id ? res.data! : inv)))
      } else {
        toast.error(res.error || 'Failed to cancel invoice')
      }
    } catch {
      toast.error('Cancellation failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingInvoice) return
    setActionLoadingId(deletingInvoice.id)
    try {
      const res = await deleteInvoiceAction(deletingInvoice.id)
      if (res.success) {
        toast.success(`Invoice ${deletingInvoice.invoice_number} deleted.`)
        setInvoices((prev) => prev.filter((inv) => inv.id !== deletingInvoice.id))
        setDeletingInvoice(null)
      } else {
        toast.error(res.error || 'Failed to delete invoice')
      }
    } catch {
      toast.error('Deletion failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const getStatusBadge = (inv: Invoice) => {
    const isOverdue = inv.amount_due > 0 && inv.due_date < todayStr && inv.status !== 'CANCELLED' && inv.status !== 'DRAFT'
    if (isOverdue) {
      return (
        <Badge variant="outline" className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 font-semibold">
          Overdue
        </Badge>
      )
    }

    switch (inv.status) {
      case 'DRAFT':
        return <Badge variant="outline" className="bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30">Draft</Badge>
      case 'ISSUED':
        return <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 font-semibold">Issued</Badge>
      case 'PARTIALLY_PAID':
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 font-semibold">Partial</Badge>
      case 'PAID':
        return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-semibold">Paid</Badge>
      case 'CANCELLED':
        return <Badge variant="outline" className="bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/30">Cancelled</Badge>
      case 'CREDIT_NOTED':
        return <Badge variant="outline" className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 font-semibold">Credit Noted</Badge>
      default:
        return <Badge variant="outline">{inv.status}</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Create Action */}
      <PageHeader
        title="Invoices & Billing"
        subtitle="Track client invoices and billing records"
        actions={
          <Button
            onClick={() => setIsCreateModalOpen(true)}
            className="w-full sm:w-auto h-9 btn-primary-glow font-semibold gap-2"
          >
            <Plus className="w-4 h-4" />
            Create Invoice
          </Button>
        }
      />

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Total Invoiced</span>
            <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500/85 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-foreground truncate">
            ₹{metrics.totalInvoiced.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Issued revenue billings
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Received (Paid)</span>
            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:w-4 text-emerald-500/85 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-emerald-600/90 dark:text-emerald-400/85 truncate">
            ₹{metrics.totalReceived.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Cleared cash/bank receipts
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Outstanding Due</span>
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500/85 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-amber-600/90 dark:text-amber-400/85 truncate">
            ₹{metrics.totalOutstanding.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Accounts receivable pending
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Overdue Amount</span>
            <AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500/85 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-rose-600/90 dark:text-rose-400/85 truncate">
            ₹{metrics.overdueAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            {metrics.overdueCount} invoices past due date
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 pt-1 sm:pt-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setActiveFilter(f.key)}
              className={cn(
                'px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap',
                activeFilter === f.key
                  ? 'glass-active'
                  : 'glass text-muted-foreground hover:text-foreground'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder={
              activeFilter === 'RECEIPTS'
                ? 'Search receipt #, client, UTR...'
                : 'Search invoice #, client, project...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Invoices or Receipts Table */}
      {activeFilter === 'RECEIPTS' ? (
        <ReceiptsTable
          receipts={filteredReceipts}
          invoices={invoices}
          onDownloadPDF={handleDownloadReceiptPDF}
          onOpenEmailModal={handleOpenReceiptEmailModal}
        />
      ) : (
        <div className="space-y-4">
        {/* Mobile Invoice Cards (< 768px) */}
        <div className="md:hidden space-y-2.5">
          {filteredInvoices.length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-8 text-center text-muted-foreground shadow-xs">
              <Receipt className="w-9 h-9 mx-auto opacity-30 mb-2" />
              <p className="font-semibold text-sm text-foreground">No invoices found</p>
              <p className="text-xs mt-0.5">Create an invoice or adjust your filters.</p>
            </div>
          ) : (
            paginatedInvoices.map((inv) => {
              const isOverdue =
                inv.amount_due > 0 &&
                inv.due_date < todayStr &&
                inv.status !== 'CANCELLED' &&
                inv.status !== 'DRAFT'

              return (
                <div
                  key={inv.id}
                  className="bg-card border border-border rounded-xl p-3.5 space-y-2.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-foreground">
                          {inv.invoice_number}
                        </span>
                        {inv.invoice_type !== 'TAX_INVOICE' && (
                          <span className="text-[10px] font-sans font-semibold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                            {inv.invoice_type === 'PROFORMA' ? 'PI' : 'BOS'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-foreground truncate mt-0.5">
                        {inv.client_name}
                      </p>
                    </div>
                    <div className="shrink-0">{getStatusBadge(inv)}</div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/60 text-xs">
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Grand Total</span>
                      <span className="font-mono font-semibold text-foreground">
                        ₹{inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-muted-foreground block">Amount Due</span>
                      {inv.amount_due > 0 ? (
                        <span
                          className={cn(
                            'font-mono font-bold',
                            isOverdue
                              ? 'text-rose-600/90 dark:text-rose-400/85'
                              : 'text-amber-600/90 dark:text-amber-400/85'
                          )}
                        >
                          ₹{inv.amount_due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      ) : (
                        <span className="font-mono font-bold text-emerald-600/90 dark:text-emerald-400/85">
                          ₹0.00
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground">
                      {inv.invoice_date} • Due {inv.due_date}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => handlePreviewPDF(inv)}
                      className="h-7 px-2.5 text-[11px] gap-1 shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      Preview
                    </Button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="hidden md:block bg-card border border-border rounded-2xl overflow-visible shadow-xs">
        <div className="overflow-x-auto md:overflow-visible">
          <table className="w-full text-left text-xs min-w-[850px]">
 <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground">
              <tr>
 <th className="py-3 px-4 whitespace-nowrap">Invoice #</th>
 <th className="py-3 px-4 whitespace-nowrap">Client</th>
 <th className="py-3 px-3 whitespace-nowrap">Date</th>
 <th className="py-3 px-3 whitespace-nowrap">Due Date</th>
 <th className="py-3 px-3 text-right whitespace-nowrap">Grand Total (₹)</th>
 <th className="py-3 px-3 text-right whitespace-nowrap">Amount Due (₹)</th>
 <th className="py-3 px-3 text-center whitespace-nowrap">Status</th>
 <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <Receipt className="w-10 h-10 mx-auto opacity-30 mb-2" />
                    <p className="font-semibold text-sm">No invoices found</p>
                    <p className="text-xs mt-0.5">Create an invoice or adjust your filters.</p>
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((inv, idx) => {
                  const isOverdue =
                    inv.amount_due > 0 &&
                    inv.due_date < todayStr &&
                    inv.status !== 'CANCELLED' &&
                    inv.status !== 'DRAFT'

                  return (
                    <tr key={inv.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-foreground whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{inv.invoice_number}</span>
                          {inv.invoice_type !== 'TAX_INVOICE' && (
                            <span className="text-[10px] font-sans font-semibold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                              {inv.invoice_type === 'PROFORMA' ? 'PI' : 'BOS'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium text-foreground whitespace-nowrap max-w-[180px] truncate" title={inv.client_name}>
                        {inv.client_name}
                      </td>
                      <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                        {inv.invoice_date}
                      </td>
                      <td className={cn('py-3 px-3 font-medium whitespace-nowrap', isOverdue ? 'text-rose-600/90 dark:text-rose-400/85 font-bold' : 'text-muted-foreground')}>
                        {inv.due_date}
                      </td>
                      <td className="py-3 px-3 text-right font-medium text-foreground whitespace-nowrap font-mono">
                        ₹{inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-foreground whitespace-nowrap font-mono">
                        {inv.amount_due > 0 ? (
                          <span className={isOverdue ? 'text-rose-600/90 dark:text-rose-400/85' : 'text-amber-600/90 dark:text-amber-400/85'}>
                            ₹{inv.amount_due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-emerald-600/90 dark:text-emerald-400/85">₹0.00</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {getStatusBadge(inv)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div
                          data-action-menu
                          className="relative inline-block text-left"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setOpenMenuId((prev) => (prev === inv.id ? null : inv.id))}
                            aria-label="Invoice actions"
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </Button>

                          {openMenuId === inv.id && (
                            <div
                              className={cn(
                                'absolute right-0 z-50 w-48 rounded-xl border border-border bg-popover p-1.5 shadow-xl text-left',
                                idx >= paginatedInvoices.length - 2 && paginatedInvoices.length > 2
                                  ? 'bottom-full mb-1'
                                  : 'top-full mt-1'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null)
                                  handlePreviewPDF(inv)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                                Preview
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null)
                                  handleDownloadPDF(inv)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 text-muted-foreground" />
                                {inv.status === 'PAID' ? 'Download Receipt' : 'Download PDF'}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null)
                                  handleOpenEmailModal(inv)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                              >
                                <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                                Send Email
                              </button>

                              {inv.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  disabled={actionLoadingId === inv.id}
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleIssueDraft(inv.id)
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Issue Invoice
                                </button>
                              )}

                              {inv.amount_due > 0 && inv.status !== 'DRAFT' && inv.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    setPaymentModalInvoice(inv)
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  Record Payment
                                </button>
                              )}

                              {inv.status === 'ISSUED' && inv.amount_paid === 0 && (
                                <button
                                  type="button"
                                  disabled={actionLoadingId === inv.id}
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleCancel(inv.id)
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Cancel Invoice
                                </button>
                              )}

                              <div className="my-1 border-t border-border/60" />

                              <button
                                type="button"
                                disabled={actionLoadingId === inv.id}
                                onClick={() => {
                                  setOpenMenuId(null)
                                  setDeletingInvoice(inv)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Pagination
        total={filteredInvoices.length}
        page={invoicePage}
        pageSize={invoicePageSize}
        defaultPageSize={10}
        onPageChange={setInvoicePage}
        onPageSizeChange={setInvoicePageSize}
        itemLabel="invoices"
      />
      </div>
      )}

      {/* Create Invoice Modal */}
      <CreateInvoiceModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={(newInv) => {
          setInvoices((prev) => [newInv, ...prev])
        }}
        companyState={companySettings.state || '07-Delhi'}
        bankAccounts={bankAccounts}
        existingClients={existingClients}
        termsTemplates={termsTemplates}
      />

      {/* Record Payment Modal */}
      {paymentModalInvoice && (
        <RecordPaymentModal
          isOpen={!!paymentModalInvoice}
          onClose={() => setPaymentModalInvoice(null)}
          onSuccess={(receipt) => {
            setReceipts((prev) => [receipt, ...prev])
            // Re-fetch or update invoice paid amount locally
            setInvoices((prev) =>
              prev.map((inv) => {
                const alloc = receipt.allocations?.find((a) => a.invoice_id === inv.id)
                if (alloc) {
                  const newPaid = inv.amount_paid + alloc.allocated_amount
                  const newDue = Math.max(0, inv.grand_total - newPaid)
                  return {
                    ...inv,
                    amount_paid: newPaid,
                    amount_due: newDue,
                    status: newDue <= 0 ? 'PAID' : 'PARTIALLY_PAID',
                  }
                }
                return inv
              })
            )
            setPaymentModalInvoice(null)
          }}
          preselectedInvoice={paymentModalInvoice}
          allInvoices={invoices}
          bankAccounts={bankAccounts}
          existingClients={existingClients}
        />
      )}

      {/* Send Email Modal */}
      {emailModalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl p-5 text-card-foreground">
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-500" />
              Send {emailModalDoc.type === 'RECEIPT' ? 'Receipt' : 'Invoice'} {emailModalDoc.number}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {emailModalDoc.type === 'RECEIPT'
                ? `Email receipt acknowledgment for ₹${emailModalDoc.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                : `Email invoice billing for ₹${emailModalDoc.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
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
                <Label className="text-xs font-bold text-muted-foreground uppercase">Custom Message</Label>
                <Input
                  type="text"
                  placeholder="e.g. Please find attached invoice for services rendered..."
                  value={customEmailNote}
                  onChange={(e) => setCustomEmailNote(e.target.value)}
                  className="h-9 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 pt-3 border-t border-border">
              <Button variant="outline" size="sm" onClick={() => setEmailModalDoc(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const docLabel = emailModalDoc.type === 'RECEIPT' ? 'Payment Receipt' : 'Invoice'
                  const subject = `${docLabel} ${emailModalDoc.number} from Triple S Production`
                  const bodyLines = [
                    `Dear ${emailModalDoc.clientName},`,
                    '',
                    `Please find ${docLabel.toLowerCase()} ${emailModalDoc.number} for Rs. ${emailModalDoc.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`,
                    customEmailNote.trim() ? `\n${customEmailNote.trim()}` : '',
                    '',
                    'Warm regards,',
                    'Triple S Production',
                  ].filter((l) => l !== undefined)
                  const mailtoUrl = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`
                  window.open(mailtoUrl, '_blank')
                }}
              >
                Open in Email App
              </Button>
              <Button
                size="sm"
                onClick={handleSendEmail}
                disabled={isSendingEmail}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                {isSendingEmail
                  ? 'Sending...'
                  : emailModalDoc.type === 'RECEIPT'
                    ? 'Send Receipt'
                    : 'Send Invoice'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice / Receipt PDF Preview Modal */}
      {previewInvoice && previewPdfUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-2.5 sm:p-5 bg-black/70 backdrop-blur-xs">
          <div className="w-[95vw] max-w-4xl h-[86dvh] sm:h-[90dvh] flex flex-col overflow-hidden bg-card border border-border rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-border shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-bold text-foreground truncate">
                  {previewInvoice.status === 'PAID' ? 'Receipt Preview' : 'Invoice Preview'} ·{' '}
                  {previewInvoice.invoice_number}
                </h3>
                <p className="text-xs text-muted-foreground truncate">
                  {previewInvoice.client_name} · ₹
                  {previewInvoice.grand_total.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleDownloadPDF(previewInvoice)}
                  className="hidden sm:inline-flex gap-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  {previewInvoice.status === 'PAID' ? 'Download Receipt' : 'Download PDF'}
                </Button>
                <button
                  type="button"
                  onClick={closePreviewModal}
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
                title={`Preview ${previewInvoice.invoice_number}`}
                className="w-full h-full rounded-xl border border-border bg-white"
              />
            </div>
            <div className="sm:hidden grid grid-cols-2 gap-2.5 px-4 py-3 border-t border-border bg-card shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closePreviewModal}
                className="w-full h-9 text-xs"
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handleDownloadPDF(previewInvoice)}
                className="w-full h-9 gap-1.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                {previewInvoice.status === 'PAID' ? 'Download Receipt' : 'Download PDF'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deletingInvoice}
        onOpenChange={(op) => !op && setDeletingInvoice(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Invoice"
        description={
          deletingInvoice
            ? `Are you sure you want to permanently delete invoice ${deletingInvoice.invoice_number} for ${deletingInvoice.client_name}? Any associated journal entries will be reversed.`
            : ''
        }
        confirmText="Delete Invoice"
        variant="destructive"
      />
    </div>
  )
}
