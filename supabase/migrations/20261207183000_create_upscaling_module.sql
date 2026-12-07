-- ==============================================================================
-- 20261207183000_create_upscaling_module.sql
-- TripleS ERP — Monthly Upscaling & Learning Audit Module
-- Supports first-week (1st-7th IST) goal planning, continuous time/progress
-- tracking, time log history, and dual-tier HR & Admin auditing with strict RLS.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.upscaling_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID REFERENCES public.employee_onboarding(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    plan_year INT NOT NULL CHECK (plan_year >= 2020 AND plan_year <= 2100),
    plan_month INT NOT NULL CHECK (plan_month BETWEEN 1 AND 12),
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    description TEXT,
    resource_url TEXT,
    estimated_hours NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (estimated_hours >= 0),
    time_spent_minutes INT NOT NULL DEFAULT 0 CHECK (time_spent_minutes >= 0),
    progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    status TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'In Progress', 'Completed', 'Carried Forward')),
    learning_notes TEXT,
    completed_at TIMESTAMPTZ,

    -- HR Audit Fields
    hr_audit_status TEXT NOT NULL DEFAULT 'Pending' CHECK (hr_audit_status IN ('Pending', 'Reviewed', 'Approved', 'Needs Follow-up')),
    hr_audit_note TEXT,
    hr_audited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    hr_audited_at TIMESTAMPTZ,

    -- Admin Audit Fields
    admin_audit_status TEXT NOT NULL DEFAULT 'Pending' CHECK (admin_audit_status IN ('Pending', 'Verified', 'Needs Attention')),
    admin_audit_note TEXT,
    admin_audited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    admin_audited_at TIMESTAMPTZ,

    added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    added_by_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.upscaling_time_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.upscaling_items(id) ON DELETE CASCADE,
    employee_id UUID REFERENCES public.employee_onboarding(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    logged_minutes INT NOT NULL CHECK (logged_minutes > 0),
    note TEXT,
    logged_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_upscaling_items_user_period
    ON public.upscaling_items(user_id, plan_year, plan_month);

CREATE INDEX IF NOT EXISTS idx_upscaling_items_emp_period
    ON public.upscaling_items(employee_id, plan_year, plan_month);

CREATE INDEX IF NOT EXISTS idx_upscaling_items_period_status
    ON public.upscaling_items(plan_year, plan_month, status);

CREATE INDEX IF NOT EXISTS idx_upscaling_time_logs_item
    ON public.upscaling_time_logs(item_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_upscaling_time_logs_user
    ON public.upscaling_time_logs(user_id, logged_date DESC);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGER
-- ==============================================================================
DROP TRIGGER IF EXISTS update_upscaling_items_timestamp ON public.upscaling_items;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_updated_at_column') THEN
    CREATE TRIGGER update_upscaling_items_timestamp
        BEFORE UPDATE ON public.upscaling_items
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column();
  ELSIF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_upscaling_items_timestamp
        BEFORE UPDATE ON public.upscaling_items
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Employee / Manager: strictly own rows (user_id = auth.uid())
-- HR: own rows + Employee/Manager rows (never Admin rows)
-- Admin / Super Admin: all rows including HR
-- ==============================================================================
ALTER TABLE public.upscaling_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upscaling_time_logs ENABLE ROW LEVEL SECURITY;

-- upscaling_items SELECT
DROP POLICY IF EXISTS "upscaling_items_select_policy" ON public.upscaling_items;
CREATE POLICY "upscaling_items_select_policy"
    ON public.upscaling_items
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

-- upscaling_items INSERT
DROP POLICY IF EXISTS "upscaling_items_insert_policy" ON public.upscaling_items;
CREATE POLICY "upscaling_items_insert_policy"
    ON public.upscaling_items
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (user_id = auth.uid() AND added_by = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND added_by = auth.uid()
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

-- upscaling_items UPDATE
DROP POLICY IF EXISTS "upscaling_items_update_policy" ON public.upscaling_items;
CREATE POLICY "upscaling_items_update_policy"
    ON public.upscaling_items
    FOR UPDATE
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    )
    WITH CHECK (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

-- upscaling_items DELETE
DROP POLICY IF EXISTS "upscaling_items_delete_policy" ON public.upscaling_items;
CREATE POLICY "upscaling_items_delete_policy"
    ON public.upscaling_items
    FOR DELETE
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

-- upscaling_time_logs SELECT
DROP POLICY IF EXISTS "upscaling_time_logs_select_policy" ON public.upscaling_time_logs;
CREATE POLICY "upscaling_time_logs_select_policy"
    ON public.upscaling_time_logs
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_time_logs.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

-- upscaling_time_logs INSERT
DROP POLICY IF EXISTS "upscaling_time_logs_insert_policy" ON public.upscaling_time_logs;
CREATE POLICY "upscaling_time_logs_insert_policy"
    ON public.upscaling_time_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_time_logs.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );
