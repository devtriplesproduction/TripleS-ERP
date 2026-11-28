'use client'

import React, { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Dropdown } from '@/components/ui/Dropdown'

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 12, 25, 50, 100]

export interface EmployeePaginationProps {
  // Primary unified props
  total?: number
  page?: number
  pageSize?: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void

  // Legacy / alias props kept for backward compatibility
  currentPage?: number
  totalPages?: number
  totalItems?: number
  itemsPerPage?: number

  pageSizeOptions?: number[]
  defaultPageSize?: number
  itemLabel?: string
  className?: string
  showPageSizeSelector?: boolean
}

export type PaginationProps = EmployeePaginationProps

export function EmployeePagination({
  total,
  page,
  pageSize,
  currentPage,
  totalPages: propTotalPages,
  totalItems,
  itemsPerPage,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  defaultPageSize,
  itemLabel = 'results',
  className,
  showPageSizeSelector,
}: EmployeePaginationProps) {
  const resolvedTotal = total ?? totalItems ?? 0
  const resolvedPageSize = pageSize ?? itemsPerPage ?? defaultPageSize ?? 10
  const computedTotalPages = Math.max(
    1,
    propTotalPages ?? Math.ceil(resolvedTotal / Math.max(1, resolvedPageSize))
  )
  const rawPage = page ?? currentPage ?? 1
  const resolvedPage = Math.min(Math.max(1, rawPage), computedTotalPages)

  const minOption = Math.min(...pageSizeOptions)
  const baselinePageSize = defaultPageSize ?? minOption

  // Track if user explicitly picked a larger page size so we keep the bar visible for them to switch back
  const [hasExpandedPageSize, setHasExpandedPageSize] = useState(
    () => resolvedPageSize > baselinePageSize
  )

  useEffect(() => {
    if (resolvedPageSize > baselinePageSize) {
      setHasExpandedPageSize(true)
    }
  }, [resolvedPageSize, baselinePageSize])

  // Hide entirely when empty
  if (resolvedTotal <= 0) return null

  // Hide when total <= smallest per-page option (10) or fits on one page (unless user expanded page size)
  if (
    !hasExpandedPageSize &&
    (resolvedTotal <= minOption || resolvedTotal <= resolvedPageSize)
  ) {
    return null
  }

  const shouldShowPageSize =
    showPageSizeSelector !== undefined ? showPageSizeSelector : Boolean(onPageSizeChange)

  const startItem = (resolvedPage - 1) * resolvedPageSize + 1
  const endItem = Math.min(resolvedPage * resolvedPageSize, resolvedTotal)

  const handlePageSizeSelect = (val: string) => {
    const nextSize = Number(val)
    if (!Number.isFinite(nextSize) || nextSize <= 0) return
    if (nextSize > baselinePageSize) {
      setHasExpandedPageSize(true)
    } else {
      setHasExpandedPageSize(false)
    }
    onPageSizeChange?.(nextSize)
    if (resolvedPage !== 1) {
      onPageChange(1)
    }
  }

  // Build visible page numbers with ellipsis: e.g. 1 ... 4 5 6 ... 20
  const getPageNumbers = (): (number | 'ellipsis-start' | 'ellipsis-end')[] => {
    if (computedTotalPages <= 7) {
      return Array.from({ length: computedTotalPages }, (_, i) => i + 1)
    }

    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [1]

    if (resolvedPage <= 3) {
      pages.push(2, 3, 4, 'ellipsis-end', computedTotalPages)
      return pages
    }

    if (resolvedPage >= computedTotalPages - 2) {
      pages.push(
        'ellipsis-start',
        computedTotalPages - 3,
        computedTotalPages - 2,
        computedTotalPages - 1,
        computedTotalPages
      )
      return pages
    }

    pages.push(
      'ellipsis-start',
      resolvedPage - 1,
      resolvedPage,
      resolvedPage + 1,
      'ellipsis-end',
      computedTotalPages
    )
    return pages
  }

  const pageNumbers = getPageNumbers()

  return (
    <div
      className={cn(
        'mt-3 flex flex-col sm:flex-row items-center justify-between gap-2.5 py-2 px-1',
        className
      )}
    >
      {/* Left: Showing X to Y of Z + Per page selector */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3 text-xs sm:text-sm text-muted-foreground text-center sm:text-left">
        <p>
          Showing <span className="font-medium text-foreground">{startItem}</span> to{' '}
          <span className="font-medium text-foreground">{endItem}</span> of{' '}
          <span className="font-medium text-foreground">{resolvedTotal}</span> {itemLabel}
        </p>

        {shouldShowPageSize && onPageSizeChange && (
          <div className="flex items-center gap-1.5 border-l border-border pl-2 sm:pl-3">
            <span className="text-[11px] text-muted-foreground shrink-0">Per page:</span>
            <Dropdown
              value={String(resolvedPageSize)}
              onChange={handlePageSizeSelect}
              options={pageSizeOptions.map((opt) => ({
                value: String(opt),
                label: String(opt),
              }))}
              className="w-auto space-y-0 shrink-0"
              buttonClassName="!h-7 !min-h-[28px] !max-h-[28px] !text-[11px] px-2 rounded-lg glass font-medium"
            />
          </div>
        )}
      </div>

      {/* Right (Mobile): Prev + "Page X of Y" + Next */}
      <div className="flex sm:hidden items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-xs glass text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={resolvedPage <= 1}
          onClick={() => onPageChange(Math.max(1, resolvedPage - 1))}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5 mr-1" />
          Prev
        </Button>
        <span className="text-xs text-muted-foreground px-1">
          Page <span className="font-medium text-foreground">{resolvedPage}</span> of{' '}
          <span className="font-medium text-foreground">{computedTotalPages}</span>
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-xs glass text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={resolvedPage >= computedTotalPages}
          onClick={() => onPageChange(Math.min(computedTotalPages, resolvedPage + 1))}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5 ml-1" />
        </Button>
      </div>

      {/* Right (Desktop): Prev + numbered pages with ellipsis + Next */}
      <div className="hidden sm:flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 glass text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={resolvedPage <= 1}
          onClick={() => onPageChange(Math.max(1, resolvedPage - 1))}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        {pageNumbers.map((p, idx) => {
          if (p === 'ellipsis-start' || p === 'ellipsis-end') {
            return (
              <span
                key={`${p}-${idx}`}
                className="h-8 w-8 flex items-center justify-center text-xs text-muted-foreground"
              >
                <MoreHorizontal className="h-4 w-4" />
              </span>
            )
          }

          return (
            <Button
              key={p}
              type="button"
              variant={resolvedPage === p ? 'secondary' : 'outline'}
              size="icon"
              className={cn(
                'h-8 w-8 text-xs',
                resolvedPage === p
                  ? 'glass-active font-semibold text-foreground'
                  : 'glass text-muted-foreground hover:text-foreground'
              )}
              onClick={() => onPageChange(p)}
              aria-label={`Page ${p}`}
              aria-current={resolvedPage === p ? 'page' : undefined}
            >
              {p}
            </Button>
          )
        })}

        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 glass text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={resolvedPage >= computedTotalPages}
          onClick={() => onPageChange(Math.min(computedTotalPages, resolvedPage + 1))}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

export const Pagination = EmployeePagination
