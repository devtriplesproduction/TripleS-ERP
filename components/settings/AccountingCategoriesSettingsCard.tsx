'use client'

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tags, Plus, X, ArrowDownLeft, ArrowUpRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  addAccountingCategoryAction,
  deleteAccountingCategoryAction,
  type AccountingCategorySettings,
} from '@/lib/actions/ledgerly-accounting'
import { cn } from '@/lib/utils'

interface AccountingCategoriesSettingsCardProps {
  initialCategories: AccountingCategorySettings
}

export function AccountingCategoriesSettingsCard({
  initialCategories,
}: AccountingCategoriesSettingsCardProps) {
  const [categories, setCategories] = useState<AccountingCategorySettings>(initialCategories)
  const [activeType, setActiveType] = useState<'expense' | 'income'>('expense')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [removingName, setRemovingName] = useState<string | null>(null)

  const currentList = categories[activeType] || []

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newCategoryName.trim()
    if (!trimmed) {
      toast.error('Please enter a category name')
      return
    }

    setIsSaving(true)
    try {
      const res = await addAccountingCategoryAction({ type: activeType, name: trimmed })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to add category')
        return
      }
      setCategories(res.data)
      setNewCategoryName('')
      toast.success(`Added "${trimmed}" to ${activeType === 'income' ? 'Income' : 'Expense'} categories`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (name: string) => {
    setRemovingName(name)
    try {
      const res = await deleteAccountingCategoryAction({ type: activeType, name })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to remove category')
        return
      }
      setCategories(res.data)
      toast.success(`Removed "${name}"`)
    } finally {
      setRemovingName(null)
    }
  }

  return (
    <Card size="sm" className="md:col-span-2 !bg-card border border-border rounded-xl shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-xl flex items-center gap-2">
              <Tags className="h-5 w-5 text-primary" />
              Accounting Category Dropdowns
            </CardTitle>
            <CardDescription className="mt-1">
              Create and manage the category dropdown options used in Income &amp; Expense entry forms.
            </CardDescription>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-muted/40 border border-border/60 gap-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveType('expense')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeType === 'expense'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-red-500" />
              Expenses ({categories.expense.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveType('income')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                activeType === 'income'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
              Income ({categories.income.length})
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <Input
            placeholder={
              activeType === 'expense'
                ? 'Add expense category (e.g. Light Bill, Office Rent)...'
                : 'Add income category (e.g. AMC Support, Audit Fee)...'
            }
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            disabled={isSaving}
            className="h-9 text-sm"
          />
          <Button type="submit" size="sm" disabled={isSaving} className="h-9 px-3.5 shrink-0">
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Add
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {currentList.map((name) => {
            const isRemoving = removingName === name
            return (
              <Badge
                key={name}
                variant="outline"
                className="pl-3 pr-1.5 py-1.5 rounded-lg text-xs font-medium bg-muted/30 border-border/70 flex items-center gap-1.5"
              >
                <span>{name}</span>
                <button
                  type="button"
                  disabled={isRemoving || currentList.length <= 1}
                  onClick={() => handleDelete(name)}
                  title={currentList.length <= 1 ? 'At least one category is required' : `Remove ${name}`}
                  className="p-0.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  {isRemoving ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                </button>
              </Badge>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
