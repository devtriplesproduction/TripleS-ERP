# TripleS ERP Accounting Module — Quotations, Invoices & Receipts Migration Guide

## 1. Overview & Architecture

This migration delivers end-to-end management for **Quotations**, **Invoices**, and **Payment Receipts** in TripleS ERP. It builds upon existing project-wise and in-house accounting foundations (`project_id`, scopes, vendors, cost centers) while strictly preserving all existing behavior and data.

### Critical Rule: No Double-Counting Revenue

In standard accrual accounting:
1. **Invoice Issued**:
   - $\text{Debit: Accounts Receivable (1040)}$
   - $\text{Credit: Service Revenue (4010)}$ (Taxable Value)
   - $\text{Credit: Output GST Payable (2021/2022/2023)}$ (CGST/SGST or IGST)
2. **Receipt Against Invoice(s)**:
   - $\text{Debit: Bank / Cash (1010 / 1020)}$ (Amount Received)
   - $\text{Debit: TDS Receivable (1050)}$ (if withheld by client u/s 194C / 194J)
   - $\text{Debit: Bank Charges (5090)}$ (if applicable)
   - $\text{Credit: Accounts Receivable (1040)}$ (Allocated invoice amount)
   - $\text{Credit: Advance from Customers (2030)}$ (Unallocated remainder, if any)
   - **Crucial**: Receipts against invoices **NEVER credit Income again**.
3. **Legacy & In-House Direct Income (No Invoice)**:
   - $\text{Debit: Bank / Cash (1010 / 1020)}$
   - $\text{Credit: Direct Income / Revenue (4010 / 4090)}$
   - Kept 100% backward-compatible and unchanged.
4. **Bank Reconciliation Statement (BRS)**:
   - When a receipt is recorded against an invoice, a companion entry in `accounting_income` tagged with `category: 'Receipt against Invoice'` and `invoice_id` is created so the BRS engine detects the bank deposit and reconciles it against uploaded bank statements without duplicating P&L revenue.

---

## 2. Database Schema & Migration

### Migration File
`supabase/migrations/20261124100000_quotations_invoices_receipts_core.sql`

### Tables Created
| Table | Description |
|---|---|
| `accounting_document_series` | Tracks Indian FY series counters per doc type (`INV-2026-27-0001`) with gap-free atomic locking |
| `accounting_quotations` | Quotations / estimates with versioning (`parent_quotation_id`), supply types, and conversion tracking |
| `accounting_quotation_items` | Line items with HSN/SAC, rates, discounts, GST rates, and calculated tax breakdowns |
| `accounting_invoices` | Tax Invoices, Proforma Invoices, Bills of Supply, snapshotting company/client details at issue time |
| `accounting_invoice_items` | Invoice line items with line-level discounts, tax splits, and totals |
| `accounting_payment_receipts` | Money receipts and GST Advance Receipt Vouchers (s.31(3)(d)) with TDS & bank charge tracking |
| `accounting_receipt_allocations`| Multi-invoice allocation ledger linking receipts to invoices |
| `accounting_payment_vouchers` | Disbursement vouchers for vendor expenses |
| `accounting_credit_notes` | Credit notes with reversing journal entry integration |

### Rollback Procedure
If rollback is required, execute the following SQL:
```sql
DROP FUNCTION IF EXISTS project_financial_summary(UUID);
DROP TRIGGER IF EXISTS trg_check_invoice_immutability ON accounting_invoices;
DROP FUNCTION IF EXISTS check_invoice_immutability();
DROP FUNCTION IF EXISTS next_accounting_document_number(accounting_document_type, DATE);

DROP TABLE IF EXISTS accounting_credit_notes CASCADE;
DROP TABLE IF EXISTS accounting_payment_vouchers CASCADE;
DROP TABLE IF EXISTS accounting_receipt_allocations CASCADE;
DROP TABLE IF EXISTS accounting_payment_receipts CASCADE;
DROP TABLE IF EXISTS accounting_invoice_items CASCADE;
DROP TABLE IF EXISTS accounting_invoices CASCADE;
DROP TABLE IF EXISTS accounting_quotation_items CASCADE;
DROP TABLE IF EXISTS accounting_quotations CASCADE;
DROP TABLE IF EXISTS accounting_document_series CASCADE;

DROP TYPE IF EXISTS supply_type CASCADE;
DROP TYPE IF EXISTS credit_note_reason CASCADE;
DROP TYPE IF EXISTS receipt_type CASCADE;
DROP TYPE IF EXISTS invoice_status CASCADE;
DROP TYPE IF EXISTS invoice_type CASCADE;
DROP TYPE IF EXISTS quotation_status CASCADE;
DROP TYPE IF EXISTS accounting_document_type CASCADE;

ALTER TABLE accounting_income DROP COLUMN IF EXISTS invoice_id;
```

---

## 3. Indian GST Calculation Engine

