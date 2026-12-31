'use client'

import { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  FileEdit,
  Plus,
  Search,
  Download,
  Mail,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Clock,
  Sparkles,
  Percent,
  ChevronDown,
  Layers,
  DollarSign,
  Trash2,
  MoreVertical,
  Eye,
  X,
  Send,
  History,
  Pencil,
  RotateCcw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { PageHeader } from '@/components/PageHeader'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { EmployeePagination as Pagination } from '@/components/ui/pagination'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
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
  existingClients: Array<{ id: string; name: string; email?: string; location?: string; phone?: string }>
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
  const router = useRouter()
  const [quotations, setQuotations] = useState<Quotation[]>(initialQuotations)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const ITEMS_PER_PAGE = 15
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingQuotation, setEditingQuotation] = useState<Quotation | null>(null)
  const [revisionHistoryTarget, setRevisionHistoryTarget] = useState<Quotation | null>(null)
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
  const [previewQuotation, setPreviewQuotation] = useState<Quotation | null>(null)
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null)
  const [convertTarget, setConvertTarget] = useState<Quotation | null>(null)
  const [convertProjectName, setConvertProjectName] = useState('')
  const [convertProjectDept, setConvertProjectDept] = useState<'Content' | 'Development'>('Content')
  const [issueImmediately, setIssueImmediately] = useState(true)
  const [milestones, setMilestones] = useState<
    Array<{ id: string; title: string; percentage: number; amount: number; due_date: string }>
  >([])
  const [isConverting, setIsConverting] = useState(false)

  const handlePreviewPDF = (q: Quotation) => {
    try {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
      const matchingClient = existingClients.find(
        (c) =>
          (q.client_id && c.id === q.client_id) ||
          c.name.trim().toLowerCase() === (q.client_name || '').trim().toLowerCase()
      )
      const clientMeta = matchingClient
        ? {
            address: matchingClient.location,
            phone: matchingClient.phone,
            email: matchingClient.email,
          }
        : undefined
      const doc = generateQuotationPDF(q, companySettings, clientMeta)
      const blob = doc.output('blob')
      const url = URL.createObjectURL(blob)
      setPreviewPdfUrl(url)
      setPreviewQuotation(q)
    } catch {
      toast.error('Failed to generate quotation preview')
    }
  }

  const closePreviewModal = () => {
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
    setPreviewPdfUrl(null)
    setPreviewQuotation(null)
  }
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
      const matchingClient = existingClients.find(
        (c) =>
          (quotation.client_id && c.id === quotation.client_id) ||
          c.name.trim().toLowerCase() === (quotation.client_name || '').trim().toLowerCase()
      )
      const clientMeta = matchingClient
        ? {
            address: matchingClient.location,
            phone: matchingClient.phone,
            email: matchingClient.email,
          }
        : undefined
      const doc = generateQuotationPDF(quotation, companySettings, clientMeta)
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

  const handleCreateRevisionAndEdit = async (q: Quotation) => {
    setActionLoadingId(q.id)
    try {
      const res = await createQuotationVersionAction(q.id)
      if (res.success && res.data) {
        toast.success(`Created Draft revision ${res.data.quotation_number}`)
        setQuotations((prev) => [res.data!, ...prev])
        setEditingQuotation(res.data)
        setIsCreateModalOpen(true)
      } else {
        toast.error(res.error || 'Failed to create revision')
      }
    } catch {
      toast.error('Failed to create revision')
    } finally {
      setActionLoadingId(null)
    }
  }

  const openConvertMilestonesModal = (q: Quotation) => {
    const total = Math.round(Number(q.grand_total || 0) * 100) / 100
    const half1 = Math.round((total * 50) / 100 * 100) / 100
    const half2 = Math.round((total - half1) * 100) / 100
    const d1 = new Date()
    const d2 = new Date()
    d2.setDate(d2.getDate() + 15)
    setConvertProjectName(
      q.project_name || `${q.client_name} — ${q.items?.[0]?.description || q.quotation_number}`
    )
    setConvertProjectDept('Content')
    setIssueImmediately(true)
    setMilestones([
      {
        id: 'ms-1',
        title: 'Advance Payment',
        percentage: 50,
        amount: half1,
        due_date: d1.toISOString().split('T')[0],
      },
      {
        id: 'ms-2',
        title: 'Final Delivery',
        percentage: 50,
        amount: half2,
        due_date: d2.toISOString().split('T')[0],
      },
    ])
    setConvertTarget(q)
  }

  const handleConfirmConvertWithMilestones = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!convertTarget) return

    if (!convertTarget.project_id && !convertProjectName.trim()) {
      toast.error('Project name is required when converting to a project.')
      return
    }
    if (milestones.length === 0) {
      toast.error('At least one payment milestone is required.')
      return
    }
    if (milestones.some((m) => !m.title.trim() || m.amount <= 0 || !m.due_date)) {
      toast.error('Every milestone must have a title, amount > 0, and due date.')
      return
    }
    const totalAllocated = milestones.reduce((sum, m) => sum + Number(m.amount || 0), 0)
    if (Math.abs(totalAllocated - Number(convertTarget.grand_total || 0)) > 1) {
      toast.error(
        `Milestone total (₹${totalAllocated.toLocaleString('en-IN')}) must equal quotation total (₹${Number(
          convertTarget.grand_total || 0
        ).toLocaleString('en-IN')}).`
      )
      return
    }

    setIsConverting(true)
    setActionLoadingId(convertTarget.id)
    try {
      const lastDue = milestones[milestones.length - 1]?.due_date
      const res = await convertQuotationToInvoiceAction(
        convertTarget.id,
        lastDue,
        milestones.map((m) => ({
          title: m.title.trim(),
          percentage: Number(m.percentage || 0),
          amount: Number(m.amount || 0),
          due_date: m.due_date,
        })),
        {
          projectName: convertTarget.project_id ? undefined : convertProjectName.trim(),
          projectDepartment: convertProjectDept,
          issueImmediately,
        }
      )
      if (res.success && res.data) {
        toast.success(
          `${issueImmediately ? 'Issued' : 'Created Draft'} Tax Invoice ${res.data.invoice_number} with ${milestones.length} milestones!`
        )
        const targetId = convertTarget.id
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === targetId
              ? {
                  ...q,
                  status: 'CONVERTED' as QuotationStatus,
                  converted_invoice_id: res.data!.id,
                  project_id: res.data!.project_id || q.project_id,
                  project_name: res.data!.project_name || q.project_name,
                }
              : q
          )
        )
        setConvertTarget(null)
      } else {
        toast.error(res.error || 'Failed to convert quotation')
      }
    } catch {
      toast.error('Conversion failed')
    } finally {
      setIsConverting(false)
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
      {/* Header & New Action */}
      <PageHeader
        title="Quotations & Estimates"
        subtitle="Client estimates, proposals, and revisions"
        icon={FileEdit}
        actions={
          <Button
            onClick={() => {
              setEditingQuotation(null)
              setIsCreateModalOpen(true)
            }}
            className="w-full sm:w-auto h-9 btn-primary-glow font-semibold gap-2"
          >
            <Plus className="w-4 h-4" />
            Create Quotation
          </Button>
        }
      />

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Pipeline Value</span>
            <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-foreground truncate">
            ₹{metrics.totalPipelineValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Active & approved estimates
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Conversion Rate</span>
            <Percent className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-foreground truncate">
            {metrics.conversionRate}%
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            {metrics.convertedCount} of {metrics.totalCount} converted to invoice
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Pending Approval</span>
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-foreground truncate">
            {metrics.pendingCount}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Draft or awaiting client sign-off
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between text-muted-foreground text-[10px] sm:text-xs font-semibold uppercase tracking-wider gap-1">
            <span className="truncate">Approved Ready</span>
            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold text-foreground truncate">
            {metrics.approvedCount}
          </div>
          <p className="hidden sm:block text-[11px] text-muted-foreground mt-1">
            Ready to convert into Tax Invoice
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 pt-1 sm:pt-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => {
                setActiveFilter(f.key)
                setPage(1)
              }}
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
            placeholder="Search quotation #, client, project..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setPage(1)
            }}
            className="pl-9 h-9 text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Mobile Quotation Cards (< 768px) */}
      <div className="md:hidden space-y-2.5">
        {filteredQuotations.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-8 text-center text-muted-foreground shadow-xs">
            <FileEdit className="w-9 h-9 mx-auto opacity-30 mb-2" />
            <p className="font-semibold text-sm text-foreground">No quotations found</p>
            <p className="text-xs mt-0.5">Create an estimate or adjust your filters.</p>
          </div>
        ) : (
          filteredQuotations
            .slice(
              (Math.min(page, Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE))) - 1) *
                ITEMS_PER_PAGE,
              Math.min(page, Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE))) *
                ITEMS_PER_PAGE
            )
            .map((q) => (
              <div
                key={q.id}
                onClick={() => router.push(`/accounting/quotations/${q.id}`)}
                className="bg-card border border-border rounded-xl p-3.5 space-y-2.5 shadow-xs active:scale-[0.99] transition-all cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-foreground">
                        {q.quotation_number}
                      </span>
                      {q.version > 1 && (
                        <span className="text-[10px] font-sans font-semibold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          v{q.version}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-foreground truncate mt-0.5">
                      {q.client_name}
                    </p>
                  </div>
                  <div className="shrink-0">{getStatusBadge(q.status)}</div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/60 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Grand Total</span>
                    <span className="font-mono font-bold text-foreground">
                      ₹{q.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-muted-foreground block">Valid Until</span>
                    <span className="font-mono font-medium text-foreground">{q.expiry_date}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground">
                    Issued {q.issue_date}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      handlePreviewPDF(q)
                    }}
                    className="h-7 px-2.5 text-[11px] gap-1 shrink-0"
                  >
                    <Eye className="w-3 h-3" />
                    Preview
                  </Button>
                </div>
              </div>
            ))
        )}
      </div>

      {/* Quotations Table (Desktop >= 768px) */}
      <div className="hidden md:block bg-card border border-border rounded-2xl overflow-visible shadow-xs">
        <div className="overflow-x-auto md:overflow-visible">
          <table className="w-full text-left text-xs min-w-[800px]">
 <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground">
              <tr>
 <th className="py-3 px-4">Quotation #</th>
 <th className="py-3 px-4">Client</th>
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
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <FileEdit className="w-10 h-10 mx-auto opacity-30 mb-2" />
                    <p className="font-semibold text-sm">No quotations found</p>
                    <p className="text-xs mt-0.5">Create an estimate or adjust your filters.</p>
                  </td>
                </tr>
              ) : (
                filteredQuotations
                  .slice(
                    (Math.min(page, Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE))) - 1) *
                      ITEMS_PER_PAGE,
                    Math.min(page, Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE))) *
                      ITEMS_PER_PAGE
                  )
                  .map((q, idx, pageRows) => (
                  <tr
                    key={q.id}
                    onClick={() => router.push(`/accounting/quotations/${q.id}`)}
                    className="hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-foreground">
                      <div className="flex items-center gap-1.5">
                        <span className="hover:text-primary transition-colors">{q.quotation_number}</span>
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
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div
                        data-action-menu
                        className="relative inline-block text-left"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setOpenMenuId((prev) => (prev === q.id ? null : q.id))}
                          aria-label="Quotation actions"
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </Button>

                        {openMenuId === q.id && (
                          <div
                            className={cn(
                              'absolute right-0 z-50 w-44 rounded-xl border border-border bg-popover p-1.5 shadow-xl text-left',
                              idx >= pageRows.length - 2 && pageRows.length > 2
                                ? 'bottom-full mb-1'
                                : 'top-full mt-1'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null)
                                handlePreviewPDF(q)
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
                                handleDownloadPDF(q)
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-muted-foreground" />
                              Download PDF
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null)
                                handleOpenEmailModal(q)
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                              Send Email
                            </button>

                            {q.status === 'DRAFT' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    setEditingQuotation(q)
                                    setIsCreateModalOpen(true)
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                                  Edit Quotation
                                </button>
                                <button
                                  type="button"
                                  disabled={actionLoadingId === q.id}
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleStatusUpdate(q.id, 'SENT')
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sky-500 hover:bg-sky-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  Mark as Sent
                                </button>
                              </>
                            )}

                            {q.status === 'SENT' && (
                              <>
                                <button
                                  type="button"
                                  disabled={actionLoadingId === q.id}
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleStatusUpdate(q.id, 'APPROVED')
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={actionLoadingId === q.id}
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleStatusUpdate(q.id, 'REJECTED')
                                  }}
                                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            )}

                            {q.status === 'REJECTED' && (
                              <button
                                type="button"
                                disabled={actionLoadingId === q.id}
                                onClick={() => {
                                  setOpenMenuId(null)
                                  handleCreateRevisionAndEdit(q)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Revise &amp; Edit (Draft)
                              </button>
                            )}

                            {q.status === 'APPROVED' && (
                              <button
                                type="button"
                                disabled={actionLoadingId === q.id}
                                onClick={() => {
                                  setOpenMenuId(null)
                                  openConvertMilestonesModal(q)
                                }}
                                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                                Convert to Project &amp; Invoice
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null)
                                setRevisionHistoryTarget(q)
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5 text-muted-foreground" />
                              Revision History
                            </button>

                            <div className="my-1 border-t border-border/60" />

                            <button
                              type="button"
                              disabled={actionLoadingId === q.id}
                              onClick={() => {
                                setOpenMenuId(null)
                                setDeletingQuotation(q)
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination
        total={filteredQuotations.length}
        page={Math.min(page, Math.max(1, Math.ceil(filteredQuotations.length / ITEMS_PER_PAGE)))}
        pageSize={ITEMS_PER_PAGE}
        onPageChange={setPage}
        itemLabel="quotations"
      />

      {/* Create / Edit Quotation Modal */}
      <CreateQuotationModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false)
          setEditingQuotation(null)
        }}
        onSuccess={(savedQuotation) => {
          setQuotations((prev) => {
            const exists = prev.some((q) => q.id === savedQuotation.id)
            return exists
              ? prev.map((q) => (q.id === savedQuotation.id ? savedQuotation : q))
              : [savedQuotation, ...prev]
          })
          setEditingQuotation(null)
        }}
        companyState={companySettings.state || '07-Delhi'}
        existingClients={existingClients}
        editingQuotation={editingQuotation}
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

            <div className="mt-5 flex items-center justify-center gap-2 pt-3 border-t border-border">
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

      {/* Quotation PDF Preview Modal */}
      {previewQuotation && previewPdfUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-xs">
          <div className="w-[95vw] max-w-4xl h-[90dvh] flex flex-col overflow-hidden bg-card border border-border rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-foreground truncate">
                  Quotation Preview · {previewQuotation.quotation_number}
                </h3>
                <p className="text-xs text-muted-foreground truncate">
                  {previewQuotation.client_name} · ₹
                  {previewQuotation.grand_total.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleDownloadPDF(previewQuotation)}
                  className="gap-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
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
                title={`Quotation ${previewQuotation.quotation_number}`}
                className="w-full h-full rounded-xl border border-border bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Set Payment Milestones Before Converting to Invoice Modal */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-xs">
          <div className="w-[95vw] max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-card border border-border rounded-2xl shadow-2xl text-card-foreground">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-foreground truncate">
                  Set Payment Milestones
                </h3>
                <p className="text-xs text-muted-foreground truncate">
                  {convertTarget.quotation_number} · {convertTarget.client_name} · Total ₹
                  {Number(convertTarget.grand_total || 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                aria-label="Close milestones modal"
                className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmConvertWithMilestones} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* Step 1: Convert to Project */}
                <div className="rounded-xl border border-border bg-muted/15 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Project Setup
                    </Label>
                    {convertTarget.project_id && (
                      <span className="text-[11px] font-medium text-emerald-500">
                        Linked: {convertTarget.project_name || 'Existing Project'}
                      </span>
                    )}
                  </div>
                  {!convertTarget.project_id && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Project Name</Label>
                        <Input
                          type="text"
                          value={convertProjectName}
                          onChange={(e) => setConvertProjectName(e.target.value)}
                          placeholder="Enter project name..."
                          className="h-9 text-xs"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Department</Label>
                        <Dropdown
                          value={convertProjectDept}
                          onChange={(val) =>
                            setConvertProjectDept(val as 'Content' | 'Development')
                          }
                          options={[
                            { value: 'Content', label: 'Content' },
                            { value: 'Development', label: 'Development' },
                          ]}
                          buttonClassName="w-full h-9 text-xs bg-background border-border justify-between rounded-md"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Payment Schedule ({milestones.length} {milestones.length === 1 ? 'Milestone' : 'Milestones'})
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const total = Number(convertTarget.grand_total || 0)
                      const used = milestones.reduce((s, m) => s + Number(m.amount || 0), 0)
                      const rem = Math.max(0, Math.round((total - used) * 100) / 100)
                      const pct = total > 0 ? Math.round((rem / total) * 10000) / 100 : 0
                      const d = new Date()
                      d.setDate(d.getDate() + 30)
                      setMilestones((prev) => [
                        ...prev,
                        {
                          id: `ms-${Date.now()}`,
                          title: `Milestone ${prev.length + 1}`,
                          percentage: pct,
                          amount: rem,
                          due_date: d.toISOString().split('T')[0],
                        },
                      ])
                    }}
                    className="h-8 text-xs gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Milestone
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {milestones.map((ms, idx) => (
                    <div
                      key={ms.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end rounded-xl border border-border bg-muted/15 p-3"
                    >
                      <div className="sm:col-span-5 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Milestone Name</Label>
                        <Input
                          type="text"
                          value={ms.title}
                          onChange={(e) =>
                            setMilestones((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, title: e.target.value } : item
                              )
                            )
                          }
                          placeholder="e.g. Advance Payment"
                          className="h-9 text-xs"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">%</Label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={ms.percentage}
                          onChange={(e) => {
                            const pct = parseFloat(e.target.value) || 0
                            const amt =
                              Math.round(((Number(convertTarget.grand_total || 0) * pct) / 100) * 100) /
                              100
                            setMilestones((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, percentage: pct, amount: amt } : item
                              )
                            )
                          }}
                          className="h-9 text-xs text-right tabular-nums"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Amount (₹)</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="any"
                          value={ms.amount}
                          onChange={(e) => {
                            const amt = parseFloat(e.target.value) || 0
                            const total = Number(convertTarget.grand_total || 0)
                            const pct = total > 0 ? Math.round((amt / total) * 10000) / 100 : 0
                            setMilestones((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, amount: amt, percentage: pct } : item
                              )
                            )
                          }}
                          className="h-9 text-xs text-right tabular-nums"
                          required
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Due Date</Label>
                        <DatePicker
                          value={ms.due_date}
                          onChange={(d) =>
                            d &&
                            setMilestones((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, due_date: d } : item))
                            )
                          }
                          className="h-9 text-xs"
                          contentClassName="z-[220]"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={milestones.length <= 1}
                          onClick={() =>
                            setMilestones((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-muted-foreground hover:text-destructive"
                          title="Remove milestone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {(() => {
                  const allocated = milestones.reduce((s, m) => s + Number(m.amount || 0), 0)
                  const diff =
                    Math.round((Number(convertTarget.grand_total || 0) - allocated) * 100) / 100
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-4 py-2.5 text-xs">
                      <span className="text-muted-foreground">
                        Allocated:{' '}
                        <strong className="text-foreground tabular-nums">
                          ₹{allocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          Math.abs(diff) <= 1 ? 'text-emerald-500' : 'text-amber-500'
                        )}
                      >
                        {Math.abs(diff) <= 1
                          ? '100% Matched'
                          : diff > 0
                            ? `Remaining: ₹${diff.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                            : `Over by: ₹${Math.abs(diff).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
                      </span>
                    </div>
                  )
                })()}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-5 py-3.5 border-t border-border bg-muted/20 shrink-0">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={issueImmediately}
                    onChange={(e) => setIssueImmediately(e.target.checked)}
                    className="w-4 h-4 rounded accent-primary cursor-pointer"
                  />
                  <span>Issue Invoice Immediately</span>
                </label>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConvertTarget(null)}
                    disabled={isConverting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isConverting} className="font-semibold">
                    {isConverting
                      ? 'Converting...'
                      : issueImmediately
                        ? 'Create Project & Issue Invoice'
                        : 'Create Project & Draft Invoice'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revision History Modal */}
      {revisionHistoryTarget && (() => {
        const baseNum = revisionHistoryTarget.quotation_number.replace(/-v\d+$/, '')
        const historyList = quotations
          .filter((item) => item.quotation_number.replace(/-v\d+$/, '') === baseNum)
          .sort((a, b) => (b.version || 1) - (a.version || 1))
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
            <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden text-card-foreground">
              <div className="flex items-center justify-between px-5 py-4 border-b border-border">
                <div>
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    Revision History · {baseNum}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {revisionHistoryTarget.client_name} · {historyList.length}{' '}
                    {historyList.length === 1 ? 'version' : 'versions'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRevisionHistoryTarget(null)}
                  className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-2.5 max-h-[60dvh] overflow-y-auto">
                {historyList.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/15 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-foreground">
                        {rev.quotation_number} (v{rev.version || 1})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {rev.issue_date} · ₹
                        {Number(rev.grand_total || 0).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {getStatusBadge(rev.status)}
                      {rev.status === 'DRAFT' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            setRevisionHistoryTarget(null)
                            setEditingQuotation(rev)
                            setIsCreateModalOpen(true)
                          }}
                        >
                          Edit
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )
      })()}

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
