-- ==============================================================================
-- Migration: Fix Row-Level Security Policies for activity_logs table
-- Enables full SELECT, INSERT, UPDATE, and DELETE policies on activity_logs for employees and administrators
-- Resolves Postgres error 42501 ("new row violates row-level security policy (USING expression) for table activity_logs") during upsert operations.
-- ==============================================================================

-- 1. Ensure Table Privileges (Grants) are in place
GRANT ALL ON TABLE public.activity_logs TO authenticated;
GRANT ALL ON TABLE public.activity_logs TO service_role;

-- 2. Ensure RLS is enabled on activity_logs
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- 3. Clean up all existing policies on activity_logs
DROP POLICY IF EXISTS "Employees can view own activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin and HR can view all activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin can view all activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Management can view all activity logs" ON public.activity_logs;

DROP POLICY IF EXISTS "Employees can insert own activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin can insert activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Employees and Admin can insert activity logs" ON public.activity_logs;

DROP POLICY IF EXISTS "Employees can update own activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin and HR can update all activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin can update all activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Management can update all activity logs" ON public.activity_logs;

DROP POLICY IF EXISTS "Admin can delete activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admin and HR can delete activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Employees can delete own activity logs" ON public.activity_logs;

-- 4. SELECT Policies
CREATE POLICY "Employees can view own activity logs"
    ON public.activity_logs FOR SELECT
    TO authenticated
    USING (auth.uid() = employee_id);

CREATE POLICY "Admin and HR can view all activity logs"
    ON public.activity_logs FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() 
            AND (
                profiles.is_hod = true
                OR LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'manager', 'hr')
            )
        )
    );

-- 5. INSERT Policy
-- Allows authenticated employees to insert their own activity logs, and admins to insert on behalf of any employee
CREATE POLICY "Employees and Admin can insert activity logs"
    ON public.activity_logs FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = employee_id
        OR EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() 
            AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
        )
    );

-- 6. UPDATE Policies (CRITICAL: Fixes Postgres error 42501 on upsert)
-- PostgREST upsert requires UPDATE permission with USING and WITH CHECK expressions
CREATE POLICY "Employees can update own activity logs"
    ON public.activity_logs FOR UPDATE
    TO authenticated
    USING (auth.uid() = employee_id)
    WITH CHECK (auth.uid() = employee_id);

CREATE POLICY "Admin and HR can update all activity logs"
    ON public.activity_logs FOR UPDATE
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

-- 7. DELETE Policies
CREATE POLICY "Admin and HR can delete activity logs"
    ON public.activity_logs FOR DELETE
    TO authenticated
    USING (
        auth.uid() = employee_id
        OR EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() 
            AND LOWER(profiles.role) IN ('admin', 'super admin', 'super_admin', 'hr')
        )
    );


-- ==============================================================================
-- 8. Ensure Profiles and Onboarding Lifecycle Columns Exist
-- Prevents missing column errors when querying profiles
-- ==============================================================================
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS deactivation_reason TEXT,
ADD COLUMN IF NOT EXISTS reactivated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS reactivated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_is_active 
ON public.profiles(is_active);

ALTER TABLE public.employee_onboarding
ADD COLUMN IF NOT EXISTS employment_status TEXT DEFAULT 'active',
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS deactivation_reason TEXT,
ADD COLUMN IF NOT EXISTS reactivated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS reactivated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_employee_onboarding_emp_status 
ON public.employee_onboarding(employment_status);
