/**
 * GST Calculation Engine for TripleS-ERP (India GST Regime)
 *
 * Rules:
 *  - Currency: INR
 *  - Rounding: All calculations rounded per line to 2 decimal places (paise) using half-up rounding.
 *  - Intra-State Supply: CGST (gst_rate / 2) + SGST (gst_rate / 2)
 *  - Inter-State Supply: IGST (gst_rate)
 *  - Reverse Charge: Tax computed and tagged, but not added to invoice grand total payable by buyer.
 *  - Slabs supported: 0%, 5%, 12%, 18%, 28%, and custom slabs.
 */

import { SupplyType } from '@/types/accounting'

export interface GSTLineCalculationInput {
  description?: string
  hsn_sac?: string | null
  quantity: number
  unit?: string
  rate: number
  discount_rate?: number // percentage e.g. 10 for 10%
  discount_amount?: number // absolute discount in INR
  gst_rate: number // e.g. 18 for 18%
}

export interface GSTLineCalculationResult {
  quantity: number
  rate: number
  gross_amount: number
  discount_rate: number
  discount_amount: number
  taxable_amount: number
  gst_rate: number
  supply_type: SupplyType
  cgst_rate: number
  cgst_amount: number
  sgst_rate: number
  sgst_amount: number
  igst_rate: number
  igst_amount: number
  total_tax: number
  line_total: number
}

export interface GSTDocumentTotalsResult {
  subtotal: number // sum of gross_amount
  discount_total: number // sum of discount_amount
  taxable_value: number // sum of taxable_amount
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  total_tax: number
  raw_grand_total: number
  round_off: number
  grand_total: number
}

/**
 * Deterministic half-up rounding to the paise (2 decimals)
 */
