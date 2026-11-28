'use client'

import { useState, useMemo } from 'react'
import { Vendor, VendorAPAgingResponse } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { AccountingNavTabs } from './AccountingNavTabs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { formatCurrency, cn } from '@/lib/utils'
import { createVendorAction, getVendorAPAgingAction } from '@/lib/actions/accounting'
import { toast } from 'sonner'
import {
  Building2,
  Plus,
  Search,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Layers,
  ArrowUpRight,
  TrendingDown,
} from 'lucide-react'

interface VendorsViewProps {
  initialVendors: Vendor[]
  initialAging: VendorAPAgingResponse
}

export function VendorsView({ initialVendors, initialAging }: VendorsViewProps) {
  const [activeTab, setActiveTab] = useState<'aging' | 'directory'>('aging')
  const [vendors, setVendors] = useState<Vendor[]>(initialVendors)
  const [aging, setAging] = useState<VendorAPAgingResponse>(initialAging)
  const [search, setSearch] = useState('')

  // Add Vendor Modal
  const [isAddVendorOpen, setIsAddVendorOpen] = useState(false)
  const [vendorName, setVendorName] = useState('')
  const [gstin, setGstin] = useState('')
  const [pan, setPan] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [paymentTerms, setPaymentTerms] = useState('Net 30')
  const [isSaving, setIsSaving] = useState(false)

  const filteredAgingItems = useMemo(() => {
    let list = aging.items || []
    if (search.trim()) {
      const q = search.toLowerCase().trim()
      list = list.filter((i) => i.vendorName.toLowerCase().includes(q))
    }
    return list
  }, [aging.items, search])

  const filteredVendors = useMemo(() => {
    let list = vendors
    if (search.trim()) {
      const q = search.toLowerCase().trim()
      list = list.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          (v.gstin && v.gstin.toLowerCase().includes(q)) ||
          (v.pan && v.pan.toLowerCase().includes(q)) ||
          (v.contact_email && v.contact_email.toLowerCase().includes(q))
      )
    }
    return list
  }, [vendors, search])

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vendorName.trim()) {
      toast.error('Vendor Name is required')
      return
    }

    setIsSaving(true)
    try {
      const res = await createVendorAction({
        name: vendorName.trim(),
        gstin: gstin.trim() || undefined,
        pan: pan.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        payment_terms: paymentTerms,
      })

      if (res.success && res.data) {
        toast.success(`Vendor "${res.data.name}" added successfully`)
        setVendors((prev) => [...prev, res.data!])
        setIsAddVendorOpen(false)
        setVendorName('')
        setGstin('')
        setPan('')
        setContactEmail('')
        setContactPhone('')
        setPaymentTerms('Net 30')

        // Refresh aging as well
        const agingRes = await getVendorAPAgingAction()
        if (agingRes.success && agingRes.data) {
          setAging(agingRes.data)
        }
      } else {
        toast.error(res.error || 'Failed to create vendor')
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendors & Accounts Payable"
        subtitle="Track vendor payments and accounts payable"
        actions={
          <Button
            onClick={() => setIsAddVendorOpen(true)}
            size="sm"
            className="h-9 text-xs font-semibold gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Vendor
          </Button>
        }
      />

      <AccountingNavTabs />

      {/* Primary Sub-Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-border pb-2">
        <div className="flex items-center gap-2">
          <Button
            variant={activeTab === 'aging' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('aging')}
            className="text-xs h-8 font-semibold"
          >
            <Clock className="w-3.5 h-3.5 mr-1.5" />
            AP Aging Schedule
          </Button>
          <Button
            variant={activeTab === 'directory' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('directory')}
            className="text-xs h-8 font-semibold"
          >
            <Building2 className="w-3.5 h-3.5 mr-1.5" />
            Vendor Directory ({vendors.length})
          </Button>
        </div>

        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={activeTab === 'aging' ? 'Filter by vendor...' : 'Search vendor, GSTIN, PAN...'}
            className="h-8 text-xs pl-8 bg-card border-border"
          />
        </div>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: ACCOUNTS PAYABLE (AP) AGING                       */}
      {/* ======================================================== */}
      {activeTab === 'aging' && (
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                  Total AP
                </span>
                <span className="text-lg font-bold font-mono text-foreground mt-1 block">
                  {formatCurrency(aging.totalOutstanding)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Unpaid expenses
                </span>
              </CardContent>
            </Card>

            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-emerald-500 tracking-wider block">
                  Current
                </span>
                <span className="text-lg font-bold font-mono text-emerald-500 mt-1 block">
                  {formatCurrency(aging.totalCurrent)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Not yet due
                </span>
              </CardContent>
            </Card>

            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-blue-500 tracking-wider block">
                  1-30 Days
                </span>
                <span className="text-lg font-bold font-mono text-blue-500 mt-1 block">
                  {formatCurrency(aging.total1To30)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Overdue 1-30d
                </span>
              </CardContent>
            </Card>

            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-amber-500 tracking-wider block">
                  31-60 Days
                </span>
                <span className="text-lg font-bold font-mono text-amber-500 mt-1 block">
                  {formatCurrency(aging.total31To60)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Overdue 31-60d
                </span>
              </CardContent>
            </Card>

            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-orange-500 tracking-wider block">
                  61-90 Days
                </span>
                <span className="text-lg font-bold font-mono text-orange-500 mt-1 block">
                  {formatCurrency(aging.total61To90)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Overdue 61-90d
                </span>
              </CardContent>
            </Card>

            <Card className="bg-card border-border shadow-xs">
              <CardContent className="p-3.5">
                <span className="text-[10px] uppercase font-bold text-rose-500 tracking-wider block">
                  90+ Days
                </span>
                <span className="text-lg font-bold font-mono text-rose-500 mt-1 block">
                  {formatCurrency(aging.totalOver90)}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  Critical overdue
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Aging Breakdown Table */}
          <Card className="border-border shadow-xs bg-card overflow-hidden rounded-xl">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Vendor / Payee
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      Current
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      1-30 Days
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      31-60 Days
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      61-90 Days
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      90+ Days
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                      Total Due
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center w-24">
                      Invoices
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAgingItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-xs text-muted-foreground">
                        No outstanding accounts payable found. All vendor bills are up to date!
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredAgingItems.map((item, idx) => (
                      <TableRow key={idx} className="hover:bg-muted/40 transition-colors">
                        <TableCell className="py-3 px-4 font-semibold text-sm text-foreground">
                          {item.vendorName}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono text-right text-emerald-500">
                          {item.current > 0 ? formatCurrency(item.current) : '—'}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono text-right text-blue-500">
                          {item.days1To30 > 0 ? formatCurrency(item.days1To30) : '—'}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono text-right text-amber-500">
                          {item.days31To60 > 0 ? formatCurrency(item.days31To60) : '—'}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono text-right text-orange-500">
                          {item.days61To90 > 0 ? formatCurrency(item.days61To90) : '—'}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono text-right font-bold text-rose-500">
                          {item.daysOver90 > 0 ? formatCurrency(item.daysOver90) : '—'}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs font-mono font-bold text-right text-foreground">
                          {formatCurrency(item.totalOutstanding)}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-center">
                          <Badge variant="outline" className="text-[10px] font-mono px-2 py-0">
                            {item.unpaidCount} bill{item.unpaidCount > 1 ? 's' : ''}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: VENDOR DIRECTORY                                  */}
      {/* ======================================================== */}
      {activeTab === 'directory' && (
        <Card className="border-border shadow-xs bg-card overflow-hidden rounded-xl">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Vendor Name
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    GSTIN
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    PAN
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Contact Email
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Contact Phone
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Payment Terms
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVendors.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-xs text-muted-foreground">
                      No vendors found matching your criteria.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredVendors.map((vendor) => (
                    <TableRow key={vendor.id} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="py-3 px-4 font-semibold text-sm text-foreground">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-primary shrink-0" />
                          <span>{vendor.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono text-muted-foreground">
                        {vendor.gstin || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono text-muted-foreground">
                        {vendor.pan || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs text-muted-foreground">
                        {vendor.contact_email || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs text-muted-foreground font-mono">
                        {vendor.contact_phone || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-medium text-foreground">
                        <Badge variant="outline" className="text-[10px] font-mono px-2 py-0.5">
                          {vendor.payment_terms || 'Net 30'}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-center">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] px-2 py-0.5 font-medium border',
                            vendor.is_active
                              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                              : 'bg-muted text-muted-foreground border-border'
                          )}
                        >
                          {vendor.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Add Vendor Modal */}
      <Dialog open={isAddVendorOpen} onOpenChange={setIsAddVendorOpen}>
        <DialogContent className="max-w-md p-6 bg-card border border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Add New Vendor
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateVendor} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Vendor / Company Name *</Label>
              <Input
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. Acme Tech Solutions Pvt Ltd"
                className="h-8 text-xs bg-background"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">GSTIN</Label>
                <Input
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27AAAAA0000A1Z5"
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">PAN</Label>
                <Input
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="AAAAA0000A"
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Contact Email</Label>
                <Input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="billing@vendor.com"
                  className="h-8 text-xs bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Contact Phone</Label>
                <Input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="h-8 text-xs bg-background"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Payment Terms</Label>
              <select
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full h-8 text-xs bg-background border border-border rounded-md px-2 font-medium"
              >
                <option value="Due on Receipt">Due on Receipt</option>
                <option value="Net 15">Net 15 Days</option>
                <option value="Net 30">Net 30 Days</option>
                <option value="Net 45">Net 45 Days</option>
                <option value="Net 60">Net 60 Days</option>
              </select>
            </div>

            <DialogFooter className="pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddVendorOpen(false)}
                disabled={isSaving}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSaving}
                className="h-8 text-xs"
              >
                {isSaving ? 'Saving...' : 'Create Vendor'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
