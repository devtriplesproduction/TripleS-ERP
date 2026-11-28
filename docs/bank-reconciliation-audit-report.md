# Forensic Audit Report: Bank Reconciliation Functionality in Accounting

**Document ID:** AUD-ACC-BRS-2026-1123  
**Target System:** TripleS ERP — Financial & Accounting Subsystem  
**Scope:** Bank Account Management, General Ledger, Cash/Bank Accounts, Transaction Settlement, and Bank Reconciliation Controls  
**Audit Date:** November 23, 2026  
**Auditor:** Antigravity Forensic Engineering & Accounting Systems Audit  
**Classification:** Internal Compliance & Technical Architecture Audit  
**Overall System Status:** ⚠️ **CRITICAL DEFICIENCY — MODULE ABSENT**

---

## 1. Executive Summary

A comprehensive forensic and architectural audit of the **TripleS ERP Accounting Module** was executed to evaluate the capabilities, integrity, and controls surrounding **Bank Reconciliation**. 

### Key Audit Finding
> [!CAUTION]
> **Bank Reconciliation functionality is currently NON-EXISTENT in the TripleS ERP codebase.**
> While the system provides basic Bank Account registration (`bank_accounts`), General Ledger accounting (`accounting_ledger`), and Double-Entry Journal Entries (`accounting_journal_entries`), there is **no bank statement import, no reconciliation engine, no cleared vs. uncleared status tracking, and no Bank Reconciliation Statement (BRS) generation capability**.

Furthermore, forensic analysis of the live persistent accounting ledger (`scratch/accounting_store.json`) revealed a **severe unreconciled variance of ₹87,43,200.00** between the primary operational bank balance and its corresponding general ledger account.

### Summary Scorecard

| Audit Dimension | Status | Severity | Description |
| :--- | :---: | :---: | :--- |
| **Bank Reconciliation Module** | ❌ **Missing** | **CRITICAL** | No UI, no routes, no server actions, and no database tables exist for bank reconciliation. |
| **Book vs. Account Balance Sync** | ⚠️ **Drifting** | **HIGH** | ₹87.43L variance between Bank Account records and General Ledger account `1020`. |
| **Bank Statement Ingestion** | ❌ **Missing** | **HIGH** | No parser for MT940, OFX, CAMT.053, CSV, or Excel bank e-statements. |
| **Instrument Status & Float Tracking** | ⚠️ **Partial/Deficient** | **MEDIUM** | 15 floating cheques (₹9.85L) are marked "Pending" with no systematic clearing verification. |
| **Direct Balance Mutation Risk** | ⚠️ **Vulnerable** | **HIGH** | Bank balances are mutated immediately upon income/expense posting without bank confirmation. |
| **Audit Trail & Period Lock** | ⚠️ **Partial** | **MEDIUM** | Period lock (`closed_through_date`) exists for journal entries but does not guard bank account balances. |

---

## 2. Forensic Analysis of Current System Architecture

### 2.1 Codebase & Schema Inspection

Inspection of the code repository and Supabase schema files (`supabase/migrations/20261027000000_create_accounting_module.sql`, `supabase/migrations/20261121000000_accounting_audit_controls.sql`, and `lib/actions/accounting.ts`) indicates the following:

1. **Database Schema:**
   - Table `public.bank_accounts` stores static account metadata (`account_name`, `bank_name`, `account_number`, `ifsc_code`, `opening_balance`, `current_balance`).
   - Tables `accounting_income` and `accounting_expenses` have foreign keys to `bank_accounts(id)`.
   - **No tables exist** for `bank_statements`, `bank_statement_lines`, `bank_reconciliations`, or `reconciliation_matches`.

2. **UI & Navigation:**
   - In `components/accounting/AccountingNavTabs.tsx`, navigation items include:
     - `Dashboard`, `Income`, `Expenses`, `Receivables`, `Chart of Accounts`, `Journal Entries`, `Trial Balance`, `Financial Statements`, `Reports`, `Bank Accounts`, `Company Settings`.
   - **No route or menu exists** for `/accounting/bank-reconciliation`.
   - The `/accounting/bank-accounts` view (`components/accounting/BankAccountList.tsx`) only provides basic CRUD and account number masking/revealing controls.