All GST, tax splits, and monetary rounding logic is centralized in pure module `lib/utils/gst-calculator.ts`:
- **Supply Type**:
  - `INTRA_STATE`: Place of supply matches company state $\rightarrow$ CGST (`gst_rate / 2`) + SGST (`gst_rate / 2`).
  - `INTER_STATE`: Place of supply differs $\rightarrow$ IGST (`gst_rate`).
- **Precision**: Half-up rounding per line item (`roundPaise`), with total reconciliation to the rupee via `round_off`.
- **Validation**: Strict Indian 15-character GSTIN regex validation (`validateGSTIN`) with state code prefix detection and mismatch warning.
- **Indian Numbering Words**: `numberToWordsINR(amount)` generates Indian currency in words (e.g. *"Rupees Fifty-Nine Thousand Only"*).

---

## 4. Server Actions Workflow

All document actions are exported from `lib/actions/accounting-documents.ts`:

### Quotation Lifecycle
1. `createQuotationAction`: Creates quotation draft with line items.
2. `updateQuotationStatusAction`: Moves status (`DRAFT` $\rightarrow$ `SENT` $\rightarrow$ `APPROVED` $\rightarrow$ `REJECTED`).
3. `createQuotationVersionAction`: Clones quotation into a new revision (`v2`, `v3`) with parent link.
4. `convertQuotationToInvoiceAction`: Idempotently copies quotation line items into a newly issued Tax Invoice.

### Invoice Lifecycle
1. `createInvoiceAction`: Creates an invoice draft (`DRAFT`).
2. `issueInvoiceAction`:
   - Allocates the next gap-free sequential document number (e.g. `INV-2026-27-0001`).
   - Posts a balanced double-entry GL journal carrying `project_id`.
   - Transitions status to `ISSUED`.
   - Enforces strict immutability (issued invoices cannot be deleted or arbitrarily edited).
3. `cancelInvoiceAction`: Cancels invoice and posts balanced reversing GL entries.

### Payment Receipts & Allocation
1. `recordReceiptAction`:
   - Distributes receipt amount + TDS across selected invoices.
   - Supports auto-allocating oldest outstanding invoices first.
   - Posts balanced GL entry: Dr Bank, Dr TDS, Cr AR, Cr Advance from Customers.
   - Automatically updates invoice `amount_paid`, `amount_due`, and status (`PARTIALLY_PAID` / `PAID`).
   - Creates/links companion `accounting_income` record without double-counting.

### Safe Link-Existing-Income Flow
To link historical income entries recorded before invoice module deployment:
- Call `linkIncomeToInvoiceAction(incomeId, invoiceId)`.
- Sets `accounting_income.invoice_id = invoiceId` without re-posting GL entries.

---

## 5. UI Navigation & Components

| Route | View Component | Key Features |
|---|---|---|
| `/accounting/quotations` | `QuotationsView` | Metric cards (Pipeline, Conversion rate), status tabs, revision cloning, one-click invoice conversion, PDF download, email dispatch |
| `/accounting/invoices` | `InvoicesView` | Metric cards (Invoiced, Received, Outstanding, Overdue), aging highlights, direct Record Payment action, issue draft, cancel, PDF download |
| `/accounting/receipts` | `ReceiptsView` | Collections overview, TDS tracking, multi-invoice allocation details, Advance vouchers, receipt PDF generator |
| `/accounting/receivables`| `ReceivablesView` | Invoice-driven AR aging table (Current, 1-30d, 31-60d, 60+d) with legacy manual records preserved and flagged |
| `/accounting/dashboard`  | `AccountingDashboardView` | Integrated operational widgets: Outstanding Receivables, Overdue Invoices, Quotations Pending Approval, Quote Conversion Rate |

### Modals & Builders
- `CreateQuotationModal`: Dynamic line-items, auto-complete client picker, live GST calculation.
- `CreateInvoiceModal`: Tax invoice/proforma/bill of supply selector, reverse charge toggle, remit bank account snapshot, live GSTIN/state validation.
- `RecordPaymentModal`: Multi-invoice settlement grid, "Auto-Allocate Oldest First" button, TDS & bank charge inputs, customer advance calculation.
- `IncomeModal`: Added `invoice_number` input and automatic outstanding invoice nudge banner.
- `ExpenseModal`: Added vendor `invoice_number` (bill reference) input.

---

## 6. PDF & Email Generation

- **Vector-quality PDFs**: Rendered client-side via `jspdf` in `lib/utils/accounting-pdf-generator.ts` with custom company branding, GSTIN, PAN, bank details, Indian numbering in words, and line tax breakdown.
- **Email Service**: `lib/services/accounting-email-service.ts` provides non-blocking, resilient email notification dispatch for Quotations, Invoices, and Payment Receipts with persistent audit trail logging in `email_logs`.

---

## 7. Deferred & Out-of-Scope Items

Per project scope guidelines:
- **e-Invoicing IRN (Invoice Reference Number)** and QR generation via IRP portal APIs are deferred to a dedicated GST compliance phase.
- **e-Way Bill** generation for goods movement is deferred (TripleS ERP primarily handles media, digital, and creative services).
