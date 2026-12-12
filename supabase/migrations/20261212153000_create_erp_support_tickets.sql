-- ==============================================================================
-- 20261212153000_create_erp_support_tickets.sql
-- TripleS ERP — Internal ERP Ticketing System (Feature Requests & Bug Reports)
-- Completely isolated from project-scoped tickets (/my-tickets).
-- ==============================================================================

-- Readable sequential ticket code (ERP-0001, ERP-0002, ...)
CREATE SEQUENCE IF NOT EXISTS public.erp_ticket_code_seq START 1 INCREMENT 1;

CREATE OR REPLACE FUNCTION public.generate_erp_ticket_code()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN 'ERP-' || lpad(nextval('public.erp_ticket_code_seq')::text, 4, '0');
END;
$$;

-- ==============================================================================
-- TABLE: public.erp_tickets
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.erp_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_code TEXT NOT NULL UNIQUE DEFAULT public.generate_erp_ticket_code(),
    type TEXT NOT NULL CHECK (type IN ('FEATURE_REQUEST', 'BUG_REPORT')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    module_area TEXT NOT NULL DEFAULT 'Other',
    priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    severity TEXT CHECK (severity IS NULL OR severity IN ('MINOR', 'MAJOR', 'BLOCKER')),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'REJECTED')),
    approval_status TEXT NOT NULL CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'NOT_REQUIRED')),

    -- Submitter snapshot
    submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    submitter_name TEXT NOT NULL,
    submitter_department TEXT,
    submitter_role TEXT NOT NULL,

    -- Admin approval gate (for FEATURE_REQUEST)
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    approval_note TEXT,

    -- Development assignment
    assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ,

    -- Bug report structured fields
    steps_to_reproduce TEXT,
    expected_behavior TEXT,
    actual_behavior TEXT,

    -- Attachments (Supabase Storage URLs)
    attachment_urls TEXT[] NOT NULL DEFAULT '{}'::TEXT[],

    -- Resolution metadata
    resolution_note TEXT,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- TABLE: public.erp_ticket_comments
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.erp_ticket_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES public.erp_tickets(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- TABLE: public.erp_ticket_activity
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.erp_ticket_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES public.erp_tickets(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT,
    action_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_erp_tickets_type_status
    ON public.erp_tickets(type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_tickets_approval_status
    ON public.erp_tickets(approval_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_tickets_submitted_by
    ON public.erp_tickets(submitted_by, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_tickets_assigned_to
    ON public.erp_tickets(assigned_to, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_ticket_comments_ticket
    ON public.erp_ticket_comments(ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_erp_ticket_activity_ticket
    ON public.erp_ticket_activity(ticket_id, created_at DESC);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGER
-- ==============================================================================
DROP TRIGGER IF EXISTS update_erp_tickets_timestamp ON public.erp_tickets;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_updated_at_column') THEN
    CREATE TRIGGER update_erp_tickets_timestamp
        BEFORE UPDATE ON public.erp_tickets
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column();
  ELSIF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_erp_tickets_timestamp
        BEFORE UPDATE ON public.erp_tickets
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- ==============================================================================
-- HELPER FUNCTIONS FOR RLS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.is_erp_ticket_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid
      AND lower(trim(coalesce(p.role, ''))) IN ('admin', 'super admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_erp_ticket_dev_hod(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    LEFT JOIN auth.users u
      ON u.id = p.id
    LEFT JOIN public.employee_onboarding eo
      ON eo.id = p.id
      OR (eo.employee_id_number IS NOT NULL AND p.employee_id IS NOT NULL AND eo.employee_id_number = p.employee_id)
      OR (u.email IS NOT NULL AND lower(eo.email) = lower(u.email))
    WHERE p.id = uid
      AND (coalesce(eo.is_hod, false) = true OR coalesce(p.is_hod, false) = true)
      AND lower(trim(coalesce(eo.department, ''))) IN (
        'development',
        'development department',
        'developer',
        'developer department'
      )
  );
$$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ==============================================================================
ALTER TABLE public.erp_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_ticket_activity ENABLE ROW LEVEL SECURITY;

-- erp_tickets SELECT:
-- Admin, Development HOD, submitter, or assigned developer
DROP POLICY IF EXISTS erp_tickets_select_policy ON public.erp_tickets;
CREATE POLICY erp_tickets_select_policy ON public.erp_tickets
  FOR SELECT
  USING (
    submitted_by = auth.uid()
    OR assigned_to = auth.uid()
    OR public.is_erp_ticket_admin(auth.uid())
    OR public.is_erp_ticket_dev_hod(auth.uid())
  );

-- erp_tickets INSERT:
-- Any authenticated user can submit their own ticket with valid initial approval_status
DROP POLICY IF EXISTS erp_tickets_insert_policy ON public.erp_tickets;
CREATE POLICY erp_tickets_insert_policy ON public.erp_tickets
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND submitted_by = auth.uid()
    AND status = 'OPEN'
    AND (
      (type = 'FEATURE_REQUEST' AND approval_status = 'PENDING_APPROVAL')
      OR (type = 'BUG_REPORT' AND approval_status = 'NOT_REQUIRED')
    )
  );

-- erp_tickets UPDATE:
-- Admin or Development HOD (for triage/work) or assigned developer;
-- Feature Request work lock enforced strictly in application Server Actions & RLS check
DROP POLICY IF EXISTS erp_tickets_update_policy ON public.erp_tickets;
CREATE POLICY erp_tickets_update_policy ON public.erp_tickets
  FOR UPDATE
  USING (
    public.is_erp_ticket_admin(auth.uid())
    OR public.is_erp_ticket_dev_hod(auth.uid())
    OR assigned_to = auth.uid()
  )
  WITH CHECK (
    -- Non-admins cannot change approval_status
    (
      public.is_erp_ticket_admin(auth.uid())
      OR (
        approval_status IN ('APPROVED', 'NOT_REQUIRED')
        OR status IN ('OPEN', 'REJECTED')
      )
    )
  );

-- erp_ticket_comments SELECT / INSERT
DROP POLICY IF EXISTS erp_ticket_comments_select_policy ON public.erp_ticket_comments;
CREATE POLICY erp_ticket_comments_select_policy ON public.erp_ticket_comments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.erp_tickets t
      WHERE t.id = ticket_id
        AND (
          t.submitted_by = auth.uid()
          OR t.assigned_to = auth.uid()
          OR public.is_erp_ticket_admin(auth.uid())
          OR public.is_erp_ticket_dev_hod(auth.uid())
        )
    )
  );

DROP POLICY IF EXISTS erp_ticket_comments_insert_policy ON public.erp_ticket_comments;
CREATE POLICY erp_ticket_comments_insert_policy ON public.erp_ticket_comments
  FOR INSERT
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.erp_tickets t
      WHERE t.id = ticket_id
        AND (
          t.submitted_by = auth.uid()
          OR t.assigned_to = auth.uid()
          OR public.is_erp_ticket_admin(auth.uid())
          OR public.is_erp_ticket_dev_hod(auth.uid())
        )
    )
  );

-- erp_ticket_activity SELECT
DROP POLICY IF EXISTS erp_ticket_activity_select_policy ON public.erp_ticket_activity;
CREATE POLICY erp_ticket_activity_select_policy ON public.erp_ticket_activity
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.erp_tickets t
      WHERE t.id = ticket_id
        AND (
          t.submitted_by = auth.uid()
          OR t.assigned_to = auth.uid()
          OR public.is_erp_ticket_admin(auth.uid())
          OR public.is_erp_ticket_dev_hod(auth.uid())
        )
    )
  );

-- ==============================================================================
-- STORAGE BUCKET (optional screenshots)
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('erp-ticket-attachments', 'erp-ticket-attachments', true)
ON CONFLICT (id) DO NOTHING;
