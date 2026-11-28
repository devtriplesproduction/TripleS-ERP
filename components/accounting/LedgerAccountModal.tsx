'use client'

import { useState, useEffect } from 'react'
import {
  LedgerAccount,
  AccountType,
  ACCOUNT_TYPES,
  OpeningBalanceType,
  OPENING_BALANCE_TYPES,
  LedgerAccountStatus,
  LEDGER_ACCOUNT_STATUSES,
} from '@/types/accounting'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { createLedgerAccountAction, updateLedgerAccountAction } from '@/lib/actions/accounting'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'

interface LedgerAccountModalProps {
  isOpen: boolean
  onClose: () => void
  accountToEdit?: LedgerAccount | null
  existingAccounts?: LedgerAccount[]
  onSuccess: (account: LedgerAccount) => void
}

export function LedgerAccountModal({
  isOpen,
  onClose,
  accountToEdit,
  existingAccounts = [],
  onSuccess,
}: LedgerAccountModalProps) {
  const [accountCode, setAccountCode] = useState('')
  const [accountName, setAccountName] = useState('')
  const [accountType, setAccountType] = useState<AccountType>('Asset')
  const [parentAccountId, setParentAccountId] = useState<string>('none')
  const [description, setDescription] = useState('')
  const [openingBalance, setOpeningBalance] = useState('0')
  const [openingBalanceType, setOpeningBalanceType] = useState<OpeningBalanceType>('Debit')
  const [status, setStatus] = useState<LedgerAccountStatus>('Active')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (accountToEdit) {
      setAccountCode(accountToEdit.account_code)
      setAccountName(accountToEdit.account_name)
      setAccountType(accountToEdit.account_type)
      setParentAccountId(accountToEdit.parent_account_id || 'none')
      setDescription(accountToEdit.description || '')
      setOpeningBalance(accountToEdit.opening_balance.toString())
      setOpeningBalanceType(accountToEdit.opening_balance_type)
      setStatus(accountToEdit.status)
    } else {
      setAccountCode('')
      setAccountName('')
      setAccountType('Asset')
      setParentAccountId('none')
      setDescription('')
      setOpeningBalance('0')
      setOpeningBalanceType('Debit')
      setStatus('Active')
    }
  }, [accountToEdit, isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!accountCode.trim()) {
      toast.error('Account Code is required')
      return
    }
    if (!accountName.trim()) {
      toast.error('Account Name is required')
      return
    }

    const opBal = parseFloat(openingBalance)
    if (isNaN(opBal) || opBal < 0) {
      toast.error('Opening Balance must be a valid non-negative number')
      return
    }

    setIsSubmitting(true)
    try {
      if (accountToEdit) {
        const res = await updateLedgerAccountAction({
          id: accountToEdit.id,
          account_code: accountCode.trim(),
          account_name: accountName.trim(),
          account_type: accountType,
          parent_account_id: parentAccountId === 'none' ? null : parentAccountId,
          description: description.trim() || null,
          opening_balance: opBal,
          opening_balance_type: openingBalanceType,
          status,
        })

        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to update ledger account')
          return
        }

        toast.success('Ledger account updated successfully')
        onSuccess(res.data)
        onClose()
      } else {
        const res = await createLedgerAccountAction({
          account_code: accountCode.trim(),
          account_name: accountName.trim(),
          account_type: accountType,
          parent_account_id: parentAccountId === 'none' ? null : parentAccountId,
          description: description.trim() || null,
          opening_balance: opBal,
          opening_balance_type: openingBalanceType,
          status,
        })

        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to create ledger account')
          return
        }

        toast.success('Ledger account created successfully')
        onSuccess(res.data)
        onClose()
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Filter possible parent accounts (exclude self)
  const availableParents = existingAccounts.filter((a) => !accountToEdit || a.id !== accountToEdit.id)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg bg-card text-card-foreground border-border">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            {accountToEdit ? 'Edit Ledger Account' : 'New Chart of Accounts Entry'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="accountCode">Account Code *</Label>
              <Input
                id="accountCode"
                placeholder="e.g. 1040"
                value={accountCode}
                onChange={(e) => setAccountCode(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accountType">Account Classification *</Label>
              <Select
                value={accountType}
                onValueChange={(val) => {
                  if (val) {
                    setAccountType(val as AccountType)
                    // Default opening balance type based on classification
                    if (val === 'Asset' || val === 'Expense') {
                      setOpeningBalanceType('Debit')
                    } else {
                      setOpeningBalanceType('Credit')
                    }
                  }
                }}
                disabled={isSubmitting}
              >
                <SelectTrigger id="accountType">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="accountName">Account Name *</Label>
            <Input
              id="accountName"
              placeholder="e.g. Accounts Receivable - Direct Clients"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="parentAccount">Parent Account (Optional)</Label>
            <Select
              value={parentAccountId}
              onValueChange={(val) => setParentAccountId(val || 'none')}
              disabled={isSubmitting}
            >
              <SelectTrigger id="parentAccount">
                <SelectValue placeholder="None (Top Level)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None (Top Level)</SelectItem>
                {availableParents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.account_code} - {a.account_name} ({a.account_type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="openingBalance">Opening Balance (₹)</Label>
              <Input
                id="openingBalance"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                disabled={isSubmitting || !!accountToEdit}
              />
              {accountToEdit && (
                <p className="text-xs text-muted-foreground">Opening balance locked on existing accounts</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="openingBalanceType">Balance Nature</Label>
              <Select
                value={openingBalanceType}
                onValueChange={(val) => {
                  if (val) setOpeningBalanceType(val as OpeningBalanceType)
                }}
                disabled={isSubmitting || !!accountToEdit}
              >
                <SelectTrigger id="openingBalanceType">
                  <SelectValue placeholder="Select side" />
                </SelectTrigger>
                <SelectContent>
                  {OPENING_BALANCE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="status">Account Status</Label>
            <Select
              value={status}
              onValueChange={(val) => {
                if (val) setStatus(val as LedgerAccountStatus)
              }}
              disabled={isSubmitting}
            >
              <SelectTrigger id="status">
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent>
                {LEDGER_ACCOUNT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description & Accounting Notes</Label>
            <Textarea
              id="description"
              placeholder="Add details regarding what this account tracks..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              rows={2}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              disabled={isSubmitting}
            >
              {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {accountToEdit ? 'Save Changes' : 'Create Account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
