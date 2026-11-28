'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { LedgerAccountDetailsResponse, LedgerAccountTransactionHistoryItem } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn, formatCurrency } from '@/lib/utils'
import {
  ArrowLeft,
  Search,
  Calendar,
  FileSpreadsheet,
  Printer,
  TrendingUp,
  TrendingDown,
  Building2,
  BookOpen,
} from 'lucide-react'

interface LedgerAccountDetailViewProps {
  initialData: LedgerAccountDetailsResponse
}

export function LedgerAccountDetailView({ initialData }: LedgerAccountDetailViewProps) {
  const { account } = initialData
  const [transactions, setTransactions] = useState<LedgerAccountTransactionHistoryItem[]>(
    initialData.transactions
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  // Filter transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (startDate && t.transaction_date < startDate) return false
      if (endDate && t.transaction_date > endDate) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchesRef = t.reference_number.toLowerCase().includes(q)
        const matchesJE = (t.journal_entry_number || '').toLowerCase().includes(q)
        const matchesDesc = t.description.toLowerCase().includes(q)
        const matchesType = t.transaction_type.toLowerCase().includes(q)
        if (!matchesRef && !matchesJE && !matchesDesc && !matchesType) return false
      }
      return true
    })
  }, [transactions, startDate, endDate, searchQuery])

  // Recalculate summary metrics based on filtered transactions
  const metrics = useMemo(() => {
    let debits = 0
    let credits = 0
    for (const t of filteredTransactions) {
      debits += t.debit
      credits += t.credit
    }
    return {
      totalDebits: Math.round(debits * 100) / 100,
      totalCredits: Math.round(credits * 100) / 100,
    }
  }, [filteredTransactions])

  const handleExportCSV = () => {
    const headers = ['Date', 'JE Number', 'Reference', 'Type', 'Description', 'Debit', 'Credit', 'Running Balance']
    const rows = filteredTransactions.map((t) => [
      t.transaction_date,
      t.journal_entry_number || '',
      t.reference_number,
      t.transaction_type,
      `"${t.description.replace(/"/g, '""')}"`,
      t.debit.toFixed(2),
      t.credit.toFixed(2),
      t.running_balance.toFixed(2),
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Ledger_${account.account_code}_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handlePrint = () => {
    window.print()
  }

  const isDebitNormal = account.account_type === 'Asset' || account.account_type === 'Expense'

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/accounting/ledger-accounts">
          <Button variant="outline" size="sm" className="h-9">
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Chart of Accounts
          </Button>
        </Link>
      </div>

      <PageHeader
        title={`${account.account_code} - ${account.account_name}`}
        subtitle="Account statement and ledger transaction history"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <FileSpreadsheet className="w-4 h-4 mr-1.5" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="w-4 h-4 mr-1.5" />
              Print Ledger
            </Button>
          </div>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <span className="text-xs font-medium text-muted-foreground">Opening Balance</span>
            <div className="text-xl font-bold mt-1 text-foreground">
              {formatCurrency(initialData.opening_balance)}
              <span className="text-xs text-muted-foreground ml-1">
                ({account.opening_balance_type === 'Debit' ? 'Dr' : 'Cr'})
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Period Debits</span>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-emerald-500">
              {formatCurrency(metrics.totalDebits)}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Period Credits</span>
              <TrendingDown className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-rose-500">
              {formatCurrency(metrics.totalCredits)}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Closing Balance</span>
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <div className="text-xl font-bold mt-1 text-primary">
              {formatCurrency(initialData.closing_balance)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by reference, JE number, description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">From:</span>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-[140px] h-9 text-xs bg-card border-border"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">To:</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-[140px] h-9 text-xs bg-card border-border"
            />
          </div>
          {(startDate || endDate || searchQuery) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStartDate('')
                setEndDate('')
                setSearchQuery('')
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Transactions Ledger Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-[110px] font-semibold">Date</TableHead>
              <TableHead className="w-[120px] font-semibold">JE Number</TableHead>
              <TableHead className="w-[130px] font-semibold">Reference</TableHead>
              <TableHead className="w-[140px] font-semibold">Type</TableHead>
              <TableHead className="font-semibold">Narration / Description</TableHead>
              <TableHead className="w-[130px] text-right font-semibold">Debit (₹)</TableHead>
              <TableHead className="w-[130px] text-right font-semibold">Credit (₹)</TableHead>
              <TableHead className="w-[140px] text-right font-semibold">Running Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredTransactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <BookOpen className="w-8 h-8 text-muted-foreground/50" />
                    <p>No transactions recorded for this account in the selected period.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredTransactions.map((t) => (
                <TableRow key={t.id} className="border-border hover:bg-muted/40 transition-colors">
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {t.transaction_date}
                  </TableCell>
                  <TableCell>
                    {t.journal_entry_number ? (
                      <span className="font-mono text-xs font-semibold text-primary">
                        {t.journal_entry_number}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {t.reference_number}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px] font-normal bg-secondary">
                      {t.transaction_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-foreground">{t.description}</span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {t.debit > 0 ? (
                      <span className="font-semibold text-emerald-500">
                        {formatCurrency(t.debit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {t.credit > 0 ? (
                      <span className="font-semibold text-rose-500">
                        {formatCurrency(t.credit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm font-bold text-foreground">
                    {formatCurrency(t.running_balance)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
