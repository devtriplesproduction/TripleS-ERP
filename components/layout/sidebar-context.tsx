'use client'

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { TooltipProvider } from '@/components/ui/tooltip'

interface SidebarContextType {
  // Mobile drawer state (< 768px)
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  closeSidebar: () => void
  toggleSidebar: () => void

  // Desktop / Tablet persistent sidebar collapsed state (>= 768px)
  isCollapsed: boolean
  setIsCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void
  toggleCollapse: () => void
  isHydrated: boolean
}

const STORAGE_KEY = 'triples_sidebar_collapsed'
const SidebarContext = createContext<SidebarContextType | undefined>(undefined)

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isHydrated, setIsHydrated] = useState(false)
  const pathname = usePathname()

  // Initialize from localStorage or responsive default on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved !== null) {
        setIsCollapsed(saved === 'true')
      } else if (typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024) {
        // Default to compact sidebar navigation on tablets
        setIsCollapsed(true)
      }
    } catch {
      // LocalStorage unavailable
    }
    setIsHydrated(true)
  }, [])

  // Automatically close mobile sidebar drawer on route change
  useEffect(() => {
    setIsOpen(false)
  }, [pathname])

  // Close mobile drawer on ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  // Lock body scroll when mobile sidebar drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  const closeSidebar = useCallback(() => setIsOpen(false), [])
  const toggleSidebar = useCallback(() => setIsOpen(prev => !prev), [])

  const setCollapsed = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    setIsCollapsed(prev => {
      const next = typeof value === 'function' ? value(prev) : value
      try {
        localStorage.setItem(STORAGE_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      // Notify charts, tables, and responsive widgets to recalculate layout after animation finishes
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'))
      }, 310)
      return next
    })
  }, [])

  const toggleCollapse = useCallback(() => {
    setCollapsed(prev => !prev)
  }, [setCollapsed])

  return (
    <SidebarContext.Provider
      value={{
        isOpen,
        setIsOpen,
        closeSidebar,
        toggleSidebar,
        isCollapsed,
        setIsCollapsed: setCollapsed,
        toggleCollapse,
        isHydrated,
      }}
    >
      <TooltipProvider delay={200} closeDelay={100} timeout={300}>
        {children}
      </TooltipProvider>
    </SidebarContext.Provider>
  )
}

export function useSidebar() {
  const context = useContext(SidebarContext)
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider')
  }
  return context
}
