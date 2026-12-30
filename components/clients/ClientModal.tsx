'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { Client, ClientStatus } from '@/types/project-management'
import { createClientAction, updateClientAction } from '@/lib/actions/clients'
import { validateClientPhoneNumber, sanitizePhoneInput, getPhoneDigitBadge } from '@/lib/validations/client'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

interface ClientModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (createdClient?: Client) => void
  clientToEdit?: Client | null
  overlayClassName?: string
  contentClassName?: string
}

export function ClientModal({
  isOpen,
  onClose,
  onSuccess,
  clientToEdit,
  overlayClassName,
  contentClassName,
}: ClientModalProps) {
  const isEditing = !!clientToEdit

  const [name, setName] = useState(clientToEdit?.name || '')
  const [location, setLocation] = useState(clientToEdit?.location || '')
  const [contactNumber, setContactNumber] = useState(clientToEdit?.contact_number || '')
  const [whatsappNumber, setWhatsappNumber] = useState(clientToEdit?.whatsapp_number || '')
  const [email, setEmail] = useState(clientToEdit?.email || '')
  const [status, setStatus] = useState<ClientStatus>(clientToEdit?.status || 'Active')

  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [contactError, setContactError] = useState(false)
  const [whatsappError, setWhatsappError] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setContactError(false)
    setWhatsappError(false)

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
      setContactError(true)
      toast.error(contactVal.message!)
      return
    }

    const whatsappVal = validateClientPhoneNumber(whatsappNumber, 'WhatsApp number')
    if (!whatsappVal.valid) {
      setWhatsappError(true)
      toast.error(whatsappVal.message!)
      return
    }

    setLoading(true)

    try {
      if (isEditing && clientToEdit) {
        const res = await updateClientAction({
          id: clientToEdit.id,
          name: trimmedName,
          location: trimmedLocation,
          contact_number: contactNumber.trim() || null,
          whatsapp_number: whatsappNumber.trim() || null,
          email: email.trim() || null,
          status,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to update client.')
          toast.error(res.error || 'Failed to update client.')
        } else {
          toast.success('Client updated successfully.')
          onSuccess()
          onClose()
        }
      } else {
        const res = await createClientAction({
          name: trimmedName,
          location: trimmedLocation,
          contact_number: contactNumber.trim() || null,
          whatsapp_number: whatsappNumber.trim() || null,
          email: email.trim() || null,
          status,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to create client.')
          toast.error(res.error || 'Failed to create client.')
        } else {
          toast.success('Client created successfully.')
          onSuccess(res.data)
          onClose()
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.')
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        overlayClassName={overlayClassName}
        className={`max-w-md sm:max-w-lg w-full max-h-[90dvh] flex flex-col overflow-hidden p-0 sm:p-0 gap-0 bg-card border-border text-foreground ${contentClassName || ''}`}
      >
        <DialogHeader className="static shrink-0 bg-card px-4 sm:px-6 pt-4 pb-3 pr-12 border-b border-border/60">
          <DialogTitle className="text-lg sm:text-xl font-bold">
            {isEditing ? 'Edit Client' : 'Create New Client'}
          </DialogTitle>
        </DialogHeader>

        <form id="client-modal-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3.5 sm:space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="client-name" className="text-sm font-medium">
              Client Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="client-name"
              placeholder="Client name"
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
              placeholder="City, State"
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
                placeholder="+91 9876543210"
                value={contactNumber}
                onChange={(e) => {
                  setContactError(false)
                  setContactNumber(sanitizePhoneInput(e.target.value))
                }}
                onPaste={(e) => {
                  e.preventDefault()
                  setContactError(false)
                  const pasted = e.clipboardData.getData('text')
                  setContactNumber(sanitizePhoneInput(pasted))
                }}
                className={`bg-secondary/40 border-border ${contactError ? 'border-destructive focus-visible:border-destructive' : ''}`}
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
                placeholder="+91 9876543210"
                value={whatsappNumber}
                onChange={(e) => {
                  setWhatsappError(false)
                  setWhatsappNumber(sanitizePhoneInput(e.target.value))
                }}
                onPaste={(e) => {
                  e.preventDefault()
                  setWhatsappError(false)
                  const pasted = e.clipboardData.getData('text')
                  setWhatsappNumber(sanitizePhoneInput(pasted))
                }}
                className={`bg-secondary/40 border-border ${whatsappError ? 'border-destructive focus-visible:border-destructive' : ''}`}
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

        <DialogFooter className="static shrink-0 mx-0 mb-0 px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/60 bg-muted/20 grid grid-cols-2 sm:flex sm:flex-row sm:items-center sm:justify-center gap-2.5 sm:gap-3 w-full">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={loading}
            className="w-full sm:w-auto sm:min-w-[100px] h-11 sm:h-9 rounded-xl sm:rounded-lg"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="client-modal-form"
            disabled={loading}
            className="w-full sm:w-auto sm:min-w-[120px] h-11 sm:h-9 rounded-xl sm:rounded-lg bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isEditing ? 'Save Changes' : 'Create Client'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
