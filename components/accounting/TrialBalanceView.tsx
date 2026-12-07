'use client'

import { useState, useMemo } from 'react'
import { TrialBalanceResponse, TrialBalanceItem, AccountType, ACCOUNT_TYPES } from '@/types/accounting'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { getTrialBalanceAction } from '@/lib/actions/accounting'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Scale,
  CheckCircle2,
  AlertTriangle,
  Search,
  Calendar,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react'

interface TrialBalanceViewProps {
  initialData: TrialBalanceResponse
}

export function TrialBalanceView({ initialData }: TrialBalanceViewProps) {
  const [data, setData] = useState<TrialBalanceResponse>(initialData)
  const [asOfDate, setAsOfDate] = useState<string>(initialData.as_of_date)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedType, setSelectedType] = useState<string>('ALL')
  const [hideZeroBalance, setHideZeroBalance] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleDateChange = async (newDate: string) => {
    setAsOfDate(newDate)
    setIsLoading(true)
    try {
      const res = await getTrialBalanceAction(newDate)
      if (res.success && res.data) {
        setData(res.data)
      } else {
        toast.error(res.error || 'Failed to update trial balance')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating trial balance')
    } finally {
      setIsLoading(false)
    }
  }

  // Filter items
  const filteredItems = useMemo(() => {
    return data.items.filter((item) => {
      if (hideZeroBalance && item.debit === 0 && item.credit === 0) return false
      if (selectedType !== 'ALL' && item.account_type !== selectedType) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchesCode = item.account_code.toLowerCase().includes(q)
        const matchesName = item.account_name.toLowerCase().includes(q)
        if (!matchesCode && !matchesName) return false
      }
      return true
    })
  }, [data.items, hideZeroBalance, selectedType, searchQuery])

  const handleExportCSV = () => {
    const headers = ['Account Code', 'Account Name', 'Classification', 'Debit', 'Credit']
    const rows = filteredItems.map((item) => [
      item.account_code,
      `"${item.account_name.replace(/"/g, '""')}"`,
      item.account_type,
      item.debit.toFixed(2),
      item.credit.toFixed(2),
    ])
    rows.push([
      'TOTAL',
      '"Total Balances"',
      '',
      data.total_debit.toFixed(2),
      data.total_credit.toFixed(2),
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Trial_Balance_${data.as_of_date}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handlePrint = () => {
    window.print()
  }

  const getTypeBadgeClass = (type: AccountType) => {
    switch (type) {
      case 'Asset':
        return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
      case 'Liability':
        return 'bg-amber-500/10 text-amber-500 border-amber-500/20'
      case 'Equity':
        return 'bg-purple-500/10 text-purple-500 border-purple-500/20'
      case 'Income':
        return 'bg-blue-500/10 text-blue-500 border-blue-500/20'
      case 'Expense':
        return 'bg-rose-500/10 text-rose-500 border-rose-500/20'
      default:
        return 'bg-secondary text-secondary-foreground'
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trial Balance"
        subtitle="Debit and credit balance verification"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <FileSpreadsheet className="w-4 h-4 mr-1.5" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="w-4 h-4 mr-1.5" />
              Print Report
            </Button>
          </div>
        }
      />

      {/* Balance Verification Banner */}
      <div
        className={cn(
          'p-4 rounded-xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-4',
          data.is_balanced
            ? 'bg-emerald-500/10 border-emerald-500/30'
            : 'bg-amber-500/10 border-amber-500/30'
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'p-2.5 rounded-lg',
              data.is_balanced ? 'bg-emerald-500/20 text-emerald-500' : 'bg-amber-500/20 text-amber-500'
            )}
          >
            {data.is_balanced ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <AlertTriangle className="w-6 h-6" />
            )}
          </div>
          <div>
            <h3
              className={cn(
                'text-base font-bold',
                data.is_balanced ? 'text-emerald-500' : 'text-amber-500'
              )}
            >
              {data.is_balanced
                ? 'Trial Balance is Fully In Balance'
                : 'Double-Entry Out of Balance Warning'}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {data.is_balanced
                ? `Total Debits equal Total Credits as of ${data.as_of_date}. Double-entry equation verified.`
                : `Difference of ${formatCurrency(Math.abs(data.total_debit - data.total_credit))} detected between Debits and Credits.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 font-mono text-sm">
          <div className="bg-card/80 border border-border px-3 py-1.5 rounded-lg text-right">
            <span className="text-[11px] text-muted-foreground block">Total Debits</span>
            <span className="font-bold text-foreground text-base">
              {formatCurrency(data.total_debit)}
            </span>
          </div>
          <div className="bg-card/80 border border-border px-3 py-1.5 rounded-lg text-right">
            <span className="text-[11px] text-muted-foreground block">Total Credits</span>
            <span className="font-bold text-foreground text-base">
              {formatCurrency(data.total_credit)}
            </span>
          </div>
        </div>
      </div>

      {/* Filter and Date Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Filter accounts by code or name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">As of:</span>
            <Input
              type="date"
              value={asOfDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-[145px] h-9 text-xs bg-card border-border"
              disabled={isLoading}
            />
          </div>

          <Select value={selectedType} onValueChange={(val) => setSelectedType(val || 'ALL')}>
            <SelectTrigger className="w-[130px] bg-card border-border">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Types</SelectItem>
              {ACCOUNT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            variant={hideZeroBalance ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setHideZeroBalance((prev) => !prev)}
            className="text-xs h-9"
          >
            {hideZeroBalance ? 'Show Zeroes' : 'Hide Zeroes'}
          </Button>
        </div>
      </div>

      {/* Trial Balance Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-[110px] font-semibold">Account Code</TableHead>
              <TableHead className="font-semibold">Account Title</TableHead>
              <TableHead className="w-[130px] font-semibold">Classification</TableHead>
              <TableHead className="w-[160px] text-right font-semibold">Debit Balance (₹)</TableHead>
              <TableHead className="w-[160px] text-right font-semibold">Credit Balance (₹)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Scale className="w-8 h-8 text-muted-foreground/50" />
                    <p>No accounts found matching your filters.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredItems.map((item) => (
                <TableRow key={item.account_id} className="border-border hover:bg-muted/40 transition-colors">
                  <TableCell className="font-mono text-xs font-semibold text-primary">
                    {item.account_code}
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {item.account_name}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn('text-xs font-medium', getTypeBadgeClass(item.account_type))}>
                      {item.account_type}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {item.debit > 0 ? (
                      <span className="font-semibold text-foreground">
                        {formatCurrency(item.debit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {item.credit > 0 ? (
                      <span className="font-semibold text-foreground">
                        {formatCurrency(item.credit)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
            {/* Totals Row */}
            <TableRow className="border-t-2 border-border font-bold bg-muted/30 text-base">
              <TableCell colSpan={3} className="text-right uppercase tracking-wider text-xs">
                Total Double-Entry Balances:
              </TableCell>
              <TableCell className="text-right font-mono text-foreground font-bold">
                {formatCurrency(data.total_debit)}
              </TableCell>
              <TableCell className="text-right font-mono text-foreground font-bold">
                {formatCurrency(data.total_credit)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
