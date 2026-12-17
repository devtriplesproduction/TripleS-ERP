-- ==============================================================================
-- Migration: Fix Storage Objects RLS (42501) and Session Screenshots FK (23503)
-- 1. Adds INSERT and UPDATE RLS policies on storage.objects for the 'screenshots'
--    bucket so authenticated employees (and Admin/HR) can upload and upsert
--    screenshots without hitting 42501 ("new row violates row-level security
--    policy (USING expression) for table objects").
-- 2. Adds UPDATE RLS policies on public.session_screenshots for upsert safety.
-- 3. Adds a BEFORE INSERT OR UPDATE trigger on public.session_screenshots to
--    auto-create a missing parent public.time_sessions row when a screenshot
--    arrives before or without its session row, preventing 23503
--    ("session_screenshots_session_id_fkey") while respecting
--    idx_one_active_session_per_employee.
-- ==============================================================================

-- 1. Ensure the 'screenshots' storage bucket exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('screenshots', 'screenshots', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Storage Policies on storage.objects for the 'screenshots' bucket
DO $$
BEGIN
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

DROP POLICY IF EXISTS "Employees can upload own screenshot objects" ON storage.objects;
CREATE POLICY "Employees can upload own screenshot objects"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'screenshots'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR owner = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.profiles
                WHERE profiles.id = auth.uid()
                AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
            )
        )
    );

DROP POLICY IF EXISTS "Employees can update own screenshot objects" ON storage.objects;
CREATE POLICY "Employees can update own screenshot objects"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'screenshots'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR owner = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.profiles
                WHERE profiles.id = auth.uid()
                AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
            )
        )
    )
    WITH CHECK (
        bucket_id = 'screenshots'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR owner = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.profiles
                WHERE profiles.id = auth.uid()
                AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
            )
        )
    );

-- 3. Ensure public.session_screenshots has UPDATE policies for upsert operations
ALTER TABLE public.session_screenshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Employees can update own screenshots" ON public.session_screenshots;
CREATE POLICY "Employees can update own screenshots"
    ON public.session_screenshots FOR UPDATE
    TO authenticated
    USING (auth.uid() = employee_id)
    WITH CHECK (auth.uid() = employee_id);

DROP POLICY IF EXISTS "Admin and HR can update all screenshots" ON public.session_screenshots;
CREATE POLICY "Admin and HR can update all screenshots"
    ON public.session_screenshots FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
        )
    );

-- 4. Auto-heal missing parent time_sessions rows before inserting/updating session_screenshots
CREATE OR REPLACE FUNCTION public.ensure_session_exists_for_screenshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_has_active_session BOOLEAN;
BEGIN
    IF NEW.session_id IS NULL OR NEW.employee_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.time_sessions WHERE id = NEW.session_id) THEN
        IF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.employee_id) THEN
            -- Respect idx_one_active_session_per_employee:
            -- Only mark as 'working' if the employee has no other active session;
            -- otherwise insert as 'completed' so the unique index is not violated.
            SELECT EXISTS (
                SELECT 1 FROM public.time_sessions
                WHERE employee_id = NEW.employee_id
                  AND status IN ('working', 'on_break', 'Working', 'On Break')
            ) INTO v_has_active_session;

            INSERT INTO public.time_sessions (
                id,
                employee_id,
                session_date,
                clock_in,
                clock_out,
                status,
                worked_minutes,
                active_minutes,
                suspended_seconds
            )
            VALUES (
                NEW.session_id,
                NEW.employee_id,
                COALESCE(NEW.session_date, (COALESCE(NEW.captured_at, NOW()) AT TIME ZONE 'Asia/Kolkata')::date),
                COALESCE(NEW.captured_at, NOW()),
                CASE WHEN v_has_active_session THEN COALESCE(NEW.captured_at, NOW()) ELSE NULL END,
                CASE WHEN v_has_active_session THEN 'completed' ELSE 'working' END,
                0,
                0,
                0
            )
            ON CONFLICT (id) DO NOTHING;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_session_exists_for_screenshot ON public.session_screenshots;
CREATE TRIGGER trg_ensure_session_exists_for_screenshot
    BEFORE INSERT OR UPDATE ON public.session_screenshots
    FOR EACH ROW
    EXECUTE FUNCTION public.ensure_session_exists_for_screenshot();
