import { describe, it, expect } from 'vitest'
import {
  roundPaise,
  validateGSTIN,
  determineSupplyType,
  calculateLineItemTaxes,
  calculateDocumentTotals,
  numberToWordsINR,
} from '@/lib/utils/gst-calculator'

describe('GST Calculation Engine & Paise Reconciliation', () => {
  it('1. correctly determines Intra-state vs Inter-state supply', () => {
    // Company is in Delhi (07)
    expect(determineSupplyType('07-Delhi', '07-Delhi')).toBe('INTRA_STATE')
    expect(determineSupplyType('Delhi', 'Delhi')).toBe('INTRA_STATE')
    expect(determineSupplyType('27-Maharashtra', '07-Delhi')).toBe('INTER_STATE')
    expect(determineSupplyType('Karnataka', '07-Delhi')).toBe('INTER_STATE')
    expect(determineSupplyType('06-Haryana', '07-Delhi')).toBe('INTER_STATE')
  })

  it('2. validates 15-character Indian GSTINs correctly', () => {
    expect(validateGSTIN('07AAAAA0000A1Z5').isValid).toBe(true)
    expect(validateGSTIN('07AAAAA0000A1Z5').stateCode).toBe('07')
    expect(validateGSTIN('07AAAAA0000A1Z5').stateName).toBe('Delhi')

    expect(validateGSTIN('27AAPFU0939F1ZV').isValid).toBe(true)
    expect(validateGSTIN('27AAPFU0939F1ZV').stateCode).toBe('27')
    expect(validateGSTIN('27AAPFU0939F1ZV').stateName).toBe('Maharashtra')

    // Invalid GSTINs
    expect(validateGSTIN('INVALID_GSTIN').isValid).toBe(false)
    expect(validateGSTIN('99AAAAA0000A1Z5').isValid).toBe(false) // 99 is invalid state
    expect(validateGSTIN('').isValid).toBe(false)
  })

  it('3. calculates Intra-State supply with 18% GST (9% CGST + 9% SGST)', () => {
    const item = calculateLineItemTaxes(
      { quantity: 2, rate: 1000, gst_rate: 18 },
      'INTRA_STATE'
    )

    expect(item.gross_amount).toBe(2000.00)
    expect(item.discount_amount).toBe(0.00)
    expect(item.taxable_amount).toBe(2000.00)
    expect(item.cgst_rate).toBe(9.00)
    expect(item.cgst_amount).toBe(180.00)
    expect(item.sgst_rate).toBe(9.00)
    expect(item.sgst_amount).toBe(180.00)
    expect(item.igst_rate).toBe(0.00)
    expect(item.igst_amount).toBe(0.00)
    expect(item.total_tax).toBe(360.00)
    expect(item.line_total).toBe(2360.00)
  })

  it('4. calculates Inter-State supply with 18% GST (18% IGST)', () => {
    const item = calculateLineItemTaxes(
      { quantity: 1, rate: 50000, gst_rate: 18 },
      'INTER_STATE'
    )

    expect(item.gross_amount).toBe(50000.00)
    expect(item.taxable_amount).toBe(50000.00)
    expect(item.cgst_amount).toBe(0.00)
    expect(item.sgst_amount).toBe(0.00)
    expect(item.igst_rate).toBe(18.00)
    expect(item.igst_amount).toBe(9000.00)
    expect(item.total_tax).toBe(9000.00)
    expect(item.line_total).toBe(59000.00)
  })

  it('5. handles percentage and fixed discounts accurately', () => {
    // 10% discount on 10,000 with 18% GST intra-state
    const item1 = calculateLineItemTaxes(
      { quantity: 1, rate: 10000, discount_rate: 10, gst_rate: 18 },
      'INTRA_STATE'
    )
    expect(item1.gross_amount).toBe(10000.00)
    expect(item1.discount_amount).toBe(1000.00)
    expect(item1.taxable_amount).toBe(9000.00)
    expect(item1.cgst_amount).toBe(810.00)
    expect(item1.sgst_amount).toBe(810.00)
    expect(item1.line_total).toBe(10620.00)

    // Fixed 500 INR discount on 2,500 with 12% GST inter-state
    const item2 = calculateLineItemTaxes(
      { quantity: 1, rate: 2500, discount_amount: 500, gst_rate: 12 },
      'INTER_STATE'
    )
    expect(item2.gross_amount).toBe(2500.00)
    expect(item2.discount_amount).toBe(500.00)
    expect(item2.taxable_amount).toBe(2000.00)
    expect(item2.igst_amount).toBe(240.00)
    expect(item2.line_total).toBe(2240.00)
  })

  it('6. reconciles multi-item document totals and computes exact round-off', () => {
    // Line 1: Qty 3 @ 333.33 with 18% GST Intra-state -> Taxable 999.99, CGST 90.00, SGST 90.00
    const l1 = calculateLineItemTaxes({ quantity: 3, rate: 333.33, gst_rate: 18 }, 'INTRA_STATE')
    // Line 2: Qty 1 @ 500.25 with 5% GST Intra-state -> Taxable 500.25, CGST 12.51, SGST 12.51
    const l2 = calculateLineItemTaxes({ quantity: 1, rate: 500.25, gst_rate: 5 }, 'INTRA_STATE')

    const totals = calculateDocumentTotals([l1, l2], true)

    expect(totals.taxable_value).toBe(roundPaise(l1.taxable_amount + l2.taxable_amount))
    expect(totals.total_tax).toBe(roundPaise(l1.total_tax + l2.total_tax))
    expect(totals.raw_grand_total).toBe(roundPaise(totals.taxable_value + totals.total_tax))
    // grand_total is rounded to nearest whole rupee
    expect(totals.grand_total).toBe(Math.round(totals.raw_grand_total))
    expect(totals.round_off).toBe(roundPaise(totals.grand_total - totals.raw_grand_total))
  })

  it('7. converts numeric amounts to Indian English words correctly', () => {
    expect(numberToWordsINR(0)).toBe('Zero Rupees Only')
    expect(numberToWordsINR(1500)).toBe('One Thousand Five Hundred Rupees Only')
    expect(numberToWordsINR(250000)).toBe('Two Lakh Fifty Thousand Rupees Only')
    expect(numberToWordsINR(1420500.50)).toBe('Fourteen Lakh Twenty Thousand Five Hundred Rupees and Fifty Paise Only')
    expect(numberToWordsINR(10000000)).toBe('One Crore Rupees Only')
  })
})

