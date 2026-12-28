'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { Client } from '@/types/project-management'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useUrlPagination } from '@/hooks/useUrlPagination'
import { Building2, MapPin, Phone, Mail, MessageSquare, Edit2, Search, Plus, ExternalLink, ChevronDown, Check, X } from 'lucide-react'
import { ClientModal } from './ClientModal'
import { ClientDetailsModal } from './ClientDetailsModal'
import dayjs from 'dayjs'
import { PageHeader } from '@/components/PageHeader'

interface ClientListProps {
  initialClients: Client[]
  canManage: boolean
  canViewContact: boolean
}

export function ClientList({ initialClients, canManage, canViewContact }: ClientListProps) {
  const [clients, setClients] = useState<Client[]>(initialClients)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL')
  const [cityFilter, setCityFilter] = useState<string>('')
  const [cityOpen, setCityOpen] = useState(false)
  const [citySearch, setCitySearch] = useState('')
  const [viewMode, setViewMode] = useState<'LIST' | 'GRID'>('GRID')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [clientToEdit, setClientToEdit] = useState<Client | null>(null)
  const [selectedClientForDetails, setSelectedClientForDetails] = useState<Client | null>(null)

  const cityOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of clients) {
      const city = c.location?.trim()
      if (!city) continue
      counts.set(city, (counts.get(city) || 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => a.city.localeCompare(b.city, undefined, { sensitivity: 'base' }))
  }, [clients])

  const filteredCityOptions = useMemo(() => {
    const q = citySearch.trim().toLowerCase()
    if (!q) return cityOptions
    return cityOptions.filter((opt) => opt.city.toLowerCase().includes(q))
  }, [cityOptions, citySearch])

  useEffect(() => {
    const readCityFromUrl = () => {
      if (typeof window === 'undefined') return
      const params = new URLSearchParams(window.location.search)
      setCityFilter(params.get('city')?.trim() || '')
    }
    readCityFromUrl()
    window.addEventListener('popstate', readCityFromUrl)
    return () => window.removeEventListener('popstate', readCityFromUrl)
  }, [])

  const filteredClients = clients.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.location.toLowerCase().includes(search.toLowerCase()) ||
      c.client_id_display.toLowerCase().includes(search.toLowerCase())

    const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter
    const matchesCity = !cityFilter || (c.location?.trim() || '') === cityFilter

    return matchesSearch && matchesStatus && matchesCity
  })

  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    resetPage,
  } = useUrlPagination({
    defaultPageSize: 12,
    total: filteredClients.length,
  })

  const handleCityChange = useCallback((nextCity: string) => {
    setCityFilter(nextCity)
    setCityOpen(false)
    setCitySearch('')
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      if (nextCity) {
        url.searchParams.set('city', nextCity)
      } else {
        url.searchParams.delete('city')
      }
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    }
    resetPage()
  }, [resetPage])

  useEffect(() => {
    resetPage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter])

  const paginatedClients = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredClients.slice(start, start + pageSize)
  }, [filteredClients, page, pageSize])

  const handleOpenCreate = () => {
    setClientToEdit(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (client: Client) => {
    setClientToEdit(client)
    setIsModalOpen(true)
  }

  const handleSuccess = () => {
    window.location.reload()
  }

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <PageHeader
        title="Clients Directory"
        subtitle="Corporate client accounts and directory"
        icon={Building2}
        actions={
          canManage && (
            <Button
              onClick={handleOpenCreate}
              className="w-full sm:w-auto font-medium btn-primary-glow"
            >
              <Plus className="mr-2 h-4 w-4" />
              New Client
            </Button>
          )
        }
      />

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search by client name, location, or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="!h-9 !min-h-[36px] !max-h-[36px] !pl-9 !pr-4 !text-xs rounded-lg font-normal focus-visible:ring-1 focus-visible:ring-foreground/20 text-foreground w-full placeholder:text-muted-foreground"
          />
        </div>

        <Popover
          open={cityOpen}
          onOpenChange={(open) => {
            setCityOpen(open)
            if (!open) setCitySearch('')
          }}
        >
          <PopoverTrigger className={`h-9 px-3 text-xs font-medium rounded-lg text-foreground inline-flex items-center justify-between gap-2 min-w-[140px] sm:max-w-[200px] shrink-0 cursor-pointer ${cityFilter ? 'glass-active font-semibold' : 'glass'}`}>
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="truncate">{cityFilter || 'All Cities'}</span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-60 p-1.5 gap-1.5">
            {cityOptions.length > 6 && (
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder="Search city..."
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  className="!h-8 !min-h-[32px] !pl-8 !pr-2 !text-xs rounded-md"
                />
              </div>
            )}
            <div className="flex items-center justify-between px-2 py-1 text-[11px] text-muted-foreground">
              <span>Filter by city</span>
              {cityFilter && (
                <button
                  type="button"
                  onClick={() => handleCityChange('')}
                  className="inline-flex items-center gap-0.5 text-foreground hover:underline font-medium cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              <button
                type="button"
                onClick={() => handleCityChange('')}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${!cityFilter
                  ? 'bg-accent text-accent-foreground font-semibold'
                  : 'text-foreground hover:bg-accent/60'
                  }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Check className={`h-3.5 w-3.5 shrink-0 ${!cityFilter ? 'opacity-100' : 'opacity-0'}`} />
                  <span className="truncate">All Cities</span>
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                  {clients.length}
                </span>
              </button>
              {filteredCityOptions.length === 0 ? (
                <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                  No matching cities
                </div>
              ) : (
                filteredCityOptions.map(({ city, count }) => {
                  const selected = cityFilter === city
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => handleCityChange(city)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${selected
                        ? 'bg-accent text-accent-foreground font-semibold'
                        : 'text-foreground hover:bg-accent/60'
                        }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Check className={`h-3.5 w-3.5 shrink-0 ${selected ? 'opacity-100' : 'opacity-0'}`} />
                        <span className="truncate">{city}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {count}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </PopoverContent>
        </Popover>

        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar shrink-0">
          {(['ALL', 'Active', 'Inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-9 px-3.5 text-xs font-medium rounded-lg whitespace-nowrap inline-flex items-center justify-center cursor-pointer ${statusFilter === st
                ? 'glass-active font-semibold'
                : 'glass text-muted-foreground hover:text-foreground'
                }`}
            >
              {st === 'ALL' ? 'All Status' : st}
            </button>
          ))}
        </div>

        <div className="flex items-center h-9 p-0.5 glass rounded-lg shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('GRID')}
            className={`h-full px-3 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center cursor-pointer ${viewMode === 'GRID'
              ? 'glass-active font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
          >
            Grid
          </button>
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            className={`h-full px-3 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center cursor-pointer ${viewMode === 'LIST'
              ? 'glass-active font-semibold'
              : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
          >
            List
          </button>
        </div>
      </div>

      {viewMode === 'LIST' ? (
        <>
          {/* Desktop Table View (>= 768px) */}
          <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-black/5 dark:bg-white/5 border-b border-border/60 text-muted-foreground text-xs">
                <tr>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Client ID</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Client Name</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Location</th>
                  {canViewContact && (
                    <>
                      <th className="py-3.5 px-3 font-medium whitespace-nowrap">Contact / Phone</th>
                      <th className="py-3.5 px-3 font-medium whitespace-nowrap">Email</th>
                    </>
                  )}
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-3 font-medium whitespace-nowrap">Created Date</th>
                  {canManage && (
                    <th className="py-3.5 px-3 pr-4 text-right font-medium whitespace-nowrap">
                      Edit
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredClients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canViewContact ? (canManage ? 8 : 7) : (canManage ? 6 : 5)}
                      className="p-8 text-center text-muted-foreground"
                    >
                      No clients found.
                    </td>
                  </tr>
                ) : (
                  paginatedClients.map((client) => (
                    <tr
                      key={client.id}
                      onClick={() => setSelectedClientForDetails(client)}
                      className="hover:bg-accent/50 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-3 font-mono font-medium text-xs whitespace-nowrap">
                        {client.client_id_display}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="font-semibold text-foreground group-hover:text-primary transition-colors hover:underline text-left inline-flex items-center gap-1.5 cursor-pointer">
                          <span>{client.name}</span>
                          <ExternalLink className="h-3 w-3 text-muted-foreground opacity-40 group-hover:opacity-100 group-hover:text-primary transition-all shrink-0" />
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-muted-foreground whitespace-nowrap">
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          {client.location}
                        </span>
                      </td>
                      {canViewContact && (
                        <>
                          <td className="py-3.5 px-3 text-muted-foreground whitespace-nowrap">
                            <div className="space-y-0.5 text-xs">
                              {client.contact_number && (
                                <a
                                  href={`tel:${client.contact_number}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                                >
                                  <Phone className="h-3 w-3 shrink-0" /> {client.contact_number}
                                </a>
                              )}
                              {client.whatsapp_number && (
                                <a
                                  href={`https://wa.me/${client.whatsapp_number.replace(/\D/g, '')}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                                >
                                  <MessageSquare className="h-3 w-3 shrink-0" /> {client.whatsapp_number}
                                </a>
                              )}
                              {!client.contact_number && !client.whatsapp_number && '—'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-muted-foreground text-xs max-w-[180px]">
                            {client.email ? (
                              <a
                                href={`mailto:${client.email}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1 truncate hover:text-foreground transition-colors"
                                title={client.email}
                              >
                                <Mail className="h-3 w-3 shrink-0" />
                                <span className="truncate">{client.email}</span>
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </>
                      )}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={
                            client.status === 'Active'
                              ? 'border-foreground/30 text-foreground bg-accent/30'
                              : 'border-muted-foreground/30 text-muted-foreground'
                          }
                        >
                          {client.status}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-3 text-muted-foreground text-xs whitespace-nowrap">
                        {dayjs(client.created_at).format('DD MMM YYYY')}
                      </td>
                      {canManage && (
                        <td className="py-3.5 px-3 pr-4 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenEdit(client)
                            }}
                            className="h-8 w-8 p-0 glass rounded-lg text-muted-foreground hover:text-foreground"
                            title="Edit Client"
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Grid (< 768px) for LIST view */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden items-start">
            {filteredClients.length === 0 ? (
              <div className="p-6 text-center text-muted-foreground bg-card border border-border rounded-xl text-sm">
                No clients found.
              </div>
            ) : (
              paginatedClients.map((client) => (
                <Card
                  key={client.id}
                  onClick={() => setSelectedClientForDetails(client)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedClientForDetails(client)
                    }
                  }}
                  className="bg-card border-border hover:border-foreground/25 hover:bg-muted/50 transition-all duration-200 cursor-pointer group p-3.5 py-3.5 gap-2.5 h-auto min-h-0"
                >
                  {/* Top row: CLI number left, Active/Inactive badge right */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-muted-foreground bg-secondary/60 border border-border/50 px-2 py-0.5 rounded-md">
                      {client.client_id_display}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        client.status === 'Active'
                          ? 'border-foreground/30 text-foreground bg-accent/30 shrink-0 font-medium text-[11px] px-2 py-0'
                          : 'border-muted-foreground/30 text-muted-foreground shrink-0 font-medium text-[11px] px-2 py-0'
                      }
                    >
                      {client.status}
                    </Badge>
                  </div>

                  {/* Client Name */}
                  <h3 className="font-bold text-base text-foreground group-hover:text-primary transition-colors line-clamp-1 leading-snug">
                    {client.name}
                  </h3>

                  {/* Bottom row: location left, edit pencil icon right */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5 truncate min-w-0">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{client.location}</span>
                    </div>

                    {canManage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenEdit(client)
                        }}
                        className="h-7 w-7 glass text-muted-foreground hover:text-foreground shrink-0 rounded-md -mr-1"
                        title="Edit Client"
                        aria-label="Edit Client"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3 sm:gap-4 items-start">
          {filteredClients.length === 0 ? (
            <div className="col-span-full p-8 text-center text-muted-foreground bg-card border border-border rounded-xl">
              No clients found.
            </div>
          ) : (
            paginatedClients.map((client) => (
              <Card
                key={client.id}
                onClick={() => setSelectedClientForDetails(client)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelectedClientForDetails(client)
                  }
                }}
                className="bg-card border-border hover:border-foreground/25 hover:bg-muted/50 transition-all duration-200 cursor-pointer group p-3.5 sm:p-4 py-3.5 sm:py-4 gap-2.5 h-auto min-h-0"
              >
                {/* Top row: CLI number left, Active/Inactive badge right */}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-muted-foreground bg-secondary/60 border border-border/50 px-2.5 py-0.5 rounded-md">
                    {client.client_id_display}
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      client.status === 'Active'
                        ? 'border-foreground/30 text-foreground bg-accent/30 shrink-0 font-medium text-[11px] px-2 py-0'
                        : 'border-muted-foreground/30 text-muted-foreground shrink-0 font-medium text-[11px] px-2 py-0'
                    }
                  >
                    {client.status}
                  </Badge>
                </div>

                {/* Client Name */}
                <h3 className="font-bold text-base sm:text-lg text-foreground group-hover:text-primary transition-colors line-clamp-1 leading-snug">
                  {client.name}
                </h3>

                {/* Bottom row: location left, edit pencil icon right */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5 truncate min-w-0">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{client.location}</span>
                  </div>

                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleOpenEdit(client)
                      }}
                      className="h-7 w-7 glass text-muted-foreground hover:text-foreground shrink-0 rounded-md -mr-1"
                      title="Edit Client"
                      aria-label="Edit Client"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      <Pagination
        total={filteredClients.length}
        page={page}
        pageSize={pageSize}
        defaultPageSize={12}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        itemLabel="clients"
      />

      {/* Client Modal */}
      {isModalOpen && (
        <ClientModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSuccess={handleSuccess}
          clientToEdit={clientToEdit}
        />
      )}

      {/* Client Details Modal */}
      {selectedClientForDetails && (
        <ClientDetailsModal
          client={selectedClientForDetails}
          isOpen={!!selectedClientForDetails}
          onClose={() => setSelectedClientForDetails(null)}
          canManage={canManage}
          canViewContact={canViewContact}
          onEditClient={handleOpenEdit}
        />
      )}
    </div>
  )
}