export function roundPaise(amount: number): number {
  if (isNaN(amount) || !isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

/**
 * Standard Indian State Code prefix map for GSTINs
 */
export const INDIAN_STATE_GST_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
}

/**
 * Validates a 15-character Indian GSTIN format
 */
export function validateGSTIN(gstin?: string | null): { isValid: boolean; stateCode?: string; stateName?: string; error?: string } {
  if (!gstin || !gstin.trim()) {
    return { isValid: false, error: 'GSTIN is empty' }
  }

  const clean = gstin.trim().toUpperCase()
  const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/

  if (!gstinRegex.test(clean)) {
    return { isValid: false, error: 'Invalid GSTIN format (must be 15 alphanumeric characters e.g. 07AAAAA0000A1Z5)' }
  }

  const stateCode = clean.substring(0, 2)
  const stateName = INDIAN_STATE_GST_CODES[stateCode]

  if (!stateName) {
    return { isValid: false, stateCode, error: `Invalid state code '${stateCode}' in GSTIN` }
  }

  return { isValid: true, stateCode, stateName }
}

/**
 * Extracts state code digits from a state string or GSTIN (e.g. '07-Delhi' -> '07', 'Delhi' -> '07')
 */
export function extractStateCode(stateOrGstin: string): string {
  if (!stateOrGstin) return '07' // default Delhi
  const trimmed = stateOrGstin.trim().toUpperCase()

  // If starts with 2 digits followed by dash or space
  const match = trimmed.match(/^(\d{2})/)
  if (match) return match[1]

  // Lookup by state name
  for (const [code, name] of Object.entries(INDIAN_STATE_GST_CODES)) {
    if (trimmed.includes(name.toUpperCase())) {
      return code
    }
  }

  return '07'
}

/**
 * Determines whether supply is Intra-State (same state -> CGST+SGST) or Inter-State (different state -> IGST)
 */
export function determineSupplyType(placeOfSupply: string, companyState: string = '07-Delhi'): SupplyType {
  const placeCode = extractStateCode(placeOfSupply)
  const compCode = extractStateCode(companyState)
  return placeCode === compCode ? 'INTRA_STATE' : 'INTER_STATE'
}

/**
 * Calculates line-level taxes and totals
 */
export function calculateLineItemTaxes(
  item: GSTLineCalculationInput,
  supplyType: SupplyType = 'INTRA_STATE',
  isReverseCharge: boolean = false
): GSTLineCalculationResult {
  const qty = item.quantity > 0 ? item.quantity : 1
  const rate = item.rate >= 0 ? item.rate : 0
  const grossAmount = roundPaise(qty * rate)

  // Compute discount
  let discountAmount = 0
  let discountRate = 0
  if (item.discount_amount && item.discount_amount > 0) {
    discountAmount = Math.min(grossAmount, roundPaise(item.discount_amount))
    discountRate = grossAmount > 0 ? roundPaise((discountAmount / grossAmount) * 100) : 0
  } else if (item.discount_rate && item.discount_rate > 0) {
    discountRate = Math.min(100, item.discount_rate)
    discountAmount = roundPaise((grossAmount * discountRate) / 100)
  }

  const taxableAmount = roundPaise(Math.max(0, grossAmount - discountAmount))
  const gstRate = Math.max(0, item.gst_rate || 0)

  let cgstRate = 0
  let cgstAmount = 0
  let sgstRate = 0
  let sgstAmount = 0
  let igstRate = 0
  let igstAmount = 0

  if (supplyType === 'INTRA_STATE') {
    cgstRate = roundPaise(gstRate / 2)
    sgstRate = roundPaise(gstRate / 2)
    cgstAmount = roundPaise((taxableAmount * cgstRate) / 100)
    sgstAmount = roundPaise((taxableAmount * sgstRate) / 100)
  } else {
    igstRate = gstRate
    igstAmount = roundPaise((taxableAmount * igstRate) / 100)
  }

  const totalTax = roundPaise(cgstAmount + sgstAmount + igstAmount)

  // Under reverse charge, tax is payable by recipient directly, so not added to seller's line total
  const lineTotal = isReverseCharge
    ? taxableAmount
    : roundPaise(taxableAmount + totalTax)

  return {
    quantity: qty,
    rate,
    gross_amount: grossAmount,
    discount_rate: discountRate,
    discount_amount: discountAmount,
    taxable_amount: taxableAmount,
    gst_rate: gstRate,
    supply_type: supplyType,
    cgst_rate: cgstRate,
    cgst_amount: cgstAmount,
    sgst_rate: sgstRate,
    sgst_amount: sgstAmount,
    igst_rate: igstRate,
    igst_amount: igstAmount,
    total_tax: totalTax,
    line_total: lineTotal,
  }
}

/**
 * Aggregates document-level totals with paise-level reconciliation
 */
export function calculateDocumentTotals(
  items: GSTLineCalculationResult[],
  applyRoundOff: boolean = true
): GSTDocumentTotalsResult {
  let subtotal = 0
  let discountTotal = 0
  let taxableValue = 0
  let cgstAmount = 0
  let sgstAmount = 0
  let igstAmount = 0
  let totalTax = 0

  for (const item of items) {
    subtotal += item.gross_amount
    discountTotal += item.discount_amount
    taxableValue += item.taxable_amount
    cgstAmount += item.cgst_amount
    sgstAmount += item.sgst_amount
    igstAmount += item.igst_amount
    totalTax += item.total_tax
  }

  subtotal = roundPaise(subtotal)
  discountTotal = roundPaise(discountTotal)
  taxableValue = roundPaise(taxableValue)
  cgstAmount = roundPaise(cgstAmount)
  sgstAmount = roundPaise(sgstAmount)
  igstAmount = roundPaise(igstAmount)
  totalTax = roundPaise(totalTax)

  const rawGrandTotal = roundPaise(taxableValue + totalTax)
  let grandTotal = rawGrandTotal
  let roundOff = 0

  if (applyRoundOff) {
    grandTotal = Math.round(rawGrandTotal)
    roundOff = roundPaise(grandTotal - rawGrandTotal)
  }

  return {
    subtotal,
    discount_total: discountTotal,
    taxable_value: taxableValue,
    cgst_amount: cgstAmount,
    sgst_amount: sgstAmount,
    igst_amount: igstAmount,
    total_tax: totalTax,
    raw_grand_total: rawGrandTotal,
    round_off: roundOff,
    grand_total: grandTotal,
  }
}

/**
 * Converts a numeric amount to Indian English words format (e.g. 142500 -> "One Lakh Forty Two Thousand Five Hundred Rupees Only")
 */
export function numberToWordsINR(amount: number): string {
  if (isNaN(amount) || amount === 0) return 'Zero Rupees Only'

  const absolute = Math.abs(amount)
  const rupees = Math.floor(absolute)
  const paise = Math.round((absolute - rupees) * 100)

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ]
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  function convertTwoDigits(n: number): string {
    if (n === 0) return ''
    if (n < 20) return ones[n]
    const rem = n % 10
    return tens[Math.floor(n / 10)] + (rem > 0 ? ' ' + ones[rem] : '')
  }

  function convertThreeDigits(n: number): string {
    const h = Math.floor(n / 100)
    const rem = n % 100
    if (h > 0) {
      return ones[h] + ' Hundred' + (rem > 0 ? ' and ' + convertTwoDigits(rem) : '')
    }
    return convertTwoDigits(rem)
  }

  let words = ''
  let remaining = rupees

  // Crores (1,00,00,000)
  const crores = Math.floor(remaining / 10000000)
  if (crores > 0) {
    words += convertThreeDigits(crores) + ' Crore '
    remaining %= 10000000
  }

  // Lakhs (1,00,000)
  const lakhs = Math.floor(remaining / 100000)
  if (lakhs > 0) {
    words += convertTwoDigits(lakhs) + ' Lakh '
    remaining %= 100000
  }

  // Thousands (1,000)
  const thousands = Math.floor(remaining / 1000)
  if (thousands > 0) {
    words += convertTwoDigits(thousands) + ' Thousand '
    remaining %= 1000
  }

  // Hundreds & remaining
  if (remaining > 0) {
    words += convertThreeDigits(remaining) + ' '
  }

  words = words.trim() + ' Rupees'

  if (paise > 0) {
    words += ' and ' + convertTwoDigits(paise) + ' Paise'
  }

  return words + ' Only'
}

