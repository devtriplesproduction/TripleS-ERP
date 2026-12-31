-- ==============================================================================
-- Migration: 20261231000000_create_accounting_services.sql
-- Description: Persist Accounting Services & Sub-services in Supabase so edits
--              survive container restarts and redeploys.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.accounting_services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'Content' CHECK (department IN ('Content', 'Development')),
    parent_id TEXT NULL REFERENCES public.accounting_services(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_services_dept_status
    ON public.accounting_services (department, status, name);

ALTER TABLE public.accounting_services ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_services' AND policyname = 'Allow authenticated read accounting_services'
    ) THEN
        CREATE POLICY "Allow authenticated read accounting_services"
            ON public.accounting_services FOR SELECT TO authenticated USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_services' AND policyname = 'Allow authenticated insert accounting_services'
    ) THEN
        CREATE POLICY "Allow authenticated insert accounting_services"
            ON public.accounting_services FOR INSERT TO authenticated WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_services' AND policyname = 'Allow authenticated update accounting_services'
    ) THEN
        CREATE POLICY "Allow authenticated update accounting_services"
            ON public.accounting_services FOR UPDATE TO authenticated USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_services' AND policyname = 'Allow authenticated delete accounting_services'
    ) THEN
        CREATE POLICY "Allow authenticated delete accounting_services"
            ON public.accounting_services FOR DELETE TO authenticated USING (true);
    END IF;
END $$;
