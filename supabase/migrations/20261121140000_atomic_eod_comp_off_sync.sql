-- ==============================================================================
-- Migration: Atomic EOD Comp-Off Ledger Synchronization Trigger
-- Description: Ensures 100% transactional consistency between eod_reports
--              approval/rejection and comp_off_ledger credits.
-- ==============================================================================

-- 1. Ensure unique constraint exists on comp_off_ledger for CREDIT transactions
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_off_ledger_unique_credit 
  ON public.comp_off_ledger(reference_id, transaction_type) 
  WHERE transaction_type = 'CREDIT' AND reference_id IS NOT NULL;

-- 2. Function to automatically sync comp-off credit when an EOD is approved/rejected/updated
CREATE OR REPLACE FUNCTION sync_eod_compoff_trigger_fn()
RETURNS TRIGGER AS $$
DECLARE
  v_onboarding_id UUID;
  v_worked_minutes INT;
  v_comp_off_minutes INT := 0;
  v_credit_hours NUMERIC;
  v_is_sunday BOOLEAN;
  v_is_holiday BOOLEAN;
  v_is_leave BOOLEAN;
BEGIN
  -- If status is Rejected, delete any credit that was previously generated for this EOD
  IF NEW.status = 'Rejected' THEN
    DELETE FROM public.comp_off_ledger
    WHERE reference_id = NEW.id AND transaction_type = 'CREDIT';
    RETURN NEW;
  END IF;

  -- Only process Approved EODs
  IF NEW.status = 'Approved' THEN
    -- Resolve employee_onboarding ID from employee_id (which may be profiles.id or onboarding.id)
    SELECT id INTO v_onboarding_id 
    FROM public.employee_onboarding 
    WHERE id = NEW.employee_id;

    IF v_onboarding_id IS NULL THEN
      SELECT ob.id INTO v_onboarding_id
      FROM public.profiles p
      JOIN public.employee_onboarding ob ON ob.employee_id_number = p.employee_id
      WHERE p.id = NEW.employee_id;
    END IF;

    -- If onboarding record cannot be resolved, exit cleanly
    IF v_onboarding_id IS NULL THEN
      RETURN NEW;
    END IF;

    -- Calculate worked minutes from office_hours (e.g. 8.166667 -> 490 min)
    v_worked_minutes := ROUND(COALESCE(NEW.office_hours, 0) * 60);

    -- Check if Sunday (0 = Sunday in PostgreSQL EXTRACT DOW)
    v_is_sunday := (EXTRACT(DOW FROM NEW.report_date) = 0);

    -- Check if paid holiday
    SELECT EXISTS (
      SELECT 1 FROM public.holidays 
      WHERE date = NEW.report_date AND holiday_type = 'PAID'
    ) INTO v_is_holiday;

    -- Check if approved full-day leave
    SELECT EXISTS (
      SELECT 1 FROM public.leave_requests
      WHERE (employee_id = v_onboarding_id OR employee_id = NEW.employee_id)
        AND start_date <= NEW.report_date
        AND end_date >= NEW.report_date
        AND status IN ('Approved', 'Approved HR')
        AND COALESCE(is_half_day, false) = false
    ) INTO v_is_leave;

    -- Determine eligible comp-off minutes
    IF v_is_sunday OR v_is_holiday OR v_is_leave THEN
      v_comp_off_minutes := v_worked_minutes;
    ELSE
      -- Normal working day: credits only minutes exceeding 8 hours (480 minutes)
      v_comp_off_minutes := GREATEST(0, v_worked_minutes - 480);
    END IF;

    IF v_comp_off_minutes > 0 THEN
      v_credit_hours := ROUND((v_comp_off_minutes::numeric / 60.0), 2);

      -- Atomically insert or update credit in comp_off_ledger
      INSERT INTO public.comp_off_ledger (
        employee_id,
        transaction_type,
        hours,
        reference_id,
        created_at
      ) VALUES (
        v_onboarding_id,
        'CREDIT',
        v_credit_hours,
        NEW.id,
        COALESCE(NEW.approved_at, NOW())
      )
      ON CONFLICT (reference_id, transaction_type) WHERE transaction_type = 'CREDIT' AND reference_id IS NOT NULL
      DO UPDATE SET
        hours = EXCLUDED.hours,
        employee_id = EXCLUDED.employee_id;
    ELSE
      -- If office_hours was modified down to <= 8h, remove any existing credit
      DELETE FROM public.comp_off_ledger
      WHERE reference_id = NEW.id AND transaction_type = 'CREDIT';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Bind trigger to eod_reports table
DROP TRIGGER IF EXISTS trg_eod_comp_off_sync ON public.eod_reports;
CREATE TRIGGER trg_eod_comp_off_sync
  AFTER INSERT OR UPDATE OF status, office_hours, report_date
  ON public.eod_reports
  FOR EACH ROW
  EXECUTE FUNCTION sync_eod_compoff_trigger_fn();

-- 4. Delete cleanup trigger if an EOD is deleted
CREATE OR REPLACE FUNCTION cleanup_eod_compoff_trigger_fn()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM public.comp_off_ledger
  WHERE reference_id = OLD.id AND transaction_type = 'CREDIT';
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_eod_comp_off_delete ON public.eod_reports;
CREATE TRIGGER trg_eod_comp_off_delete
  AFTER DELETE
  ON public.eod_reports
  FOR EACH ROW
  EXECUTE FUNCTION cleanup_eod_compoff_trigger_fn();
