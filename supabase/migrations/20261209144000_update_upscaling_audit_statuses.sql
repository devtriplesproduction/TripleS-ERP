-- ==============================================================================
-- 20261209144000_update_upscaling_audit_statuses.sql
-- Standardize HR & Admin audit statuses to ('Pending', 'Verified', 'Unverified')
-- ==============================================================================

ALTER TABLE public.upscaling_items
  DROP CONSTRAINT IF EXISTS upscaling_items_hr_audit_status_check,
  DROP CONSTRAINT IF EXISTS upscaling_items_admin_audit_status_check;

UPDATE public.upscaling_items
SET
  hr_audit_status = CASE
    WHEN hr_audit_status IN ('Approved', 'Verified') THEN 'Verified'
    WHEN hr_audit_status IN ('Reviewed', 'Needs Follow-up', 'Unverified') THEN 'Unverified'
    ELSE 'Pending'
  END,
  admin_audit_status = CASE
    WHEN admin_audit_status = 'Verified' THEN 'Verified'
    WHEN admin_audit_status IN ('Needs Attention', 'Unverified') THEN 'Unverified'
    ELSE 'Pending'
  END;

ALTER TABLE public.upscaling_items
  ADD CONSTRAINT upscaling_items_hr_audit_status_check
    CHECK (hr_audit_status IN ('Pending', 'Verified', 'Unverified')),
  ADD CONSTRAINT upscaling_items_admin_audit_status_check
    CHECK (admin_audit_status IN ('Pending', 'Verified', 'Unverified'));
