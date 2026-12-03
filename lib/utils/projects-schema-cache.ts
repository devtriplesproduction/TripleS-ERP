/**
 * Tracks whether `public.projects` is missing the optional budget/milestone columns
 * (`allocated_budget`, `budget_currency`, `budget_breakdown`, `milestones`) in Postgres.
 *
 * When a Postgres 42703 ("column does not exist") error is observed, we suppress
 * redundant queries/RPCs referencing those columns for a short TTL so Supabase
 * activity logs are not flooded, while still recovering automatically once the
 * migration is applied.
 */

const SCHEMA_MISSING_TTL_MS = 5 * 60 * 1000 // 5 minutes

let budgetColumnsMissingUntil = 0

export function isProjectsBudgetSchemaError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false
  return (
    error.code === '42703' ||
    Boolean(error.message?.includes('allocated_budget')) ||
    Boolean(error.message?.includes('budget_currency')) ||
    Boolean(error.message?.includes('budget_breakdown')) ||
    Boolean(error.message?.includes('milestones'))
  )
}

export function markProjectsBudgetColumnsMissing(): void {
  budgetColumnsMissingUntil = Date.now() + SCHEMA_MISSING_TTL_MS
}

export function shouldSkipProjectsBudgetColumns(): boolean {
  return Date.now() < budgetColumnsMissingUntil
}

export function resetProjectsBudgetSchemaCache(): void {
  budgetColumnsMissingUntil = 0
}
