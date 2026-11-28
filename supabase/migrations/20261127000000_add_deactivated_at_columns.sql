-- ==============================================================================
-- 20261127000000_add_deactivated_at_columns.sql
-- TripleS ERP — Add deactivated_at & lifecycle columns to employee_onboarding & profiles
-- Leaves existing inactive employees' deactivated_at as NULL (not offboarded this month).
-- ==============================================================================

ALTER TABLE public.employee_onboarding
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS reactivated_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_employee_onboarding_deactivated_at
  ON public.employee_onboarding(deactivated_at);

CREATE INDEX IF NOT EXISTS idx_profiles_deactivated_at
  ON public.profiles(deactivated_at);In the Rulebook, stop creating a separate policy entry when a new version is published. Keep all other logic unchanged.

1) Data model: one policy record with many versions (policyId, versionNumber, content, effectiveDate, publishedAt, status). Publishing a new version adds a version row to the same policy and sets it as current. It never creates a new policy card.
2) List: show one card per policy, displaying only the current version (title, "Published" badge, version tag like v1.1, effective and published dates, acknowledgment status).
3) Previous versions: inside the expanded card, make the existing "History" action open a version list (v1.1 current, v1.0 and so on) with version number, dates, and who published it. Clicking a version shows its read-only content, labeled "Previous version" with a "Back to current" link. Previous versions cannot be acknowledged or edited.
4) Acknowledgment: tied to a version. When a new version is published, employees see "Not Acknowledged" for the new version and must acknowledge it again. Old acknowledgments stay saved against the old version and show in History ("Acknowledged on <date>" or "Not acknowledged").
5) Edit and Delete: Edit on the current version can publish a new version (confirm "Publish as v1.2?"). Delete removes the whole policy, with a confirmation that warns it removes all versions.
6) Migration: merge the existing duplicate cards that share a title (for example the two "Sunday & Holiday Shoot Credits" entries, v1.0 and v1.1) into one policy with two versions, keeping their dates and acknowledgments. List the records it will merge and wait for my confirmation before changing data.
7) Notifications: publishing a new version sends one notification, "Updated: <policy name> (v1.1)", not a new-policy notice.
