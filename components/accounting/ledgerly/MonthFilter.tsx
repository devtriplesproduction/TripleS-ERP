'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { format, startOfMonth, endOfMonth, subMonths, getYear, getMonth } from 'date-fns'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function MonthFilter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [selectedMonth, setSelectedMonth] = useState<number>(getMonth(new Date()))
  const [selectedYear, setSelectedYear] = useState<number>(getYear(new Date()))

  const updateRange = (month: number, year: number) => {
    const date = new Date(year, month, 1)
    const from = format(startOfMonth(date), 'yyyy-MM-dd')
    const to = format(endOfMonth(date), 'yyyy-MM-dd')
    const params = new URLSearchParams(searchParams.toString())
    params.set('from', from)
    params.set('to', to)
    params.set('page', '1')
    router.push(`${pathname}?${params.toString()}`)
  }

  useEffect(() => {
    const from = searchParams.get('from')
    if (from) {
      const date = new Date(from)
      if (!isNaN(date.getTime())) {
        setSelectedMonth(getMonth(date))
        setSelectedYear(getYear(date))
      }
    } else {
      updateRange(selectedMonth, selectedYear)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const handleMonthChange = (value: string | null) => {
    if (!value) return
    const newMonth = parseInt(value, 10)
    setSelectedMonth(newMonth)
    updateRange(newMonth, selectedYear)
  }

  const handleYearChange = (value: string | null) => {
    if (!value) return
    const newYear = parseInt(value, 10)
    setSelectedYear(newYear)
    updateRange(selectedMonth, newYear)
  }

  const handlePrev = () => {
    let newMonth = selectedMonth - 1
    let newYear = selectedYear

    if (newMonth < 0) {
      newMonth = 11
      newYear -= 1
    }

    setSelectedMonth(newMonth)
    setSelectedYear(newYear)
    updateRange(newMonth, newYear)
  }

  const handleNext = () => {
    let newMonth = selectedMonth + 1
    let newYear = selectedYear

    if (newMonth > 11) {
      newMonth = 0
      newYear += 1
    }

    setSelectedMonth(newMonth)
    setSelectedYear(newYear)
    updateRange(newMonth, newYear)
  }

  const handleQuickRange = (type: 'this' | 'last') => {
    const date = type === 'this' ? new Date() : subMonths(new Date(), 1)
    const newMonth = getMonth(date)
    const newYear = getYear(date)
    setSelectedMonth(newMonth)
    setSelectedYear(newYear)
    updateRange(newMonth, newYear)
  }

  const handleLifetime = () => {
    const from = '2000-01-01'
    const to = '2099-12-31'
    const params = new URLSearchParams(searchParams.toString())
    params.set('from', from)
    params.set('to', to)
    params.set('page', '1')
    router.push(`${pathname}?${params.toString()}`)
  }

  const availableYears = useMemo(() => {
    const currentYear = getYear(new Date())
    const years: number[] = []
    for (let i = currentYear - 3; i <= currentYear + 2; i++) {
      years.push(i)
    }
    return years
  }, [])

  const now = new Date()
  const isThisMonth = selectedMonth === getMonth(now) && selectedYear === getYear(now)
  const lastMonthDate = subMonths(now, 1)
  const isLastMonth =
    selectedMonth === getMonth(lastMonthDate) && selectedYear === getYear(lastMonthDate)

  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const isLifetime =
    !!from && !!to && new Date(from).getFullYear() <= 2000 && new Date(to).getFullYear() >= 2099

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center bg-card border border-border h-10 rounded-xl px-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 bg-transparent hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg border-0 shadow-none"
          onClick={handlePrev}
        >
          <ChevronLeft size={16} />
        </Button>

        <div className="flex items-center px-1 gap-1">
          <Select value={selectedMonth.toString()} onValueChange={handleMonthChange}>
            <SelectTrigger className="!border-0 !bg-transparent !shadow-none !backdrop-blur-none h-8 text-sm font-semibold text-foreground focus-visible:ring-0 px-2 min-w-[100px] hover:!bg-muted rounded-lg">
              <SelectValue>{MONTHS[selectedMonth]}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-popover-foreground max-h-[300px] z-[100]">
              {MONTHS.map((month, index) => (
                <SelectItem
                  key={index}
                  value={index.toString()}
                  className="cursor-pointer"
                >
                  {month}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="w-px h-4 bg-border mx-1" />

          <Select value={selectedYear.toString()} onValueChange={handleYearChange}>
            <SelectTrigger className="!border-0 !bg-transparent !shadow-none !backdrop-blur-none h-8 text-sm font-semibold text-foreground focus-visible:ring-0 px-2 min-w-[70px] hover:!bg-muted rounded-lg">
              <SelectValue>{selectedYear}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-popover-foreground z-[100]">
              {availableYears.map((year) => (
                <SelectItem
                  key={year}
                  value={year.toString()}
                  className="cursor-pointer"
                >
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 bg-transparent hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg border-0 shadow-none"
          onClick={handleNext}
        >
          <ChevronRight size={16} />
        </Button>
      </div>

      <div className="hidden lg:flex items-center gap-2 bg-card border border-border p-1 rounded-xl h-10">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleQuickRange('this')}
          className={cn(
            'h-8 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all',
            isThisMonth && !isLifetime
              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          This Month
        </Button>
        <div className="w-px h-4 bg-border" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleQuickRange('last')}
          className={cn(
            'h-8 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all',
            isLastMonth && !isLifetime
              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          Last Month
        </Button>
        <div className="w-px h-4 bg-border" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleLifetime}
          className={cn(
            'h-8 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all',
            isLifetime
              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          All Time
        </Button>
      </div>
    </div>
  )
}
