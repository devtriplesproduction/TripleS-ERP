'use client'

import { useEffect } from 'react'
import { CreditCard, Download, Mail } from 'lucide-react'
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
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[850px]">
          <thead className="bg-muted/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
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
              paginatedReceipts.map((r) => (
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
                  <td className="py-3 px-4 text-right space-x-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDownloadPDF(r)}
                      title="Download Receipt PDF"
                      className="h-8 w-8 p-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenEmailModal(r)}
                      title="Email Receipt"
                      className="h-8 w-8 p-0"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </Button>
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

