'use client'

import { useState, useMemo } from 'react'
import {
  FileEdit,
  Plus,
  Search,
  Download,
  Mail,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Copy,
  Clock,
  Sparkles,
  Percent,
  ChevronDown,
  Layers,
  DollarSign,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { AccountingNavTabs } from './AccountingNavTabs'
import { CreateQuotationModal } from './CreateQuotationModal'
import {
  updateQuotationStatusAction,
  createQuotationVersionAction,
  convertQuotationToInvoiceAction,
  deleteQuotationAction,
  sendDocumentEmailAction,
} from '@/lib/actions/accounting-documents'
import { generateQuotationPDF } from '@/lib/utils/accounting-pdf-generator'
import type { Quotation, AccountingCompanySettings, QuotationStatus } from '@/types/accounting'

interface QuotationsViewProps {
  initialQuotations: Quotation[]
  companySettings: AccountingCompanySettings
  existingClients: Array<{ id: string; name: string; email?: string; location?: string }>
}

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: 'ALL', label: 'All Quotations' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'SENT', label: 'Sent' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'CONVERTED', label: 'Converted' },
  { key: 'REJECTED', label: 'Rejected / Expired' },
]

export function QuotationsView({
  initialQuotations = [],
  companySettings,
  existingClients = [],
}: QuotationsViewProps) {
  const [quotations, setQuotations] = useState<Quotation[]>(initialQuotations)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('ALL')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [deletingQuotation, setDeletingQuotation] = useState<Quotation | null>(null)

  // Email modal state
  const [emailModalDoc, setEmailModalDoc] = useState<Quotation | null>(null)
  const [recipientEmail, setRecipientEmail] = useState('')
  const [customEmailNote, setCustomEmailNote] = useState('')
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  // Metrics
  const metrics = useMemo(() => {
    const totalCount = quotations.length
    const approvedCount = quotations.filter((q) => q.status === 'APPROVED').length
    const convertedCount = quotations.filter((q) => q.status === 'CONVERTED').length
    const pendingCount = quotations.filter((q) => q.status === 'DRAFT' || q.status === 'SENT').length
    const totalPipelineValue = quotations
      .filter((q) => q.status !== 'REJECTED' && q.status !== 'EXPIRED')
      .reduce((sum, q) => sum + (q.grand_total || 0), 0)

    const conversionRate =
      totalCount > 0 ? ((convertedCount / totalCount) * 100).toFixed(1) : '0.0'

    return {
      totalCount,
      approvedCount,
      convertedCount,
      pendingCount,
      totalPipelineValue,
      conversionRate,
    }
  }, [quotations])

  // Filtered list
  const filteredQuotations = useMemo(() => {
    return quotations.filter((q) => {
      const matchesSearch =
        q.quotation_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.client_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (q.project_name && q.project_name.toLowerCase().includes(searchQuery.toLowerCase()))

      if (!matchesSearch) return false

      if (activeFilter === 'ALL') return true
      if (activeFilter === 'REJECTED') {
        return q.status === 'REJECTED' || q.status === 'EXPIRED'
      }
      return q.status === activeFilter
    })
  }, [quotations, searchQuery, activeFilter])

  // Handlers
  const handleDownloadPDF = (quotation: Quotation) => {
    try {
      const doc = generateQuotationPDF(quotation, companySettings)
      doc.save(`${quotation.quotation_number}.pdf`)
      toast.success(`Downloaded ${quotation.quotation_number}.pdf`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PDF generation failed'
      toast.error(msg)
    }
  }

  const handleOpenEmailModal = (quotation: Quotation) => {
    setEmailModalDoc(quotation)
    const client = existingClients.find((c) => c.name.toLowerCase() === quotation.client_name.toLowerCase())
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
        'QUOTATION',
        emailModalDoc.id,
        recipientEmail.trim(),
        customEmailNote.trim() || undefined
      )

      if (res.success) {
        toast.success(`Quotation email sent to ${recipientEmail}!`)
        // Update local status if it was draft
        setQuotations((prev) =>
          prev.map((q) => (q.id === emailModalDoc.id && q.status === 'DRAFT' ? { ...q, status: 'SENT' } : q))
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

  const handleStatusUpdate = async (id: string, newStatus: QuotationStatus) => {
    setActionLoadingId(id)
    try {
      const res = await updateQuotationStatusAction(id, newStatus)
      if (res.success && res.data) {
        toast.success(`Quotation marked as ${newStatus}`)
        setQuotations((prev) => prev.map((q) => (q.id === id ? res.data! : q)))
      } else {
        toast.error(res.error || 'Failed to update quotation')
      }
    } catch {
      toast.error('Failed to update status')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleConvert = async (id: string) => {
    if (!confirm('Convert this approved quotation to a Tax Invoice?')) return
    setActionLoadingId(id)
    try {
      const res = await convertQuotationToInvoiceAction(id)
      if (res.success && res.data) {
        toast.success(`Converted to Tax Invoice ${res.data.invoice_number}!`)
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === id
              ? { ...q, status: 'CONVERTED' as QuotationStatus, converted_invoice_id: res.data!.id }
              : q
          )
        )
      } else {
        toast.error(res.error || 'Failed to convert quotation')
      }
    } catch {
      toast.error('Conversion failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleCreateVersion = async (id: string) => {
    setActionLoadingId(id)
    try {
      const res = await createQuotationVersionAction(id)
      if (res.success && res.data) {
        toast.success(`Created revision ${res.data.quotation_number} (Rev ${res.data.version})!`)
        setQuotations((prev) => [res.data!, ...prev])
      } else {
        toast.error(res.error || 'Failed to create revision')
      }
    } catch {
      toast.error('Version creation failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingQuotation) return
    setActionLoadingId(deletingQuotation.id)
    try {
      const res = await deleteQuotationAction(deletingQuotation.id)
      if (res.success) {
        toast.success(`Quotation ${deletingQuotation.quotation_number} deleted.`)
        setQuotations((prev) => prev.filter((q) => q.id !== deletingQuotation.id))
        setDeletingQuotation(null)
      } else {
        toast.error(res.error || 'Failed to delete quotation')
      }
    } catch {
      toast.error('Deletion failed')
    } finally {
      setActionLoadingId(null)
    }
  }

  const getStatusBadge = (status: QuotationStatus) => {
    switch (status) {
      case 'DRAFT':
        return <Badge variant="outline" className="bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30">Draft</Badge>
      case 'SENT':
        return <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30">Sent</Badge>
      case 'APPROVED':
        return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-semibold">Approved</Badge>
      case 'CONVERTED':
        return <Badge variant="outline" className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 font-semibold">Converted</Badge>
      case 'REJECTED':
        return <Badge variant="outline" className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30">Rejected</Badge>
      case 'EXPIRED':
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">Expired</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Navigation Tabs */}
      <AccountingNavTabs />

      {/* Header & New Action */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <FileEdit className="w-6 h-6 text-emerald-500" />
            Quotations & Estimates
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Client estimates, proposals, and revisions
          </p>
        </div>

        <Button
          onClick={() => setIsCreateModalOpen(true)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Create Quotation
        </Button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Pipeline Value</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            ₹{metrics.totalPipelineValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Active & approved estimates
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Conversion Rate</span>
            <Percent className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            {metrics.conversionRate}%
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            {metrics.convertedCount} of {metrics.totalCount} converted to invoice
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Pending Approval</span>
            <Clock className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            {metrics.pendingCount}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Draft or awaiting client sign-off
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Approved Ready</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-extrabold text-foreground">
            {metrics.approvedCount}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Ready to convert into Tax Invoice
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setActiveFilter(f.key)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer',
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
            placeholder="Search quotation #, client, project..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Quotations Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[800px]">
            <thead className="bg-muted/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="py-3 px-4">Quotation #</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Valid Until</th>
                <th className="py-3 px-4 text-right">Grand Total (₹)</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredQuotations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <FileEdit className="w-10 h-10 mx-auto opacity-30 mb-2" />
                    <p className="font-semibold text-sm">No quotations found</p>
                    <p className="text-xs mt-0.5">Create an estimate or adjust your filters.</p>
                  </td>
                </tr>
              ) : (
                filteredQuotations.map((q) => (
                  <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-foreground">
                      <div className="flex items-center gap-1.5">
                        <span>{q.quotation_number}</span>
                        {q.version > 1 && (
                          <span className="text-[10px] font-sans font-semibold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                            v{q.version}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-foreground">
                      {q.client_name}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">
                      {q.project_name || '—'}
                    </td>
                    <td className="py-3 px-3 text-muted-foreground">
                      {q.issue_date}
                    </td>
                    <td className="py-3 px-3 text-muted-foreground">
                      {q.expiry_date}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-foreground">
                      ₹{q.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {getStatusBadge(q.status)}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownloadPDF(q)}
                        title="Download PDF"
                        className="h-8 w-8 p-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEmailModal(q)}
                        title="Send via Email"
                        className="h-8 w-8 p-0"
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </Button>

                      {q.status === 'DRAFT' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleStatusUpdate(q.id, 'APPROVED')}
                          disabled={actionLoadingId === q.id}
                          title="Mark Approved"
                          className="h-8 w-8 p-0 text-emerald-600 hover:text-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </Button>
                      )}

                      {q.status === 'SENT' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleStatusUpdate(q.id, 'APPROVED')}
                          disabled={actionLoadingId === q.id}
                          title="Approve Quotation"
                          className="h-8 px-2 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
                        >
                          Approve
                        </Button>
                      )}

                      {q.status === 'APPROVED' && (
                        <Button
                          size="sm"
                          onClick={() => handleConvert(q.id)}
                          disabled={actionLoadingId === q.id}
                          className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                        >
                          <ArrowRight className="w-3 h-3" />
                          Convert to Invoice
                        </Button>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCreateVersion(q.id)}
                        disabled={actionLoadingId === q.id}
                        title="Create New Revision"
                        className="h-8 w-8 p-0 text-muted-foreground"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingQuotation(q)}
                        disabled={actionLoadingId === q.id}
                        title="Delete Quotation"
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Quotation Modal */}
      <CreateQuotationModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={(newQuotation) => {
          setQuotations((prev) => [newQuotation, ...prev])
        }}
        companyState={companySettings.state || '07-Delhi'}
        existingClients={existingClients}
      />

      {/* Send Email Modal */}
      {emailModalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl p-5 text-card-foreground">
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-500" />
              Send Quotation {emailModalDoc.quotation_number}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Email client quotation estimate for ₹{emailModalDoc.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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
                <Label className="text-xs font-bold text-muted-foreground uppercase">Custom Note (Optional)</Label>
                <Input
                  type="text"
                  placeholder="e.g. Please find attached our proposal for the upcoming campaign..."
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
                {isSendingEmail ? 'Sending...' : 'Send Email'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deletingQuotation}
        onOpenChange={(op) => !op && setDeletingQuotation(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Quotation"
        description={
          deletingQuotation
            ? `Are you sure you want to permanently delete quotation ${deletingQuotation.quotation_number} for ${deletingQuotation.client_name}?`
            : ''
        }
        confirmText="Delete Quotation"
        variant="destructive"
      />
    </div>
  )
}
