'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { Client, ClientStatus, Project } from '@/types/project-management'
import { getClientProjectsAction } from '@/lib/actions/projects'
import { updateClientAction } from '@/lib/actions/clients'
import {
  validateClientPhoneNumber,
  sanitizePhoneInput,
  getPhoneDigitBadge,
} from '@/lib/validations/client'
import { toast } from 'sonner'
import {
  Building2,
  MapPin,
  Calendar,
  ExternalLink,
  FolderKanban,
  Search,
  Loader2,
  AlertTriangle,
  User,
  Users,
  Phone,
  Mail,
  MessageSquare,
  Edit2,
  X,
} from 'lucide-react'
import dayjs from 'dayjs'
import { cn } from '@/lib/utils'

export interface ClientDetailsModalProps {
  client: Client | null
  isOpen: boolean
  onClose: () => void
  canManage?: boolean
  canViewContact?: boolean
  initialEditMode?: boolean
  onEditClient?: (client: Client) => void
  onClientUpdated?: (client: Client) => void
}

export function ClientDetailsModal({
  client,
  isOpen,
  onClose,
  canManage = false,
  canViewContact = false,
  initialEditMode = false,
  onClientUpdated,
}: ClientDetailsModalProps) {
  const [currentClient, setCurrentClient] = useState<Client | null>(client)
  const [isEditing, setIsEditing] = useState(initialEditMode)

  // Edit form state
  const [name, setName] = useState(client?.name || '')
  const [location, setLocation] = useState(client?.location || '')
  const [contactNumber, setContactNumber] = useState(client?.contact_number || '')
  const [whatsappNumber, setWhatsappNumber] = useState(client?.whatsapp_number || '')
  const [email, setEmail] = useState(client?.email || '')
  const [status, setStatus] = useState<ClientStatus>(client?.status || 'Active')
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Projects state
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  // Sync state when client or isOpen changes
  useEffect(() => {
    setCurrentClient(client)
    if (client) {
      setName(client.name || '')
      setLocation(client.location || '')
      setContactNumber(client.contact_number || '')
      setWhatsappNumber(client.whatsapp_number || '')
      setEmail(client.email || '')
      setStatus(client.status || 'Active')
    }
    setEditError(null)
    setIsEditing(initialEditMode)
  }, [client, isOpen, initialEditMode])

  useEffect(() => {
    if (isOpen && currentClient?.id) {
      setLoading(true)
      setError(null)
      setSearchQuery('')

      getClientProjectsAction(currentClient.id)
        .then((res) => {
          if (res.success) {
            setProjects(res.data)
          } else {
            setError(res.error || 'Failed to load projects')
          }
        })
        .catch((err) => {
          setError(err.message || 'An unexpected error occurred')
        })
        .finally(() => {
          setLoading(false)
        })
    } else {
      setProjects([])
      setError(null)
      setSearchQuery('')
    }
  }, [isOpen, currentClient?.id])

  const resetForm = () => {
    if (currentClient) {
      setName(currentClient.name || '')
      setLocation(currentClient.location || '')
      setContactNumber(currentClient.contact_number || '')
      setWhatsappNumber(currentClient.whatsapp_number || '')
      setEmail(currentClient.email || '')
      setStatus(currentClient.status || 'Active')
    }
    setEditError(null)
  }

  const handleStartEdit = () => {
    resetForm()
    setIsEditing(true)
  }

  const handleCancelEdit = () => {
    resetForm()
    setIsEditing(false)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentClient) return
    setEditError(null)

    const trimmedName = name.trim()
    const trimmedLocation = location.trim()

    if (!trimmedName) {
      toast.error('Client Name is required.')
      return
    }

    if (!trimmedLocation) {
      toast.error('Location is required.')
      return
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Please enter a valid email address.')
      return
    }

    const contactVal = validateClientPhoneNumber(contactNumber, 'Contact number')
    if (!contactVal.valid) {
      toast.error(contactVal.message!)
      return
    }

    const whatsappVal = validateClientPhoneNumber(whatsappNumber, 'WhatsApp number')
    if (!whatsappVal.valid) {
      toast.error(whatsappVal.message!)
      return
    }

    setSaving(true)

    try {
      const res = await updateClientAction({
        id: currentClient.id,
        name: trimmedName,
        location: trimmedLocation,
        contact_number: contactNumber.trim() || null,
        whatsapp_number: whatsappNumber.trim() || null,
        email: email.trim() || null,
        status,
      })

      if (!res.success) {
        setEditError(res.error || 'Failed to update client.')
        toast.error(res.error || 'Failed to update client.')
      } else {
        const updated: Client = {
          ...currentClient,
          name: trimmedName,
          location: trimmedLocation,
          contact_number: contactNumber.trim() || null,
          whatsapp_number: whatsappNumber.trim() || null,
          email: email.trim() || null,
          status,
        }
        setCurrentClient(updated)
        setIsEditing(false)
        toast.success('Client updated successfully.')
        onClientUpdated?.(updated)
      }
    } catch (err: any) {
      setEditError(err.message || 'An unexpected error occurred.')
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setSaving(false)
    }
  }

  const filteredProjects = projects.filter((p) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      p.name?.toLowerCase().includes(q) ||
      p.project_id_display?.toLowerCase().includes(q) ||
      p.status?.toLowerCase().includes(q) ||
      p.department?.toLowerCase().includes(q)
    )
  })

  const getStatusBadge = (statusVal: string) => {
    switch (statusVal) {
      case 'IN_PROGRESS':
        return (
          <Badge
            variant="outline"
            className="border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium text-[11px]"
          >
            Active
          </Badge>
        )
      case 'PLANNING':
        return (
          <Badge
            variant="outline"
            className="border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-400 font-medium text-[11px]"
          >
            Planning
          </Badge>
        )
      case 'COMPLETED':
        return (
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium text-[11px]"
          >
            Completed
          </Badge>
        )
      case 'ON_HOLD':
        return (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium text-[11px]"
          >
            On Hold
          </Badge>
        )
      case 'CANCELLED':
        return (
          <Badge
            variant="outline"
            className="border-destructive/30 bg-destructive/10 text-destructive font-medium text-[11px]"
          >
            Cancelled
          </Badge>
        )
      default:
        return (
          <Badge
            variant="outline"
            className="border-border bg-muted/40 text-muted-foreground text-[11px]"
          >
            {statusVal}
          </Badge>
        )
    }
  }

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'URGENT':
        return (
          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
            Urgent
          </span>
        )
      case 'HIGH':
        return (
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
            High
          </span>
        )
      case 'MEDIUM':
        return (
          <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
            Medium
          </span>
        )
      case 'LOW':
        return (
          <span className="text-[11px] font-medium text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded border border-border">
            Low
          </span>
        )
      default:
        return null
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setIsEditing(false)
          resetForm()
          onClose()
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-2xl sm:max-w-3xl w-full bg-card border-border text-foreground p-5 sm:p-6 max-h-[88vh] flex flex-col"
      >
        {/* Header */}
        <DialogHeader className="pb-3 border-b border-border/70 shrink-0 bg-transparent pr-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <Building2 className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-xl font-bold text-foreground leading-tight flex items-center gap-2 flex-wrap">
                  {isEditing ? (
                    <>
                      <span>Edit Client</span>
                      <span className="font-mono text-xs font-medium text-muted-foreground bg-secondary/70 border border-border px-2 py-0.5 rounded shrink-0">
                        {currentClient?.client_id_display}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="truncate">{currentClient?.name}</span>
                      <span className="font-mono text-xs font-medium text-muted-foreground bg-secondary/70 border border-border px-2 py-0.5 rounded shrink-0">
                        {currentClient?.client_id_display}
                      </span>
                    </>
                  )}
                </DialogTitle>

                {!isEditing && (
                  <div className="flex items-center gap-x-2.5 gap-y-1 mt-1.5 flex-wrap text-xs text-muted-foreground">
                    {currentClient?.location && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{currentClient.location}</span>
                      </span>
                    )}
                    {currentClient?.status && (
                      <Badge
                        variant="outline"
                        className={
                          currentClient.status === 'Active'
                            ? 'border-emerald-500/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 text-[10px] py-0'
                            : 'border-muted-foreground/30 text-muted-foreground text-[10px] py-0'
                        }
                      >
                        {currentClient.status}
                      </Badge>
                    )}
                    {!loading && (
                      <span className="text-foreground font-medium whitespace-nowrap">
                        {projects.length} {projects.length === 1 ? 'Project' : 'Projects'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Actions group: Edit button & Close (X) icon horizontally aligned */}
            <div className="flex items-center gap-2 shrink-0">
              {!isEditing && canManage && currentClient && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleStartEdit}
                  className="shrink-0 h-8 text-xs gap-1.5 border-border hover:bg-accent cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </Button>
              )}

              <DialogClose
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={onClose}
                    className="flex items-center justify-center h-8 w-8 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 backdrop-blur-sm transition-all cursor-pointer shrink-0"
                    size="icon"
                    aria-label="Close dialog"
                  />
                }
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </DialogClose>
            </div>
          </div>
        </DialogHeader>

        {/* Modal Body: Either Edit Form OR View Details + Linked Projects */}
        {isEditing ? (
          <form id="edit-client-form" onSubmit={handleSave} className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
            <div className="space-y-1.5">
              <Label htmlFor="client-name" className="text-sm font-medium">
                Client Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="client-name"
                placeholder="e.g. Acme Corporation"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-secondary/40 border-border"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="client-location" className="text-sm font-medium">
                Location <span className="text-destructive">*</span>
              </Label>
              <Input
                id="client-location"
                placeholder="e.g. Mumbai, Maharashtra"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="bg-secondary/40 border-border"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="client-phone" className="text-sm font-medium">
                    Contact Number
                  </Label>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    {getPhoneDigitBadge(contactNumber)}
                  </span>
                </div>
                <Input
                  id="client-phone"
                  type="tel"
                  placeholder="+91 1234567891 or 1234567891"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(sanitizePhoneInput(e.target.value))}
                  onPaste={(e) => {
                    e.preventDefault()
                    const pasted = e.clipboardData.getData('text')
                    setContactNumber(sanitizePhoneInput(pasted))
                  }}
                  className="bg-secondary/40 border-border"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="client-whatsapp" className="text-sm font-medium">
                    WhatsApp Number
                  </Label>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    {getPhoneDigitBadge(whatsappNumber)}
                  </span>
                </div>
                <Input
                  id="client-whatsapp"
                  type="tel"
                  placeholder="+91 1234567891 or 1234567891"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(sanitizePhoneInput(e.target.value))}
                  onPaste={(e) => {
                    e.preventDefault()
                    const pasted = e.clipboardData.getData('text')
                    setWhatsappNumber(sanitizePhoneInput(pasted))
                  }}
                  className="bg-secondary/40 border-border"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="client-email" className="text-sm font-medium">
                  Email
                </Label>
                <Input
                  id="client-email"
                  type="email"
                  placeholder="contact@client.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-secondary/40 border-border"
                />
              </div>

              <Dropdown
                id="client-status"
                label="Status"
                value={status}
                onChange={(val) => setStatus(val as ClientStatus)}
                options={[
                  { value: 'Active', label: 'Active' },
                  { value: 'Inactive', label: 'Inactive' },
                ]}
                buttonClassName="bg-secondary/40 border-border w-full"
              />
            </div>
          </form>
        ) : (
          <>
            {/* Client Information Grid */}
            <div className="pt-3 pb-2 shrink-0">
              <div className="p-3 sm:p-3.5 rounded-lg bg-secondary/20 border border-border/60 grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
                {/* Location */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-secondary/80 border border-border/50 flex items-center justify-center shrink-0 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase font-semibold text-muted-foreground/70">Location</div>
                    <div className="text-foreground font-medium truncate">{currentClient?.location || '—'}</div>
                  </div>
                </div>

                {/* Created Date */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-secondary/80 border border-border/50 flex items-center justify-center shrink-0 text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase font-semibold text-muted-foreground/70">Registered</div>
                    <div className="text-foreground font-medium truncate">
                      {currentClient?.created_at ? dayjs(currentClient.created_at).format('DD MMM YYYY') : '—'}
                    </div>
                  </div>
                </div>

                {/* Contact Phone */}
                {canViewContact && (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-md bg-secondary/80 border border-border/50 flex items-center justify-center shrink-0 text-muted-foreground">
                      <Phone className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-semibold text-muted-foreground/70">Contact Number</div>
                      {currentClient?.contact_number ? (
                        <a
                          href={`tel:${currentClient.contact_number}`}
                          className="text-foreground hover:text-primary font-medium truncate block transition-colors"
                        >
                          {currentClient.contact_number}
                        </a>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </div>
                  </div>
                )}

                {/* WhatsApp */}
                {canViewContact && (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-md bg-secondary/80 border border-border/50 flex items-center justify-center shrink-0 text-muted-foreground">
                      <MessageSquare className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-semibold text-muted-foreground/70">WhatsApp</div>
                      {currentClient?.whatsapp_number ? (
                        <a
                          href={`https://wa.me/${currentClient.whatsapp_number.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-foreground hover:text-primary font-medium truncate block transition-colors"
                        >
                          {currentClient.whatsapp_number}
                        </a>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Email */}
                {canViewContact && (
                  <div className="flex items-center gap-2.5 min-w-0 col-span-2 md:col-span-1">
                    <div className="h-7 w-7 rounded-md bg-secondary/80 border border-border/50 flex items-center justify-center shrink-0 text-muted-foreground">
                      <Mail className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-semibold text-muted-foreground/70">Email</div>
                      {currentClient?.email ? (
                        <a
                          href={`mailto:${currentClient.email}`}
                          className="text-foreground hover:text-primary font-medium truncate block transition-colors"
                          title={currentClient.email}
                        >
                          {currentClient.email}
                        </a>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Projects Section Header & Search */}
            <div className="pt-2 pb-1 shrink-0 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">Linked Projects</h4>
                {!loading && (
                  <span className="text-xs text-muted-foreground font-mono bg-secondary/80 border border-border/60 px-2 py-0.5 rounded-full">
                    {projects.length}
                  </span>
                )}
              </div>

              {!loading && projects.length > 2 && (
                <div className="relative w-48 sm:w-64">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Filter projects..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 h-8 text-xs bg-input border-border"
                  />
                </div>
              )}
            </div>

            {/* Content Area: Projects */}
            <div className="flex-1 overflow-y-auto py-2 space-y-3 pr-1">
              {/* Loading state */}
              {loading && (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />
                  <p className="text-xs">Loading projects for {currentClient?.name}...</p>
                </div>
              )}

              {/* Error state */}
              {!loading && error && (
                <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Empty state: No projects for client */}
              {!loading && !error && projects.length === 0 && (
                <div className="py-10 text-center flex flex-col items-center justify-center gap-3 bg-muted/20 border border-dashed border-border rounded-xl p-6">
                  <div className="h-10 w-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                    <FolderKanban className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-semibold text-foreground text-sm">No Projects Found</h4>
                    <p className="text-xs text-muted-foreground max-w-sm">
                      There are currently no active or historical projects linked to{' '}
                      <span className="text-foreground font-medium">{currentClient?.name}</span>.
                    </p>
                  </div>
                  <Link href="/projects" onClick={onClose} className="mt-1">
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                      <FolderKanban className="h-3.5 w-3.5" />
                      <span>Go to Projects Board</span>
                    </Button>
                  </Link>
                </div>
              )}

              {/* Filtered empty state */}
              {!loading && !error && projects.length > 0 && filteredProjects.length === 0 && (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No projects match &quot;{searchQuery}&quot;.
                </div>
              )}

              {/* Projects List */}
              {!loading &&
                !error &&
                filteredProjects.map((p) => {
                  const taskSummary = p.task_summary || { total: 0, done: 0 }
                  const progress = Math.max(0, Math.min(100, p.progress || 0))
                  const isOverdue = p.is_overdue && p.status !== 'COMPLETED' && p.status !== 'CANCELLED'

                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl border border-border/80 bg-secondary/20 hover:bg-secondary/40 hover:border-border transition-all duration-150 flex flex-col gap-2.5 group relative shadow-2xs"
                    >
                      {/* Top Header Row */}
                      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <span className="font-mono text-[11px] sm:text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-1.5 sm:px-2 py-0.5 rounded">
                              {p.project_id_display}
                            </span>
                            {getStatusBadge(p.status)}
                            {getPriorityBadge(p.priority)}
                            {p.department && (
                              <span className="hidden sm:inline-flex text-[11px] text-muted-foreground bg-muted/50 px-2 py-0.5 rounded border border-border/60">
                                {p.department}
                              </span>
                            )}
                            {isOverdue && (
                              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-500/10 px-1.5 sm:px-2 py-0.5 rounded border border-rose-500/20">
                                Overdue
                              </span>
                            )}
                          </div>

                          {/* Project Name */}
                          <Link
                            href={`/projects/${p.id}`}
                            onClick={onClose}
                            className="font-bold text-sm sm:text-base text-foreground hover:text-primary transition-colors block mt-1 leading-snug truncate"
                          >
                            {p.name}
                          </Link>
                        </div>

                        {/* Open Project CTA Button */}
                        <Link
                          href={`/projects/${p.id}`}
                          onClick={onClose}
                          className="shrink-0"
                        >
                          <Button
                            size="sm"
                            className="bg-primary text-primary-foreground hover:bg-primary/90 h-7 px-2.5 text-xs gap-1.5 shadow-xs transition-transform active:scale-95"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3 w-3" />
                          </Button>
                        </Link>
                      </div>

                      {/* Objective / Description if present */}
                      {(p.objective || p.description) && (
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {p.objective || p.description}
                        </p>
                      )}

                      {/* Bottom Meta & Progress Row */}
                      <div className="pt-2 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted-foreground">
                        <div className="flex items-center gap-3 flex-wrap">
                          {/* Dates */}
                          {(p.deadline || p.start_date) && (
                            <span className={cn('flex items-center gap-1', isOverdue && 'text-rose-700 dark:text-rose-400 font-medium')}>
                              <Calendar className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {p.start_date ? dayjs(p.start_date).format('DD MMM YYYY') : 'Start'}
                                {' → '}
                                {p.deadline ? dayjs(p.deadline).format('DD MMM YYYY') : 'No deadline'}
                              </span>
                            </span>
                          )}

                          {/* Project Manager */}
                          {p.project_manager_name && (
                            <span className="flex items-center gap-1">
                              <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span>{p.project_manager_name}</span>
                            </span>
                          )}

                          {/* Team count */}
                          {(p.members?.length ?? 0) > 0 && (
                            <span className="flex items-center gap-1">
                              <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span>{p.members?.length} members</span>
                            </span>
                          )}
                        </div>

                        {/* Progress Bar & Tasks */}
                        <div className="flex items-center gap-2 sm:justify-end w-full sm:w-auto sm:min-w-[150px]">
                          <div className="flex-1 sm:flex-initial sm:w-20 bg-muted/60 rounded-full h-1.5 overflow-hidden border border-border/50">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all duration-300',
                                progress === 100
                              ? 'bg-emerald-500'
                              : isOverdue
                              ? 'bg-rose-500'
                              : 'bg-primary'
                          )}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-foreground whitespace-nowrap">
                        {progress}%
                      </span>
                      <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                        ({taskSummary.done}/{taskSummary.total})
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
        </div>
        </>
        )}

        {/* Footer */}
        <DialogFooter className="pt-3 border-t border-border/70 flex flex-row items-center justify-between sm:justify-between shrink-0">
          {isEditing ? (
            <div className="flex flex-row items-center justify-end gap-3 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancelEdit}
                disabled={saving}
                className="text-xs min-w-[80px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="edit-client-form"
                onClick={handleSave}
                disabled={saving}
                size="sm"
                className="text-xs min-w-[110px] bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 w-full pb-[env(safe-area-inset-bottom)]">
              <Link href="/projects" onClick={onClose}>
                <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground gap-1.5 h-9 px-2.5">
                  <FolderKanban className="h-3.5 w-3.5" />
                  <span>All Projects</span>
                </Button>
              </Link>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                className="text-xs min-w-[88px] h-9"
              >
                Close
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
