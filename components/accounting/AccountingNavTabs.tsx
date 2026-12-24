'use client'

import { useRef, useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  LayoutDashboard,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Settings,
  Repeat,
  FileCheck,
  Receipt,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  FileText,
  FileEdit,
  CreditCard,
  Scale,
  FileSpreadsheet,
  CheckCheck,
  Users,
  TrendingUp,
  Wallet,
} from 'lucide-react'

const navItems = [
  { label: 'Dashboard', href: '/accounting/dashboard', icon: LayoutDashboard },
  { label: 'Quotations', href: '/accounting/quotations', icon: FileEdit },
  { label: 'Invoices', href: '/accounting/invoices', icon: FileText },
  { label: 'Receipts', href: '/accounting/receipts', icon: Receipt },
  {
    label: 'Income',
    href: '/accounting/income',
    icon: ArrowDownLeft,
    matchPaths: ['/accounting/income', '/accounting/retainers'],
  },
  {
    label: 'Expenses',
    href: '/accounting/expenses',
    icon: ArrowUpRight,
    matchPaths: ['/accounting/expenses', '/accounting/recurring-expenses'],
  },
  {
    label: 'Campaign Expenses',
    href: '/accounting/campaigns',
    icon: TrendingUp,
    matchPaths: ['/accounting/campaigns'],
  },
  {
    label: 'Treasury & Capital',
    href: '/accounting/treasury',
    icon: Wallet,
    matchPaths: ['/accounting/treasury'],
  },
  { label: 'Vendors & AP', href: '/accounting/vendors', icon: Users },
  { label: 'Receivables', href: '/accounting/receivables', icon: Receipt },
  {
    label: 'Chart of Accounts',
    href: '/accounting/ledger-accounts',
    icon: BookOpen,
    matchPaths: ['/accounting/ledger-accounts', '/accounting/general-ledger'],
  },
  { label: 'Journal Entries', href: '/accounting/journal-entries', icon: FileText },
  { label: 'Trial Balance', href: '/accounting/trial-balance', icon: Scale },
  { label: 'Financial Statements', href: '/accounting/financial-statements', icon: FileSpreadsheet },
  { label: 'Reports', href: '/accounting/reports', icon: BarChart3 },
  { label: 'Bank Accounts', href: '/accounting/bank-accounts', icon: Building2 },
  { label: 'Bank Reconciliation', href: '/accounting/bank-reconciliation', icon: CheckCheck },
  { label: 'Company Settings', href: '/accounting/company-settings', icon: Settings },
]

export function AccountingNavTabs() {
  const pathname = usePathname()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const checkScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current
      setCanScrollLeft(scrollLeft > 2)
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 2)
    }
  }

  useEffect(() => {
    checkScroll()
    window.addEventListener('resize', checkScroll)
    return () => window.removeEventListener('resize', checkScroll)
  }, [])

  useEffect(() => {
    if (scrollRef.current) {
      const activeEl = scrollRef.current.querySelector('[data-active="true"]') as HTMLElement
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
      }
      checkScroll()
    }
  }, [pathname])

  const scrollTabs = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -220 : 220,
        behavior: 'smooth',
      })
      setTimeout(checkScroll, 350)
    }
  }

  return (
    <div className="relative flex items-center border-b border-border">
      {canScrollLeft && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => scrollTabs('left')}
          className="rounded-md shrink-0 mr-1 h-8 w-8 text-muted-foreground hover:text-foreground"
          title="Previous tabs"
          aria-label="Previous tabs"
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
      )}

      <div
        ref={scrollRef}
        onScroll={checkScroll}
        className="flex items-center gap-1 sm:gap-2 overflow-x-auto pb-1 scrollbar-none w-full scroll-smooth"
      >
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = item.matchPaths
            ? item.matchPaths.some((p) => pathname.startsWith(p))
            : pathname === item.href ||
              (item.href !== '/accounting/dashboard' && pathname.startsWith(item.href))

          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={isActive ? 'true' : undefined}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0',
                isActive
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              )}
            >
              <Icon
                className={cn(
                  'w-3.5 h-3.5 shrink-0',
                  isActive ? 'text-foreground' : 'text-muted-foreground'
                )}
              />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </div>

      {canScrollRight && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => scrollTabs('right')}
          className="rounded-md shrink-0 ml-1 h-8 w-8 text-muted-foreground hover:text-foreground"
          title="Next tabs"
          aria-label="Next tabs"
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      )}
    </div>
  )
}
