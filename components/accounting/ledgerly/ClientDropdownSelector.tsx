'use client'

import { useState, useMemo } from 'react'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface ClientOption {
  id: string
  name: string
}

interface ClientDropdownSelectorProps {
  clients: ClientOption[]
  value: string
  onChange: (clientId: string, clientName: string) => void
  placeholder?: string
  className?: string
}

export function ClientDropdownSelector({
  clients,
  value,
  onChange,
  placeholder = 'Select client',
  className,
}: ClientDropdownSelectorProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === value) || null,
    [clients, value]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return clients
    return clients.filter((c) => c.name.toLowerCase().includes(q))
  }, [clients, search])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        className={cn(
          'flex h-10 w-full items-center justify-between rounded-lg border border-input bg-input-bg px-3 py-2 text-sm text-foreground outline-none transition-colors hover:border-input-hover focus-visible:ring-2 focus-visible:ring-ring/50',
          className
        )}
      >
        <span className={cn('truncate text-left', !selectedClient && 'text-muted-foreground')}>
          {selectedClient?.name || placeholder}
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>

      <PopoverContent className="w-[var(--anchor-width)] min-w-[260px] p-0 z-[220]" align="start">
        <div className="flex items-center border-b border-border px-3 py-2">
          <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client..."
            className="h-8 border-0 bg-transparent p-0 text-sm focus-visible:ring-0"
            autoFocus
          />
        </div>

        <div className="max-h-[240px] overflow-y-auto p-1.5 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">No client found.</div>
          ) : (
            filtered.map((client) => (
              <button
                type="button"
                key={client.id}
                onClick={() => {
                  onChange(client.id, client.name)
                  setOpen(false)
                  setSearch('')
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-muted/60',
                  value === client.id && 'bg-muted font-medium text-primary'
                )}
              >
                <span className="truncate">{client.name}</span>
                {value === client.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
