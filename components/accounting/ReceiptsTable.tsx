'use client'

import { useEffect, useState } from 'react'
import { CreditCard, Download, Mail, MoreVertical } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Pagination } from '@/components/ui/pagination'
import { useUrlPagination } from '@/hooks/useUrlPagination'
import type { PaymentReceipt, Invoice } from '@/types/accounting'

interface ReceiptsTableProps {
  receipts: PaymentReceipt[]
  invoices: Invoice[]
  onDownloadPDF: (receipt: PaymentReceipt) => void
  onOpenEmailModal: (receipt: PaymentReceipt) => void
}

export function ReceiptsTable({
  receipts,
  invoices,
  onDownloadPDF,
  onOpenEmailModal,
}: ReceiptsTableProps) {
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
  const { page, pageSize, setPage, setPageSize, resetPage } = useUrlPagination({
    defaultPageSize: 10,
    paramPrefix: 'receipts',
    total: receipts.length,
  })

  useEffect(() => {
    resetPage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipts.length])

  const paginatedReceipts = receipts.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border rounded-2xl overflow-visible shadow-xs">
      <div className="overflow-x-auto md:overflow-visible">
        <table className="w-full text-left text-xs min-w-[850px]">
 <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground">
            <tr>
 <th className="py-3 px-4">Receipt #</th>
 <th className="py-3 px-4">Client</th>
 <th className="py-3 px-3">Date</th>
 <th className="py-3 px-3">Payment Mode</th>
 <th className="py-3 px-3">Reference / UTR</th>
 <th className="py-3 px-3 text-right">Received (₹)</th>
 <th className="py-3 px-3 text-right">TDS (₹)</th>
 <th className="py-3 px-4">Invoices Allocated</th>
 <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {receipts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-muted-foreground">
                  <CreditCard className="w-10 h-10 mx-auto opacity-30 mb-2" />
                  <p className="font-semibold text-sm">No payment receipts found</p>
                  <p className="text-xs mt-0.5">Record a settlement or adjust your search.</p>
                </td>
              </tr>
            ) : (
              paginatedReceipts.map((r, idx) => (
                <tr key={r.id} className="hover:bg-muted/20 transition-colors">
                  <td className="py-3 px-4 font-mono font-bold text-foreground">
                    <div className="flex items-center gap-1.5">
                      <span>{r.receipt_number}</span>
                      {r.receipt_type === 'ADVANCE_RECEIPT_VOUCHER' && (
                        <span className="text-[10px] font-sans font-semibold bg-amber-500/10 text-amber-600 px-1.5 py-0.5 rounded">
                          ADV
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-medium text-foreground">
                    {r.client_name}
                  </td>
                  <td className="py-3 px-3 text-muted-foreground">
                    {r.receipt_date}
                  </td>
                  <td className="py-3 px-3 text-muted-foreground">
                    {r.payment_method}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-muted-foreground">
                    {r.payment_reference || '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                    ₹{r.amount_received.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-foreground">
                    {r.tds_amount ? `₹${r.tds_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">
                    {r.allocations && r.allocations.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {r.allocations.map((a) => {
                          const inv = invoices.find((i) => i.id === a.invoice_id)
                          return (
                            <span
                              key={a.invoice_id}
                              className="inline-block bg-muted px-1.5 py-0.5 rounded text-[10px] font-mono font-medium text-foreground"
                            >
                              {inv ? inv.invoice_number : 'INV'}: ₹{a.allocated_amount.toLocaleString('en-IN')}
                            </span>
                          )
                        })}
                      </div>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 italic">Unallocated Advance</span>
                    )}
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
                        onClick={() => setOpenMenuId((prev) => (prev === r.id ? null : r.id))}
                        aria-label="Receipt actions"
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </Button>

                      {openMenuId === r.id && (
                        <div
                          className={cn(
                            'absolute right-0 z-50 w-44 rounded-xl border border-border bg-popover p-1.5 shadow-xl text-left',
                            idx >= paginatedReceipts.length - 2 && paginatedReceipts.length > 2
                              ? 'bottom-full mb-1'
                              : 'top-full mt-1'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              onDownloadPDF(r)
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-muted-foreground" />
                            Download Receipt
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              onOpenEmailModal(r)
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                            Send Email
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
        total={receipts.length}
        page={page}
        pageSize={pageSize}
        defaultPageSize={10}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        itemLabel="receipts"
      />
    </div>
  )
}

