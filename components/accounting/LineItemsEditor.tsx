'use client'

import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import {
  calculateLineItemTaxes,
  calculateDocumentTotals,
  type GSTLineCalculationInput,
} from '@/lib/utils/gst-calculator'
import type { SupplyType } from '@/types/accounting'

export interface EditableLineItemBase extends GSTLineCalculationInput {
  id: string
  description: string
  hsn_sac: string
  quantity: number
  unit: string
  rate: number
  discount_rate: number
  gst_rate: number
}

interface LineItemsEditorProps<T extends EditableLineItemBase> {
  items: T[]
  supplyType: SupplyType
  reverseCharge?: boolean
  onAdd: () => void
  onUpdate: (index: number, patch: Partial<T>) => void
  onRemove: (index: number) => void
  gstOptions: Array<{ value: string; label: string }>
  unitOptions: Array<{ value: string; label: string }>
  totals: ReturnType<typeof calculateDocumentTotals>
}

const NUMBER_INPUT_CLASS =
  'h-8 px-2 text-xs rounded-md text-right tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'

/**
 * Shared responsive line-item editor (desktop table + mobile cards) and GST totals summary.
 */
export function LineItemsEditor<T extends EditableLineItemBase>({
  items,
  supplyType,
  reverseCharge = false,
  onAdd,
  onUpdate,
  onRemove,
  gstOptions,
  unitOptions,
  totals,
}: LineItemsEditorProps<T>) {
  const gstAmount =
    supplyType === 'INTRA_STATE'
      ? totals.cgst_amount + totals.sgst_amount
      : totals.igst_amount

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Line Items
          </Label>
          <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold bg-muted text-muted-foreground border border-border">
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAdd}
          className="h-8 text-xs font-semibold gap-1.5 rounded-lg border-primary/30 text-primary hover:bg-primary/10"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Line Item
        </Button>
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block border border-border/80 rounded-xl overflow-auto max-h-[40dvh] bg-muted/10">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sticky top-0 z-10">
            <tr>
              <th className="py-2.5 px-3 min-w-[210px]">Description</th>
              <th className="py-2.5 px-2 w-24">HSN/SAC</th>
              <th className="py-2.5 px-2 w-20 text-right">Qty</th>
              <th className="py-2.5 px-2 w-28">Unit</th>
              <th className="py-2.5 px-2 w-28 text-right">Rate (₹)</th>
              <th className="py-2.5 px-2 w-20 text-right">Disc %</th>
              <th className="py-2.5 px-2 w-28">GST %</th>
              <th className="py-2.5 px-3 w-28 text-right">Total (₹)</th>
              <th className="py-2.5 px-2 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {items.map((item, idx) => {
              const lineTax = calculateLineItemTaxes(item, supplyType, reverseCharge)
              return (
                <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                  <td className="p-2 min-w-[210px]">
                    <Input
                      type="text"
                      placeholder="Description..."
                      value={item.description}
                      onChange={(e) => onUpdate(idx, { description: e.target.value } as Partial<T>)}
                      className="h-8 px-2 text-xs rounded-md"
                      required
                    />
                  </td>
                  <td className="p-2 w-24">
                    <Input
                      type="text"
                      placeholder="998314"
                      value={item.hsn_sac}
                      onChange={(e) => onUpdate(idx, { hsn_sac: e.target.value } as Partial<T>)}
                      className="h-8 px-2 text-xs rounded-md tabular-nums"
                    />
                  </td>
                  <td className="p-2 w-20">
                    <Input
                      type="number"
                      min="0.01"
                      step="any"
                      value={item.quantity}
                      onChange={(e) =>
                        onUpdate(idx, { quantity: parseFloat(e.target.value) || 1 } as Partial<T>)
                      }
                      className={NUMBER_INPUT_CLASS}
                      required
                    />
                  </td>
                  <td className="p-2 w-28">
                    <Dropdown
                      value={item.unit}
                      onChange={(val) => onUpdate(idx, { unit: val } as Partial<T>)}
                      options={unitOptions}
                      buttonClassName="h-8 px-2 text-xs rounded-md w-full justify-between"
                    />
                  </td>
                  <td className="p-2 w-28">
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={item.rate}
                      onChange={(e) =>
                        onUpdate(idx, { rate: parseFloat(e.target.value) || 0 } as Partial<T>)
                      }
                      className={`${NUMBER_INPUT_CLASS} font-medium`}
                      required
                    />
                  </td>
                  <td className="p-2 w-20">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={item.discount_rate}
                      onChange={(e) =>
                        onUpdate(idx, {
                          discount_rate: parseFloat(e.target.value) || 0,
                        } as Partial<T>)
                      }
                      className={NUMBER_INPUT_CLASS}
                    />
                  </td>
                  <td className="p-2 w-28">
                    <Dropdown
                      value={String(item.gst_rate)}
                      onChange={(val) =>
                        onUpdate(idx, { gst_rate: parseFloat(val) || 0 } as Partial<T>)
                      }
                      options={gstOptions}
                      buttonClassName="h-8 px-2 text-xs rounded-md w-full justify-between"
                    />
                  </td>
                  <td className="p-2 w-28 text-right font-semibold text-foreground tabular-nums whitespace-nowrap">
                    ₹{lineTax.line_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="p-2 w-10 text-center">
                    <button
                      type="button"
                      onClick={() => onRemove(idx)}
                      aria-label={`Remove line item ${idx + 1}`}
                      className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Line-Item Cards (< md) */}
      <div className="md:hidden space-y-3">
        {items.map((item, idx) => {
          const lineTax = calculateLineItemTaxes(item, supplyType, reverseCharge)
          return (
            <div
              key={item.id}
              className="rounded-xl border border-border/80 bg-muted/15 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary border border-primary/25">
                  Line #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(idx)}
                  aria-label={`Remove line item ${idx + 1}`}
                  className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Description</Label>
                <Input
                  type="text"
                  placeholder="Description..."
                  value={item.description}
                  onChange={(e) => onUpdate(idx, { description: e.target.value } as Partial<T>)}
                  className="h-9 px-2.5 text-xs rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">HSN/SAC</Label>
                  <Input
                    type="text"
                    placeholder="998314"
                    value={item.hsn_sac}
                    onChange={(e) => onUpdate(idx, { hsn_sac: e.target.value } as Partial<T>)}
                    className="h-8 px-2 text-xs rounded-md tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Qty</Label>
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    value={item.quantity}
                    onChange={(e) =>
                      onUpdate(idx, { quantity: parseFloat(e.target.value) || 1 } as Partial<T>)
                    }
                    className={NUMBER_INPUT_CLASS}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Unit</Label>
                  <Dropdown
                    value={item.unit}
                    onChange={(val) => onUpdate(idx, { unit: val } as Partial<T>)}
                    options={unitOptions}
                    buttonClassName="h-8 px-2 text-xs rounded-md w-full justify-between"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Rate (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={item.rate}
                    onChange={(e) =>
                      onUpdate(idx, { rate: parseFloat(e.target.value) || 0 } as Partial<T>)
                    }
                    className={`${NUMBER_INPUT_CLASS} font-medium`}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Disc %</Label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={item.discount_rate}
                    onChange={(e) =>
                      onUpdate(idx, {
                        discount_rate: parseFloat(e.target.value) || 0,
                      } as Partial<T>)
                    }
                    className={NUMBER_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">GST %</Label>
                  <Dropdown
                    value={String(item.gst_rate)}
                    onChange={(val) =>
                      onUpdate(idx, { gst_rate: parseFloat(val) || 0 } as Partial<T>)
                    }
                    options={gstOptions}
                    buttonClassName="h-8 px-2 text-xs rounded-md w-full justify-between"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                <span className="text-muted-foreground font-medium">Line Total</span>
                <span className="font-bold text-foreground tabular-nums">
                  ₹{lineTax.line_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Structured Tax & Grand Total Summary Card */}
      <div className="rounded-xl border border-border/70 bg-card/80 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold bg-muted text-foreground border border-border">
            {items.length} {items.length === 1 ? 'Line Item' : 'Line Items'}
          </span>
          <span className="inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold bg-primary/10 text-primary border border-primary/25">
            {supplyType === 'INTRA_STATE' ? 'Intra-State: CGST + SGST' : 'Inter-State: IGST'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:gap-6">
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-muted-foreground">Subtotal</p>
            <p className="text-sm font-semibold text-foreground tabular-nums">
              ₹{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              Taxable Value
              {totals.discount_total > 0 && (
                <span className="ml-1 text-primary">
                  (-₹{totals.discount_total.toLocaleString('en-IN', { minimumFractionDigits: 0 })})
                </span>
              )}
            </p>
            <p className="text-sm font-semibold text-foreground tabular-nums">
              ₹{totals.taxable_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              {supplyType === 'INTRA_STATE' ? 'CGST + SGST' : 'IGST'}
            </p>
            <p className="text-sm font-semibold text-foreground tabular-nums">
              ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="space-y-0.5 sm:text-right">
            <p className="text-[11px] font-medium text-muted-foreground">Grand Total</p>
            <p className="text-lg sm:text-xl font-bold text-primary tabular-nums">
              ₹{totals.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
