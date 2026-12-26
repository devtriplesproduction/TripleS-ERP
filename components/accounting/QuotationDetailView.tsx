'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  FileText,
  History,
  Copy,
  Download,
  Printer,
  Send,
  CheckCircle2,
  RotateCcw,
  XCircle,
  Pencil,
  AlertCircle,
  Mail,
  ArrowRight,
  X,
  Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { CreateQuotationModal } from './CreateQuotationModal'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  updateQuotationStatusAction,
  createQuotationVersionAction,
  sendDocumentEmailAction,
} from '@/lib/actions/accounting-documents'
import { generateQuotationPDF } from '@/lib/utils/accounting-pdf-generator'
import { THANK_YOU_IMAGE_DATA_URL } from '@/lib/utils/thankyou-image-data'
import { TSP_LOGO_DATA_URL } from '@/lib/utils/tsp-logo-data'
import type {
  Quotation,
  AccountingCompanySettings,
  QuotationStatus,
} from '@/types/accounting'

interface QuotationDetailViewProps {
  initialQuotation: Quotation
  allVersions: Quotation[]
  companySettings: AccountingCompanySettings
  existingClients: Array<{ id: string; name: string; email?: string; location?: string }>
}

function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const parts = dateStr.split('T')[0]?.split('-')
  if (parts?.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`
  }
  return dateStr
}

function formatCurrency(amount: number, symbol = '₹'): string {
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function getStatusPill(status: QuotationStatus) {
  switch (status) {
    case 'DRAFT':
      return {
        label: 'Draft',
        dot: 'bg-muted-foreground',
        cls: 'bg-muted/70 text-muted-foreground border-border',
      }
    case 'SENT':
      return {
        label: 'Sent',
        dot: 'bg-sky-500',
        cls: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
      }
    case 'APPROVED':
      return {
        label: 'Approved',
        dot: 'bg-emerald-500',
        cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      }
    case 'CONVERTED':
      return {
        label: 'Converted',
        dot: 'bg-violet-500',
        cls: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25',
      }
    case 'REJECTED':
      return {
        label: 'Rejected',
        dot: 'bg-rose-500',
        cls: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
      }
    case 'EXPIRED':
      return {
        label: 'Expired',
        dot: 'bg-amber-500',
        cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
      }
    default:
      return {
        label: status,
        dot: 'bg-muted-foreground',
        cls: 'bg-muted text-muted-foreground border-border',
      }
  }
}

export function QuotationDetailView({
  initialQuotation,
  allVersions,
  companySettings,
  existingClients,
}: QuotationDetailViewProps) {
  const router = useRouter()
  const [quotation, setQuotation] = useState<Quotation>(initialQuotation)
  const [versions, setVersions] = useState<Quotation[]>(allVersions)
  const [isLoading, setIsLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false)

  // Email modal state
  const [isEmailOpen, setIsEmailOpen] = useState(false)
  const matchedClient = useMemo(
    () =>
      existingClients.find(
        (c) => c.name.toLowerCase() === quotation.client_name.toLowerCase()
      ),
    [existingClients, quotation.client_name]
  )
  const [recipientEmail, setRecipientEmail] = useState(matchedClient?.email || '')
  const [customEmailNote, setCustomEmailNote] = useState('')
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  const currencySymbol = companySettings.currency_symbol || '₹'
  const statusMeta = getStatusPill(quotation.status)
  const versionLabel = `V${quotation.version || 1}`
  const supplyBadge = quotation.supply_type === 'INTER_STATE' ? 'IGST' : 'CGST + SGST'

  const companyAddress = useMemo(() => {
    if (companySettings.company_address) return companySettings.company_address
    return [
      companySettings.address_line,
      companySettings.city,
      companySettings.state,
      companySettings.zip_code,
    ]
      .filter(Boolean)
      .join(', ')
  }, [companySettings])

  const companyEmail =
    companySettings.email || companySettings.contact_email || 'info@triplesproduction.com'
  const companyPhone =
    companySettings.mobile_number ||
    companySettings.telephone ||
    companySettings.contact_phone ||
    '+91 8956183973'
  const companyWebsite = companySettings.website || 'www.triplesproduction.com'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(quotation.quotation_number)
      setCopied(true)
      toast.success(`Copied ${quotation.quotation_number}`)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Unable to copy to clipboard')
    }
  }

  const handleDownloadPDF = () => {
    try {
      const doc = generateQuotationPDF(quotation, companySettings)
      doc.save(`${quotation.quotation_number}.pdf`)
      toast.success(`Downloaded ${quotation.quotation_number}.pdf`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'PDF generation failed')
    }
  }

  const handlePrint = () => {
    window.print()
  }

  const handleStatusUpdate = async (newStatus: QuotationStatus) => {
    setIsLoading(true)
    try {
      const res = await updateQuotationStatusAction(quotation.id, newStatus)
      if (res.success && res.data) {
        setQuotation(res.data)
        setVersions((prev) =>
          prev.map((v) => (v.id === res.data!.id ? res.data! : v))
        )
        toast.success(`Quotation marked as ${newStatus}`)
      } else {
        toast.error(res.error || 'Failed to update quotation status')
      }
    } catch {
      toast.error('Failed to update quotation status')
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreateRevision = async () => {
    setIsLoading(true)
    try {
      const res = await createQuotationVersionAction(quotation.id)
      if (res.success && res.data) {
        toast.success(`Created draft revision ${res.data.quotation_number}`)
        router.push(`/accounting/quotations/${res.data.id}`)
      } else {
        toast.error(res.error || 'Failed to create revision')
      }
    } catch {
      toast.error('Failed to create revision')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSendEmail = async () => {
    if (!recipientEmail || !recipientEmail.includes('@')) {
      toast.error('Please enter a valid recipient email address.')
      return
    }
    setIsSendingEmail(true)
    try {
      const res = await sendDocumentEmailAction(
        'QUOTATION',
        quotation.id,
        recipientEmail.trim(),
        customEmailNote.trim() || undefined
      )
      if (res.success) {
        toast.success(`Quotation sent to ${recipientEmail}`)
        if (quotation.status === 'DRAFT') {
          setQuotation((prev) => ({ ...prev, status: 'SENT' }))
        }
        setIsEmailOpen(false)
      } else {
        toast.error(res.error || 'Failed to send email')
      }
    } catch {
      toast.error('An unexpected error occurred while sending email.')
    } finally {
      setIsSendingEmail(false)
    }
  }

  const items = quotation.items || []

  return (
    <div className="space-y-4 pb-10">
      {/* 1. Top Header & Utility Bar */}
      <div className="bg-card border border-border rounded-2xl px-4 py-3.5 sm:px-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
          <Link
            href="/accounting/quotations"
            aria-label="Back to Quotations"
            title="Back to Quotations"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="hidden sm:block h-7 w-px bg-border shrink-0" />

          <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-sm sm:text-base font-extrabold font-mono tracking-tight text-foreground truncate">
                {quotation.quotation_number}
              </h1>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-primary/10 text-primary border border-primary/20 shrink-0">
                {versionLabel}
              </span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border shrink-0">
                {supplyBadge}
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0',
                  statusMeta.cls
                )}
              >
                <span className={cn('w-1.5 h-1.5 rounded-full', statusMeta.dot)} />
                {statusMeta.label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 xl:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            className="h-8 px-3 rounded-lg text-xs font-semibold gap-1.5"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-muted-foreground" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleDownloadPDF}
            className="h-8 px-3.5 rounded-lg text-xs font-semibold gap-1.5 shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="h-8 px-3 rounded-lg text-xs font-semibold gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-muted-foreground" />
            Print
          </Button>
        </div>
      </div>

      {/* 2. Rejection / Conversion Status Banner */}
      {quotation.status === 'REJECTED' && (
        <div className="bg-rose-500/8 border border-rose-500/25 rounded-2xl p-4 print:hidden">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0 mt-0.5">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-rose-500">
                  Rejection Reason
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/20">
                  Rejected
                </span>
              </div>
              <div className="rounded-xl border border-rose-500/15 bg-card/80 px-3.5 py-2.5 text-xs text-foreground">
                {quotation.notes?.trim()
                  ? quotation.notes
                  : 'This quotation was marked as rejected. Create a new draft revision to rework terms or pricing.'}
              </div>
            </div>
          </div>
        </div>
      )}

      {quotation.status === 'CONVERTED' && quotation.converted_invoice_id && (
        <div className="bg-emerald-500/8 border border-emerald-500/25 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>This quotation has been converted into a Tax Invoice.</span>
          </div>
          <Link
            href="/accounting/invoices"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            View Invoices
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* 3. Workflow Action Bar */}
      <div className="bg-card border border-border rounded-2xl px-4 py-2.5 sm:px-5 shadow-xs flex flex-wrap items-center justify-between gap-2.5 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => {
              setRecipientEmail(matchedClient?.email || '')
              setCustomEmailNote('')
              setIsEmailOpen(true)
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/15 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Send to Client
          </button>

          {quotation.status === 'DRAFT' && (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setIsEditModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
              Edit Draft
            </button>
          )}

          {(quotation.status === 'DRAFT' || quotation.status === 'SENT') && (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => handleStatusUpdate('APPROVED')}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve Quotation
            </button>
          )}

          {(quotation.status === 'DRAFT' || quotation.status === 'SENT') && (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setConfirmRejectOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground text-xs font-semibold transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-primary" />
            History ({versionLabel})
          </button>
        </div>

        <button
          type="button"
          disabled={isLoading}
          onClick={handleCreateRevision}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Revise (Draft Next Version)
        </button>
      </div>

      {/* 4. Commercial Quotation Document Sheet (Matches Triple S Production PDF Format) */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm print:shadow-none print:border-0">
        <div className="p-6 sm:p-10 lg:p-12 space-y-7 max-w-4xl mx-auto">
          {/* 1. Top Header Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-strong">
            <div className="flex items-center gap-2">
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground">
                Triple S
              </span>
              <img
                src={TSP_LOGO_DATA_URL}
                alt="Triple S Production"
                className="w-7 h-7 object-contain"
              />
              <span className="text-lg sm:text-xl font-normal tracking-tight text-foreground">
                Production
              </span>
            </div>

            <div className="sm:text-right">
              <p className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight">
                Quotation: {quotation.quotation_number}
              </p>
            </div>
          </div>

          {/* 2. Dark Meta Box (top-right) */}
          <div className="flex justify-end">
            <div className="w-full sm:w-72 rounded-md bg-zinc-900 dark:bg-zinc-800 text-white px-4 py-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-4">
                <span className="text-zinc-200">Quotation Date:</span>
                <span className="font-medium tabular-nums">
                  {formatDisplayDate(quotation.issue_date)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-zinc-200">Valid Until:</span>
                <span className="font-medium tabular-nums">
                  {formatDisplayDate(quotation.expiry_date)}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Quotation From / Prepared For */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-1">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Quotation From:
              </p>
              <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
                <p className="text-sm font-bold text-foreground">
                  {companySettings.company_name || 'Triple S Production'}
                </p>
                {companyAddress ? (
                  <p>{companyAddress}</p>
                ) : (
                  <>
                    <p>2nd Floor Rajdhani Towers, Rajwada</p>
                    <p>Satara, Maharashtra, India 415002</p>
                  </>
                )}
                <p>{companyPhone}</p>
                <p>{companyEmail}</p>
                <p>{companyWebsite}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Prepared For:
              </p>
              <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
                <p className="text-sm font-bold text-foreground">
                  {quotation.client_name || 'Client'}
                </p>
                {quotation.place_of_supply && (
                  <p>Place of Supply: {quotation.place_of_supply}</p>
                )}
                {matchedClient?.location && <p>{matchedClient.location}</p>}
                {matchedClient?.email && <p>{matchedClient.email}</p>}
              </div>
            </div>
          </div>

          {/* 4. Services Table (minimum 5 rows, matching PDF grid) */}
          <div className="overflow-x-auto pt-2">
            <table className="w-full border-collapse text-xs min-w-[540px]">
 <thead>
                <tr className="bg-zinc-900 dark:bg-zinc-800 text-white">
 <th className="py-2.5 px-3 text-center font-bold w-20 border border-zinc-900 dark:border-zinc-700">
                    Sr.No
                  </th>
 <th className="py-2.5 px-4 text-center font-bold border border-zinc-900 dark:border-zinc-700">
                    Service
                  </th>
 <th className="py-2.5 px-4 text-center font-bold w-40 border border-zinc-900 dark:border-zinc-700">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: Math.max(5, items.length) }).map((_, i) => {
                  const item = items[i]
                  const serviceLabel = item
                    ? item.quantity > 1
                      ? `${item.description} (${item.quantity} ${item.unit || 'Nos'})`
                      : item.description
                    : ''
                  return (
                    <tr key={item?.id || `empty-${i}`} className="h-10">
                      <td className="py-2.5 px-3 text-center text-foreground border border-border-strong tabular-nums">
                        {item ? `${i + 1}.` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-foreground border border-border-strong">
                        {serviceLabel}
                      </td>
                      <td className="py-2.5 px-4 text-center text-foreground border border-border-strong tabular-nums">
                        {item ? formatCurrency(item.line_total, currencySymbol) : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* 5. Contact Note (left) & Subtotal / GST / Estimated Total Box (right) */}
          {(() => {
            const totalGst =
              Number(quotation.cgst_amount || 0) +
              Number(quotation.sgst_amount || 0) +
              Number(quotation.igst_amount || 0)
            return (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                <div className="text-xs italic text-muted-foreground space-y-1 pt-1">
                  <p>For questions concerning this Quotation</p>
                  <p>please contact {companyPhone}</p>
                </div>

                <div className="w-full sm:w-80 rounded-md bg-zinc-900 dark:bg-zinc-800 text-white px-5 py-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-zinc-200">Subtotal</span>
                    <span className="tabular-nums">
                      {formatCurrency(
                        quotation.taxable_value ?? quotation.subtotal,
                        currencySymbol
                      )}
                    </span>
                  </div>
                  {totalGst > 0 && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-zinc-200">GST</span>
                      <span className="tabular-nums">
                        {formatCurrency(totalGst, currencySymbol)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-4 pt-1 border-t border-zinc-700 font-bold text-sm">
                    <span>Estimated Total</span>
                    <span className="tabular-nums">
                      {formatCurrency(quotation.grand_total, currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* 6. Bank Details (left) & Authorised Signature (right) */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-8 pt-6">
            <div className="space-y-1 text-xs text-muted-foreground">
              <p className="font-medium text-foreground pb-1">Bank details-</p>
              <p>Name- TRIPLE S PRODUCTION</p>
              <p>Account No- 43997272573</p>
              <p>IFSC - SBIN0000473</p>
              <p>Branch - Satara</p>
            </div>

            <div className="sm:text-right space-y-1">
              <p className="text-xs text-muted-foreground">Suansh Patukale (CEO)</p>
              <p className="text-sm font-bold text-foreground">Authorised Signature</p>
            </div>
          </div>

          {/* 7. Thank You Footer */}
          <div className="pt-8 pb-2 text-center space-y-1.5">
            <img
              src={THANK_YOU_IMAGE_DATA_URL}
              alt="Thank You"
              className="h-10 sm:h-11 w-auto mx-auto dark:invert"
            />
            <p className="text-xs italic text-muted-foreground">
              We look forward to building a great and long-term relationship.
            </p>
          </div>
        </div>
      </div>

      {/* Revision History Modal */}
      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs print:hidden">
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden text-card-foreground">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <History className="w-4 h-4 text-primary" />
                  Revision History · {quotation.quotation_number.replace(/-v\d+$/, '')}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {quotation.client_name} · {versions.length}{' '}
                  {versions.length === 1 ? 'version' : 'versions'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsHistoryOpen(false)}
                className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 max-h-[60dvh] overflow-y-auto">
              {versions.map((rev) => {
                const revPill = getStatusPill(rev.status)
                const isCurrent = rev.id === quotation.id
                return (
                  <div
                    key={rev.id}
                    onClick={() => {
                      setIsHistoryOpen(false)
                      if (!isCurrent) {
                        router.push(`/accounting/quotations/${rev.id}`)
                      }
                    }}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer',
                      isCurrent
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border bg-muted/15 hover:bg-muted/35'
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-foreground">
                        {rev.quotation_number} (V{rev.version || 1})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDisplayDate(rev.issue_date)} ·{' '}
                        {formatCurrency(rev.grand_total, currencySymbol)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0',
                        revPill.cls
                      )}
                    >
                      <span className={cn('w-1.5 h-1.5 rounded-full', revPill.dot)} />
                      {revPill.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Send Email Modal */}
      {isEmailOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs print:hidden">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl overflow-hidden text-card-foreground">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary" />
                Send Quotation to Client
              </h3>
              <button
                type="button"
                onClick={() => setIsEmailOpen(false)}
                className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Recipient Email</Label>
                <Input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Custom Note (Optional)</Label>
                <textarea
                  value={customEmailNote}
                  onChange={(e) => setCustomEmailNote(e.target.value)}
                  rows={3}
                  placeholder="Add a brief message for the client..."
                  className="w-full rounded-xl border border-input bg-input-bg px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border bg-muted/20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEmailOpen(false)}
                disabled={isSendingEmail}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSendEmail}
                disabled={isSendingEmail}
                className="gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {isSendingEmail ? 'Sending...' : 'Send Quotation'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Quotation Modal */}
      {isEditModalOpen && (
        <CreateQuotationModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={(updated) => {
            setQuotation(updated)
            setVersions((prev) =>
              prev.map((v) => (v.id === updated.id ? updated : v))
            )
            setIsEditModalOpen(false)
          }}
          companySettings={companySettings}
          existingClients={existingClients}
          editQuotation={quotation}
        />
      )}

      {/* Confirm Reject Modal */}
      <ConfirmModal
        open={confirmRejectOpen}
        onOpenChange={setConfirmRejectOpen}
        onConfirm={() => {
          setConfirmRejectOpen(false)
          handleStatusUpdate('REJECTED')
        }}
        title="Reject Quotation"
        description={`Mark quotation ${quotation.quotation_number} as Rejected?`}
        confirmText="Reject Quotation"
        variant="destructive"
      />
    </div>
  )
}
