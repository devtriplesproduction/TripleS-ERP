'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { format, startOfMonth, endOfMonth, subMonths, getYear, getMonth } from 'date-fns'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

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
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center bg-muted/40 border border-border h-9 rounded-lg px-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={handlePrev}
        >
          <ChevronLeft size={14} />
        </Button>

        <div className="flex items-center px-1 gap-1">
          <Select value={selectedMonth.toString()} onValueChange={handleMonthChange}>
            <SelectTrigger className="!border-0 !bg-transparent !shadow-none !backdrop-blur-none h-7 text-xs font-semibold text-foreground focus-visible:ring-0 px-2 min-w-[95px]">
              <SelectValue>{MONTHS[selectedMonth]}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-[300px] z-[100]">
              {MONTHS.map((month, index) => (
                <SelectItem key={index} value={index.toString()}>
                  {month}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="w-px h-4 bg-border mx-0.5" />

          <Select value={selectedYear.toString()} onValueChange={handleYearChange}>
            <SelectTrigger className="!border-0 !bg-transparent !shadow-none !backdrop-blur-none h-7 text-xs font-semibold text-foreground focus-visible:ring-0 px-2 min-w-[65px]">
              <SelectValue>{selectedYear}</SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[100]">
              {availableYears.map((year) => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={handleNext}
        >
          <ChevronRight size={14} />
        </Button>
      </div>

      <div className="hidden lg:flex items-center gap-1 bg-muted/40 border border-border p-1 rounded-lg h-9">
        <Button
          type="button"
          variant={isThisMonth && !isLifetime ? 'default' : 'ghost'}
          size="xs"
          onClick={() => handleQuickRange('this')}
        >
          This Month
        </Button>
        <Button
          type="button"
          variant={isLastMonth && !isLifetime ? 'default' : 'ghost'}
          size="xs"
          onClick={() => handleQuickRange('last')}
        >
          Last Month
        </Button>
        <Button
          type="button"
          variant={isLifetime ? 'default' : 'ghost'}
          size="xs"
          onClick={handleLifetime}
        >
          All Time
        </Button>
      </div>
    </div>
  )
}
