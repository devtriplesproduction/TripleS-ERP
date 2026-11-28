# Payroll Real-Data Verification Audit

**Audit Date (IST):** 2026-11-28
**Mode:** Strictly Read-Only (Service Role Query Audit)

---

## Summary

- Evaluated **7** eligible employees for **November 2026** (unfinalized, divisor **25** days): UI Total Payout **₹64972.00**, Per Day Costing **₹2598.88**.
- Checked **0** finalized payroll run(s) in Supabase `payroll_runs` (**NOTE:** `Could not find the table 'public.payroll_runs' in the schema cache`) and compared **0** employee-month records against `payroll_items` snapshots.
- Audited **9** `salary_history` rows in 2026 (**2** mid-month changes) and **0** history/onboarding sync anomalies.
- Live October 2026 verification (`__tests__/october-2026-payroll-verification.test.ts`): **FAILED** headcount assertion (`expected 9, received 8` eligible employees); all **8/8** processed employees reconciled cleanly.
- Total discrepancies flagged across finalized comparisons & current-month integrity checks: **1**.

---

## Environment

- **Data Source:** Live Supabase (`sfjerymoxnolxblhelho.supabase.co`, read-only service-role queries)
- **Audit Date (IST):** 2026-11-28
- **Divisor Policy:** `actual_mon_sat` (November 2026 divisor = 25 Mon-Sat working days)
- **Employees Checked:** 8 total records in `employee_onboarding`, 7 eligible in November 2026
- **Finalized Payroll Runs in DB:** Unavailable (`Could not find the table 'public.payroll_runs' in the schema cache`)

---

## Finalized Months Comparison

No finalized payroll snapshots could be read from Supabase because the table does not exist yet (`Could not find the table 'public.payroll_runs' in the schema cache`). Migration `supabase/migrations/20261102000000_complete_payroll_system.sql` has not been applied to live Supabase.

---

## Salary Changes Found

| Employee | Previous Salary | New Salary | Effective Date | Mid-Month? | Old-Code Net | New-Code Net | Diff (New - Old) | Flags |
|---|---:|---:|---|---|---:|---:|---:|---|
| EMP-005 (Suraj) | ₹100.00 | ₹18000.00 | 2026-05-01 | No | - | - | - | None |
| EMP-005 (Suraj) | ₹18000.00 | ₹22000.00 | 2026-07-01 | No | - | - | - | None |
| EMP-001 (Prince) | ₹5000.00 | ₹15000.00 | 2026-08-01 | No | - | - | - | None |
| EMP-002 (Harishchandra) | ₹1833.33 | ₹22000.00 | 2026-08-05 | Yes | ₹0.00 | ₹0.00 | ₹0.00 | None |
| EMP-004 (Shital) | ₹100.00 | ₹18000.00 | 2026-10-01 | No | - | - | - | None |
| EMP-001 (Prince) | ₹15000.00 | ₹17000.00 | 2026-10-01 | No | - | - | - | None |
| EMP-007 (Prachi) | ₹1.00 | ₹2000.00 | 2026-10-19 | Yes | ₹666.67 | ₹666.67 | ₹0.00 | None |
| EMP-001 (Prince) | ₹17000.00 | ₹18000.00 | 2026-11-01 | No | - | - | - | None |
| EMP-002 (Harishchandra) | ₹22000.00 | ₹25000.00 | 2026-11-01 | No | - | - | - | None |

---

## Integrity Check Results

| Check (November 2026) | Result | Details |
|---|---|---|
| `earnedPay + attendanceDeduction === basePay` | **PASS** | Checked across all 7 eligible employees |
| `reconciliation.status === 'RECONCILED'` | **PASS** | Checked for `DISCREPANCY_DETECTED` or missing reconciliation |
| Net payable never exceeds `basePay - manualDeductions` | **PASS** | Verified upper bound per employee |
| Missing salary, null `joining_date`, or deactivated employees included | **PASS** | Audited employee master fields in active run |
| Total Payout & Per Day Costing match sum of per-employee results | **PASS** | Total Payout = ₹64972.00, Per Day Costing = ₹2598.88 (divisor 25) |

---

## Discrepancies

| Employee | Month | Expected | Actual | ₹ Difference | Likely Cause |
|---|---|---|---|---:|---|
| EMP-007 (Prachi) | 2026-11 | Active employee with salary & joining_date (or mid-month exit proration) | inactive_or_mid_month_exit (status=Inactive, deactivatedAt=2026-11-21, net=₹720.00) | ₹720.00 | Employee marked Inactive/offboarded during/around payroll cycle (included in draft payroll) |

---

## Risks

- **`public.payroll_runs` / `public.payroll_items` missing in live Supabase:** Production finalization cannot persist snapshots to Postgres until `supabase/migrations/20261102000000_complete_payroll_system.sql` is applied.
- Any un-synced `employee_onboarding.salary`/`basic_salary` vs `salary_history` left by prior direct profile edits will misstate employee profile views unless reconciled.
- Any `salary_history` rows with `previous_salary = 0` or NULL fall back to current `defaultSalary` for dates prior to the earliest `effective_date`.
- `__tests__/october-2026-payroll-verification.test.ts` asserts a fixed employee count (`toHaveLength(9)`), which failed against live data because live headcount evaluated for Oct 2026 is `8`.

---

## Recommended Actions

1. Apply `supabase/migrations/20261102000000_complete_payroll_system.sql` and `supabase/migrations/20261128000000_add_created_by_to_salary_history.sql` in live Supabase so finalized payroll runs and `created_by` audit trails work end-to-end.
2. Backfill or correct any flagged `salary_history` rows (`previous_salary = 0`/NULL or `employee_onboarding` sync mismatches) via an audited script before finalizing November 2026.
3. Update the hardcoded headcount expectation in `__tests__/october-2026-payroll-verification.test.ts` (or archive historical snapshot assertions) to match live employee eligibility.
