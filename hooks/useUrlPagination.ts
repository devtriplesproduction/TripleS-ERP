'use client'

import { useState, useEffect, useCallback } from 'react'

const VALID_PAGE_SIZES = [10, 12, 25, 50, 100]

interface UseUrlPaginationOptions {
  defaultPageSize?: number
  paramPrefix?: string
  total?: number
}

/**
 * Syncs `page` and `pageSize` with URL query parameters (?page=2&pageSize=25)
 * so refresh and browser Back/Forward navigation preserve pagination state.
 */
export function useUrlPagination({
  defaultPageSize = 10,
  paramPrefix = '',
  total,
}: UseUrlPaginationOptions = {}) {
  const pageKey = paramPrefix ? `${paramPrefix}Page` : 'page'
  const sizeKey = paramPrefix ? `${paramPrefix}PageSize` : 'pageSize'

  const [page, setPageState] = useState<number>(1)
  const [pageSize, setPageSizeState] = useState<number>(defaultPageSize)
  const [hydrated, setHydrated] = useState(false)

  // Read initial params from URL on mount and listen to browser Back/Forward
  useEffect(() => {
    const readFromUrl = () => {
      if (typeof window === 'undefined') return
      const params = new URLSearchParams(window.location.search)
      const rawPage = Number(params.get(pageKey))
      const rawSize = Number(params.get(sizeKey))

      setPageState(Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1)
      setPageSizeState(
        Number.isFinite(rawSize) && VALID_PAGE_SIZES.includes(rawSize)
          ? rawSize
          : defaultPageSize
      )
    }

    readFromUrl()
    setHydrated(true)

    window.addEventListener('popstate', readFromUrl)
    return () => window.removeEventListener('popstate', readFromUrl)
  }, [pageKey, sizeKey, defaultPageSize])

  const updateUrl = useCallback(
    (nextPage: number, nextSize: number, pushHistory = true) => {
      if (typeof window === 'undefined') return
      const url = new URL(window.location.href)
      if (nextPage <= 1) {
        url.searchParams.delete(pageKey)
      } else {
        url.searchParams.set(pageKey, String(nextPage))
      }
      if (nextSize === defaultPageSize) {
        url.searchParams.delete(sizeKey)
      } else {
        url.searchParams.set(sizeKey, String(nextSize))
      }

      const nextUrl = `${url.pathname}${url.search}${url.hash}`
      if (pushHistory) {
        window.history.pushState(null, '', nextUrl)
      } else {
        window.history.replaceState(null, '', nextUrl)
      }
    },
    [pageKey, sizeKey, defaultPageSize]
  )

  const setPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.floor(nextPage))
      setPageState(clamped)
      updateUrl(clamped, pageSize, true)
    },
    [pageSize, updateUrl]
  )

  const setPageSize = useCallback(
    (nextSize: number) => {
      const valid = VALID_PAGE_SIZES.includes(nextSize) ? nextSize : defaultPageSize
      setPageSizeState(valid)
      setPageState(1)
      updateUrl(1, valid, true)
    },
    [defaultPageSize, updateUrl]
  )

  const resetPage = useCallback(() => {
    setPageState(1)
    updateUrl(1, pageSize, false)
  }, [pageSize, updateUrl])

  // Clamp page if total shrinks below current page
  useEffect(() => {
    if (!hydrated || total === undefined) return
    const maxPage = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
    if (page > maxPage) {
      setPageState(maxPage)
      updateUrl(maxPage, pageSize, false)
    }
  }, [total, page, pageSize, hydrated, updateUrl])

  return {
    page,
    pageSize,
    setPage,
    setPageSize,
    resetPage,
    hydrated,
  }
}