3. **Backend Logic & Mutation Flaw:**
   - In `lib/actions/accounting.ts`:
     - Lines 1575–1578 (`createIncomeAction`):
       ```typescript
       const bankIdx = store.bankAccounts.findIndex((b) => b.id === newIncome.bank_account_id)
       if (bankIdx >= 0) {
         store.bankAccounts[bankIdx].current_balance += receivedAmount
         store.bankAccounts[bankIdx].updated_at = now
       }
       ```
     - Lines 2218–2221 (`createExpenseAction`):
       ```typescript
       const bankIdx = store.bankAccounts.findIndex((b) => b.id === newExpense.bank_account_id)
       if (bankIdx >= 0) {
         store.bankAccounts[bankIdx].current_balance -= paidAmount
         store.bankAccounts[bankIdx].updated_at = now
       }
       ```
   - **Audit Concern:** As shown above, creating an income or expense immediately increments or decrements the bank balance in ERP memory. In standard financial engineering, creating an internal expense or income entry updates the **Book Balance (General Ledger)**, whereas the **Bank Balance** must only update when corroborated by cleared bank statements or automated bank feeds.

---

## 3. Forensic Live Data Discrepancy Findings

An inspection of the active persistent accounting dataset (`scratch/accounting_store.json`) was performed to compare the **Bank Account Balances** against the **General Ledger Account Balances**:

### 3.1 Bank Balance vs. Ledger Account Balance Variance

```
+-----------------------------------+--------------------+--------------------+--------------------+
| Account Name                      | Bank Account Table | GL Ledger Account  | Variance (Drift)   |
+-----------------------------------+--------------------+--------------------+--------------------+
| HDFC Corporate Current (1020)     | ₹ 62,96,400.00     | ₹ 1,50,39,600.00   | - ₹ 87,43,200.00   |
| Office Petty Cash (1010)          | ₹ 15,73,500.00     | ₹ 35,69,500.00     | - ₹ 19,96,000.00   |
| Axis Bank Current Account (1030)  | ₹ 17,15,000.00     | ₹ 17,15,000.00     |   ₹         0.00   |
+-----------------------------------+--------------------+--------------------+--------------------+
| TOTAL LIQUID ASSET VARIANCE       | ₹ 95,84,900.00     | ₹ 2,03,24,100.00   | - ₹ 1,07,39,200.00 |
+-----------------------------------+--------------------+--------------------+--------------------+
```

#### Diagnostic Explanation of Discrepancy:
1. **Unsynchronized Journal Entries:** When manual journal entries or adjustments were posted to `1020 HDFC Bank` or `1010 Petty Cash`, they modified the `ledgerAccounts` balance, but did not adjust `bankAccounts.current_balance`, or vice-versa during initial test data seeding.
2. **Absence of Reconciliation Mechanism:** Because there is no reconciliation module, the system cannot pinpoint which specific transaction IDs, cheques, or journal entries constitute this ₹1.07 Crore net drift.

### 3.2 Floating Instruments & Unsettled Cheques
- **Cheque Transactions in System:** 62 recorded cheques.
  - **Cleared Cheques:** 47
  - **Pending / Floating Cheques:** 15
- **Risk:** Cheques marked "Pending" in income have not been reconciled against bank realization dates. If a cheque bounces or expires after 90 days (standard RBI guidelines), the system has no automated alert or reversal procedure to back out the revenue and GST entries.

---

## 4. Regulatory & Compliance Risk Matrix

Under the **Companies Act, 2013 (Section 134(5)(e) - Internal Financial Controls)**, **CARO 2020**, and **Ind AS 7 (Statement of Cash Flows)**, companies are legally required to maintain reliable financial controls and perform regular bank reconciliations.

| ID | Risk Category | Vulnerability / Threat | Inherent Risk | Residual Risk | Mitigating Control Required |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **R-01** | **Fraud & Embezzlement** | Direct manual tampering with bank balance without corresponding bank statement entries. | **CRITICAL** | **HIGH** | Strict statement-driven ledger reconciliation with immutable audit logs. |
| **R-02** | **Statutory Non-Compliance** | Inability to provide statutory auditors with a monthly Bank Reconciliation Statement (BRS). | **HIGH** | **HIGH** | Automated BRS generator reconciling Book Balance to Bank Statement Balance. |
| **R-03** | **Unrecorded Bank Charges** | Bank service fees, interest, TDS on interest, and auto-debits (ECS/NACH) go unnoticed. | **MEDIUM** | **HIGH** | Direct "Create Adjustment Entry" workflow during statement reconciliation. |
| **R-04** | **Stale Cheque Overstatement** | Unpresented cheques and uncredited deposits inflate or deflate reported liquid assets. | **HIGH** | **HIGH** | Aging schedule for outstanding cheques and deposits in transit. |
| **R-05** | **Lack of Segregation of Duties** | The same user who logs an expense can edit the bank balance or delete bank accounts. | **HIGH** | **HIGH** | Role-based permissions separating "Cashier/Bookkeeper" from "Reconciliation Approver". |

---

## 5. Target Architecture: Bank Reconciliation Module

To bring TripleS ERP into full compliance with enterprise ERP standards (SAP, Oracle NetSuite, Zoho Books), a comprehensive Bank Reconciliation subsystem must be deployed.

