'use client'

import React from 'react'

interface OnkiIconProps {
  className?: string
  spin?: boolean
}

/**
 * Theme-adaptive 4-petal swirling emblem for Onki AI.
 * Uses `fill="currentColor"` on a transparent background so it renders crisp
 * black in Light Mode and crisp white in Dark Mode.
 */
export function OnkiIcon({ className = 'h-4 w-4', spin = true }: OnkiIconProps) {
  const petalPath =
    'M 67 22 C 53 9 32 14 26 32 C 23 40 25 46 31 48 C 40 44 47 36 51 26 C 56 22 61 21 67 22 Z'

  const combinedClassName = spin
    ? `motion-safe:animate-[spin_6s_linear_infinite] ${className}`.trim()
    : className

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={combinedClassName}
    >
      <g fill="currentColor">
        <path d={petalPath} />
        <path d={petalPath} transform="rotate(90 50 50)" />
        <path d={petalPath} transform="rotate(180 50 50)" />
        <path d={petalPath} transform="rotate(270 50 50)" />
      </g>
    </svg>
  )
}
