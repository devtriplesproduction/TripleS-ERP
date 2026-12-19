'use client'

import React, { useState } from 'react'
import dynamic from 'next/dynamic'
import { Lightbulb } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const NotesPopoverPanel = dynamic(
  () => import('./NotesPopoverPanel').then((mod) => mod.NotesPopoverPanel),
  { ssr: false }
)

interface NotesNavbarTriggerProps {
  userId?: string
}

export function NotesNavbarTrigger({ userId }: NotesNavbarTriggerProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        className="relative p-1.5 sm:p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer group shrink-0"
        aria-label="Personal Notes"
        title="Personal Notes"
      >
        <Lightbulb className="h-4.5 w-4.5 sm:h-5 sm:w-5 transition-transform group-hover:scale-105" />
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-1.5rem)] sm:w-[420px] max-w-[420px] p-0 shadow-2xl glass-popover rounded-2xl overflow-hidden"
      >
        {isOpen && <NotesPopoverPanel onClose={() => setIsOpen(false)} userId={userId} />}
      </PopoverContent>
    </Popover>
  )
}