### 5.1 System Architecture Diagram

```mermaid
flowchart TD
    subgraph External["External Bank"]
        BS["Bank E-Statement\n(CSV, OFX, Excel)"]
    end

    subgraph TripleS_ERP["TripleS ERP Accounting Subsystem"]
        subgraph Ingestion["Statement Ingestion Engine"]
            Parser["Statement File Parser\n(Auto-detects Bank Layout)"]
            StmtTbl[("accounting_bank_statements")]
            StmtLineTbl[("accounting_bank_statement_lines")]
        end

        subgraph Engine["Reconciliation & Matching Engine"]
            RuleMatch{"3-Tier Match Rule"}
            Tier1["Tier 1: Exact UTR / Cheque No. & Amount (100% Match)"]
            Tier2["Tier 2: Exact Amount + Date within ±3 Days (Suggested Match)"]
            Tier3["Tier 3: One-to-Many / Partial Match (Manual Review)"]
        end

        subgraph Ledger["TripleS Books of Accounts"]
            GL[("accounting_ledger / journal_entries")]
            BookBal["General Ledger Book Balance"]
        end

        subgraph Output["Reconciliation Controls & Reporting"]
            BRS["Bank Reconciliation Statement (BRS)"]
            AdjEntry["Auto-Generate Adjustment Journal Entry\n(Bank Charges / Interest)"]
            LockPeriod["Reconciliation Lock\n(Approved & Locked)"]
        end
    end

    BS --> Parser
    Parser --> StmtTbl
    Parser --> StmtLineTbl
    StmtLineTbl --> RuleMatch
    GL --> RuleMatch

    RuleMatch --> Tier1
    RuleMatch --> Tier2
    RuleMatch --> Tier3

    Tier1 --> BRS
    Tier2 --> BRS
    Tier3 --> BRS

    RuleMatch -. Unmatched Bank Line .-> AdjEntry
    AdjEntry --> GL
    BRS --> LockPeriod
```

---

## 6. Target Database Schema (PostgreSQL / Supabase DDL)

The following database migration must be added to `supabase/migrations/` to implement the bank reconciliation subsystem:

```sql
-- ==============================================================================
-- Migration: 20261124000000_create_bank_reconciliation_module.sql
-- Description: Bank Statement Ingestion and Bank Reconciliation Module
-- ==============================================================================

-- 1. Bank Statements Ingestion Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_statements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    statement_name TEXT NOT NULL,
    file_name TEXT,
    file_url TEXT,
    statement_start_date DATE NOT NULL,
    statement_end_date DATE NOT NULL,
    opening_balance NUMERIC(15, 2) NOT NULL,
    closing_balance NUMERIC(15, 2) NOT NULL,
    total_deposits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    total_withdrawals NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'Uploaded' CHECK (status IN ('Uploaded', 'Partially Reconciled', 'Reconciled', 'Archived')),
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Bank Statement Transaction Lines Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_statement_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    statement_id UUID NOT NULL REFERENCES public.accounting_bank_statements(id) ON DELETE CASCADE,
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    transaction_date DATE NOT NULL,
    value_date DATE,
    description TEXT NOT NULL,
    reference_number TEXT, -- Cheque No, UTR, IMPS/NEFT Ref
    withdrawal_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    deposit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    running_balance NUMERIC(15, 2),
    is_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
    reconciled_at TIMESTAMPTZ,
    reconciled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stmt_lines_stmt_id ON public.accounting_bank_statement_lines(statement_id);
CREATE INDEX IF NOT EXISTS idx_stmt_lines_reconciled ON public.accounting_bank_statement_lines(is_reconciled);
CREATE INDEX IF NOT EXISTS idx_stmt_lines_ref ON public.accounting_bank_statement_lines(reference_number);

-- 3. Bank Reconciliation Session / Header Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_reconciliations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    statement_id UUID REFERENCES public.accounting_bank_statements(id) ON DELETE SET NULL,
    reconciliation_date DATE NOT NULL,
    statement_closing_balance NUMERIC(15, 2) NOT NULL,
    gl_book_balance NUMERIC(15, 2) NOT NULL,
    cleared_deposits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cleared_withdrawals NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    uncleared_deposits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,  -- Deposits in transit
    uncleared_withdrawals NUMERIC(15, 2) NOT NULL DEFAULT 0.00, -- Outstanding cheques
    unreconciled_difference NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'In_Progress' CHECK (status IN ('In_Progress', 'Completed', 'Approved', 'Locked')),
    notes TEXT,
    reconciled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Reconciliation Line Matches Table (Links Statement Lines to GL Ledger Transactions)
CREATE TABLE IF NOT EXISTS public.accounting_bank_reconciliation_matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_id UUID NOT NULL REFERENCES public.accounting_bank_reconciliations(id) ON DELETE CASCADE,
    statement_line_id UUID NOT NULL REFERENCES public.accounting_bank_statement_lines(id) ON DELETE RESTRICT,
    ledger_transaction_id UUID REFERENCES public.accounting_ledger(id) ON DELETE SET NULL,
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    match_type TEXT NOT NULL CHECK (match_type IN ('EXACT_AUTO', 'SUGGESTED_RULE', 'MANUAL_MATCH', 'ADJUSTMENT_ENTRY')),
    matched_amount NUMERIC(15, 2) NOT NULL,
    confidence_score NUMERIC(5, 2) DEFAULT 100.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconcil_matches_rec_id ON public.accounting_bank_reconciliation_matches(reconciliation_id);
```

