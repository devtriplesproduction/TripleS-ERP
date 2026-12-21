-- ==============================================================================
-- 20261221000000_add_shooting_meeting_mode.sql
-- TripleS ERP — Expand erp_meetings.meeting_mode CHECK constraint to include SHOOTING
-- ==============================================================================

ALTER TABLE public.erp_meetings
  DROP CONSTRAINT IF EXISTS erp_meetings_meeting_mode_check;

ALTER TABLE public.erp_meetings
  ADD CONSTRAINT erp_meetings_meeting_mode_check
  CHECK (meeting_mode IN ('ONLINE', 'OFFLINE', 'SHOOTING'));
