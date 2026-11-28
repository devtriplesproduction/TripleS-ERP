'use client'

import React from 'react'

interface DashboardWelcomeHeaderProps {
  name: string
  subtitle?: string
  className?: string
}

/**
 * Shared welcome greeting header used across /dashboard views for consistent
 * typography, spacing, and hierarchy.
 */
export function DashboardWelcomeHeader({
  name,
  subtitle,
  className,
}: DashboardWelcomeHeaderProps) {
  const firstName = name.trim().split(/\s+/)[0] || name

  return (
    <div className={className}>
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
        Welcome back, {firstName}
      </h1>
      {subtitle && (
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          {subtitle}
        </p>
      )}
    </div>
  )
}