---

## 7. Mathematical Formula for the BRS Engine

The automated Bank Reconciliation Statement engine must compute and enforce the standard double-entry BRS balance proof:

$$\text{Adjusted Bank Balance} = \text{Statement Ending Balance} + \text{Deposits in Transit} - \text{Outstanding Cheques}$$

$$\text{Adjusted Book Balance} = \text{GL Book Balance} + \text{Direct Bank Credits (Interest/Collections)} - \text{Direct Bank Debits (Charges/ECS)}$$

$$\text{Reconciliation Condition:} \quad \mathbf{\Delta} = \left| \text{Adjusted Bank Balance} - \text{Adjusted Book Balance} \right| = 0.00$$

If $\mathbf{\Delta} \neq 0$, the session status cannot transition to `Approved` or `Locked`.

---

## 8. Implementation Roadmap & Action Plan

To establish a complete, audit-compliant Bank Reconciliation feature in TripleS ERP, the following four-phase implementation plan is recommended:

### Phase 1: Database Foundation & Schema Setup
- [ ] Deploy migration `20261124000000_create_bank_reconciliation_module.sql`.
- [ ] Add TypeScript interfaces to `types/accounting.ts` (`BankStatement`, `BankStatementLine`, `BankReconciliationSession`, `ReconciliationMatch`).
- [ ] Perform a one-time ledger realignment to reconcile the historical ₹87,43,200.00 variance between `1020 HDFC Bank` and `bank_accounts`.

### Phase 2: Server Actions & Statement Ingestion Engine
- [ ] Create `lib/actions/accounting-reconciliation.ts`:
  - `uploadBankStatementAction(formData)` (supports CSV & Excel formats for HDFC, Axis, ICICI, SBI).
  - `getBankReconciliationSessions(bankAccountId)`.
  - `startReconciliationSession(bankAccountId, statementId)`.
  - `autoMatchTransactionsAction(reconciliationId)`.
  - `manualMatchTransactionAction(statementLineId, ledgerTransactionId)`.
  - `createBankAdjustmentEntryAction()` (auto-posts bank charges/interest to GL).
  - `approveAndLockReconciliationAction(reconciliationId)`.

### Phase 3: Frontend User Interface
- [ ] Add `/accounting/bank-reconciliation` page to `app/(erp)/accounting/bank-reconciliation/page.tsx`.
- [ ] Add "Bank Reconciliation" tab to `components/accounting/AccountingNavTabs.tsx` with a `Scale` or `CheckCheck` icon.
- [ ] Build interactive reconciliation workbench:
  - **Left Pane:** Bank Statement Transactions (with "Cleared" checkmark toggle).
  - **Right Pane:** Unreconciled General Ledger Book Transactions.
  - **Bottom Status Ribbon:** Live calculating Statement Ending Balance, Cleared Total, Outstanding Float, Difference ($\mathbf{\Delta}$).
  - **Quick Action:** "Create Adjustment Entry" modal for instant recording of bank service charges.

### Phase 4: Audit Controls & Certification
- [ ] Add downloadable PDF / Excel Bank Reconciliation Statement report export.
- [ ] Integrate with existing `closed_through_date` to prevent any retrospective edits to reconciled periods.
- [ ] Add end-to-end unit tests (`__tests__/accounting-bank-reconciliation.test.ts`) validating auto-matching, float calculations, and difference enforcement.

---

## 9. Conclusion & Auditor Sign-Off

The absence of Bank Reconciliation functionality in TripleS ERP represents a major gap in financial reporting controls and internal audit readiness. By implementing the target data models and matching engine outlined in this report, TripleS ERP will achieve full parity with enterprise accounting solutions, eliminate unmonitored financial leakage, and provide statutory compliance with CARO 2020 and Ind AS standards.

**Report Prepared By:** Antigravity Forensic Engineering  
**Classification:** Official Audit File  
**Action Required:** Immediate review by Financial Controller and Engineering Lead.
