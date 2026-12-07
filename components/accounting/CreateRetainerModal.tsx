'use client'

import { useState, useEffect, useMemo } from 'react'
import { X } from 'lucide-react'
import { RetainerContract, MilestoneConfig } from '@/types/accounting'
import { createRetainerContractAction, updateRetainerContractAction } from '@/lib/actions/accounting'
import { DynamicMilestoneStructureBuilder } from './DynamicMilestoneStructureBuilder'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'

export const RETAINER_SERVICES = [
  'Hosting & Website Maintaince',
  'Software Development',
  'Digital Marketing',
  'SEO Services',
  'General Service',
  'Social Media Marketing',
  'Google Ads / PPC',
  'Meta Ads Management',
  'Consulting',
] as const

interface CreateRetainerModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  existingClients?: { id: string; name: string }[]
  contractToEdit?: RetainerContract | null
}

export function CreateRetainerModal({
  isOpen,
  onClose,
  onSuccess,
  existingClients = [],
  contractToEdit,
}: CreateRetainerModalProps) {
  const [contractName, setContractName] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')
  const [service, setService] = useState('')
  const [monthlyPrice, setMonthlyPrice] = useState('')
  const [startDate, setStartDate] = useState(() => getTodayIST())
  const [dynamicStructure, setDynamicStructure] = useState<MilestoneConfig[]>([
    { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
    { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
  ])
  const [loading, setLoading] = useState(false)

  const defaultClients = useMemo(() => {
    return existingClients
  }, [existingClients])

  const clientOptions = useMemo(() => {
    return [
      ...defaultClients.map((c) => ({ value: c.name, label: c.name })),
      { value: '__CUSTOM__', label: '+ Other (Type custom client)' },
    ]
  }, [defaultClients])

  const serviceOptions = useMemo(() => {
    return RETAINER_SERVICES.map((s) => ({ value: s, label: s }))
  }, [])

  useEffect(() => {
    if (isOpen) {
      if (contractToEdit) {
        setContractName(contractToEdit.contract_name || '')
        const cName = contractToEdit.client_name || ''
        setClientName(cName)
        setClientId(contractToEdit.client_id || null)
        const matched = defaultClients.some((c) => c.name.toLowerCase() === cName.toLowerCase())
        setIsCustomClient(!matched && !!cName)
        setCustomClientInput(!matched ? cName : '')
        setService(contractToEdit.service || '')
        setMonthlyPrice(contractToEdit.monthly_price ? String(contractToEdit.monthly_price) : '')
        setStartDate(contractToEdit.start_date || getTodayIST())
        if (contractToEdit.payment_structure && contractToEdit.payment_structure.length > 0) {
          setDynamicStructure(contractToEdit.payment_structure)
        } else {
          setDynamicStructure([
            { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
            { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
          ])
        }
      } else {
        setContractName('')
        setClientName('')
        setClientId(null)
        setIsCustomClient(false)
        setCustomClientInput('')
        setService('')
        setMonthlyPrice('')
        setStartDate(getTodayIST())
        setDynamicStructure([
          { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
          { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
        ])
      }
    }
  }, [isOpen, contractToEdit, defaultClients])

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!contractName.trim()) {
      toast.error('Please enter contract name.')
      return
    }

    const finalClient = isCustomClient ? customClientInput.trim() : clientName.trim()
    if (!finalClient) {
      toast.error('Please select or enter client name.')
      return
    }

    if (!service.trim()) {
      toast.error('Please select a service.')
      return
    }

    const price = parseFloat(monthlyPrice)
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid monthly price.')
      return
    }

    if (!dynamicStructure || dynamicStructure.length === 0) {
      toast.error('Please define at least one payment milestone.')
      return
    }

    const hasEmptyName = dynamicStructure.some((m) => !m.name.trim())
    if (hasEmptyName) {
      toast.error('All milestones must have a valid label.')
      return
    }

    setLoading(true)

    try {
      if (contractToEdit) {
        const res = await updateRetainerContractAction({
          id: contractToEdit.id,
          contract_name: contractName.trim(),
          client_name: finalClient,
          client_id: clientId || undefined,
          service: service.trim(),
          monthly_price: price,
          start_date: startDate,
          payment_structure: dynamicStructure,
        })

        if (res.success) {
          toast.success('Retainer contract updated successfully!')
          onSuccess()
          onClose()
        } else {
          toast.error(res.error || 'Failed to update retainer contract.')
        }
      } else {
        const res = await createRetainerContractAction({
          contract_name: contractName.trim(),
          client_name: finalClient,
          client_id: clientId || undefined,
          service: service.trim(),
          monthly_price: price,
          start_date: startDate,
          status: 'Active',
          payment_structure: dynamicStructure,
        })

        if (res.success) {
          toast.success('Retainer contract created successfully!')
          onSuccess()
          onClose()
        } else {
          toast.error(res.error || 'Failed to create retainer contract.')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-[620px] max-h-[92vh] overflow-y-auto bg-card border border-border text-card-foreground rounded-md shadow-2xl p-6 sm:p-7 relative animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4">
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            {contractToEdit ? 'Manage Recurring Income Contract' : 'Create Recurring Income'}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            className="rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Contract Name */}
          <div className="space-y-1.5">
            <Label className="block text-sm font-medium">
              Contract Name <span className="text-destructive">*</span>
            </Label>
            <Input
              type="text"
              placeholder="e.g. Monthly SEO Retainer"
              value={contractName}
              onChange={(e) => setContractName(e.target.value)}
              className="text-sm rounded-md bg-background border-border dark:border-input dark:bg-input/30"
              required
            />
          </div>

          {/* Client Dropdown */}
          <div className="space-y-1.5">
            <Label className="block text-sm font-medium">
              Client <span className="text-destructive">*</span>
            </Label>
            <Dropdown
              value={isCustomClient ? '__CUSTOM__' : clientName}
              onChange={(val) => {
                if (val === '__CUSTOM__') {
                  setIsCustomClient(true)
                  setClientId(null)
                } else {
                  setIsCustomClient(false)
                  setClientName(val)
                  const found = defaultClients.find((c) => c.name === val)
                  setClientId(found?.id && !found.id.startsWith('c') ? found.id : null)
                }
              }}
              options={clientOptions}
              placeholder="Select client..."
              buttonClassName="w-full h-10 text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-md"
            />
            {isCustomClient && (
              <Input
                type="text"
                placeholder="Type custom client name..."
                value={customClientInput}
                onChange={(e) => {
                  setCustomClientInput(e.target.value)
                  setClientName(e.target.value)
                }}
                className="mt-1.5 text-xs h-8 rounded-md bg-background border-border dark:border-input dark:bg-input/30"
                autoFocus
              />
            )}
          </div>

          {/* Service Dropdown */}
          <div className="space-y-1.5">
            <Label className="block text-sm font-medium">
              Service <span className="text-destructive">*</span>
            </Label>
            <Dropdown
              value={service}
              onChange={setService}
              options={serviceOptions}
              placeholder="Select service..."
              buttonClassName="w-full h-10 text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-md"
            />
          </div>

          {/* Monthly Price and Start Date */}
          <div className="grid grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="block text-sm font-medium">
                Monthly Price <span className="text-destructive">*</span>
              </Label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-muted-foreground font-medium text-sm select-none">
                  ₹
                </span>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  className="pl-8 font-mono text-sm rounded-md bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="block text-sm font-medium">
                Start Date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={startDate}
                onChange={(d) => setStartDate(d || getTodayIST())}
                displayFormat="DD MMM YYYY"
                className="w-full h-10 text-sm rounded-md bg-background border-border dark:border-input dark:bg-input/30"
              />
            </div>
          </div>

          {/* Dynamic Payment Milestone Structure */}
          <div>
            <DynamicMilestoneStructureBuilder
              structure={dynamicStructure}
              onChange={setDynamicStructure}
              monthlyPrice={parseFloat(monthlyPrice) || 0}
            />
          </div>

          {/* Footer - CENTERED SQUARE BUTTONS, NO COLOR HOVER SHIFT */}
          <div className="flex items-center justify-center gap-3 pt-4 border-t border-border mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="rounded-md px-5 py-2 text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              isLoading={loading}
              className="rounded-md px-6 py-2 text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 border border-zinc-900 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:border-white shadow-sm cursor-pointer transition-all"
            >
              {contractToEdit ? 'Save Changes' : 'Create Recurring Income'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
