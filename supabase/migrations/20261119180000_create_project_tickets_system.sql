-- ==============================================================================
-- Migration: Create Project Tickets & Request Management System
-- Tables: project_tickets, project_ticket_comments, project_ticket_attachments, project_ticket_history
-- Sequence: project_ticket_number_seq (concurrency-safe TKT-0001 generation)
-- Realtime: project_tickets, project_ticket_comments
-- ==============================================================================

-- 1. Ensure notifications table has title, link, and metadata
ALTER TABLE public.notifications
ADD COLUMN IF NOT EXISTS title TEXT,
ADD COLUMN IF NOT EXISTS link TEXT,
ADD COLUMN IF NOT EXISTS metadata JSONB;

-- 2. Sequence for Human-Readable, Concurrency-Safe Ticket Numbers (TKT-0001)
CREATE SEQUENCE IF NOT EXISTS public.project_ticket_number_seq START 1;

-- 3. Table: project_tickets
CREATE TABLE IF NOT EXISTS public.project_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_number TEXT UNIQUE NOT NULL,
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    raised_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
    category TEXT NOT NULL CHECK (category IN (
        'Technical Support',
        'Development Request',
        'Design / UI',
        'Content Request',
        'Documentation',
        'Project Clarification',
        'Access Request',
        'General Request',
        'Other'
    )),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN (
        'OPEN',
        'ACKNOWLEDGED',
        'IN_PROGRESS',
        'ON_HOLD',
        'RESOLVED',
        'CLOSED'
    )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ
);

-- Trigger for ticket number auto-generation
CREATE OR REPLACE FUNCTION public.generate_ticket_number()
RETURNS TRIGGER AS $$
DECLARE
    next_val BIGINT;
BEGIN
    IF NEW.ticket_number IS NULL OR NEW.ticket_number = '' THEN
        next_val := nextval('public.project_ticket_number_seq');
        NEW.ticket_number := 'TKT-' || LPAD(next_val::TEXT, 4, '0');
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_generate_ticket_number ON public.project_tickets;
CREATE TRIGGER trigger_generate_ticket_number
    BEFORE INSERT ON public.project_tickets
    FOR EACH ROW
    EXECUTE FUNCTION public.generate_ticket_number();

-- Trigger for ticket updated_at
DROP TRIGGER IF EXISTS trigger_update_project_tickets_timestamp ON public.project_tickets;
CREATE TRIGGER trigger_update_project_tickets_timestamp
    BEFORE UPDATE ON public.project_tickets
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp_column();

-- 4. Table: project_ticket_comments
CREATE TABLE IF NOT EXISTS public.project_ticket_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES public.project_tickets(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trigger_update_project_ticket_comments_timestamp ON public.project_ticket_comments;
CREATE TRIGGER trigger_update_project_ticket_comments_timestamp
    BEFORE UPDATE ON public.project_ticket_comments
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp_column();

-- 5. Table: project_ticket_attachments
CREATE TABLE IF NOT EXISTS public.project_ticket_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES public.project_tickets(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES public.project_ticket_comments(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_type TEXT,
    file_size BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Table: project_ticket_history
CREATE TABLE IF NOT EXISTS public.project_ticket_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES public.project_tickets(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_project_tickets_project_id 
    ON public.project_tickets(project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_tickets_assigned_to 
    ON public.project_tickets(assigned_to, status);

CREATE INDEX IF NOT EXISTS idx_project_tickets_raised_by 
    ON public.project_tickets(raised_by, status);

CREATE INDEX IF NOT EXISTS idx_project_tickets_created_at 
    ON public.project_tickets(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_ticket_comments_ticket_created 
    ON public.project_ticket_comments(ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_project_ticket_attachments_ticket 
    ON public.project_ticket_attachments(ticket_id);

CREATE INDEX IF NOT EXISTS idx_project_ticket_history_ticket_created 
    ON public.project_ticket_history(ticket_id, created_at ASC);

-- 8. Row Level Security (RLS)
ALTER TABLE public.project_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_ticket_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_ticket_history ENABLE ROW LEVEL SECURITY;

-- Helper function to check ticket view access
CREATE OR REPLACE FUNCTION public.can_access_ticket(ticket_project_id UUID, ticket_raised_by UUID, ticket_assigned_to UUID)
RETURNS BOOLEAN AS $$
DECLARE
    cur_user_id UUID := auth.uid();
BEGIN
    IF cur_user_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Direct participants
    IF cur_user_id = ticket_raised_by OR cur_user_id = ticket_assigned_to THEN
        RETURN TRUE;
    END IF;

    -- Global Admin or HOD
    IF EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = cur_user_id AND (role = 'Admin' OR is_hod = TRUE)
    ) THEN
        RETURN TRUE;
    END IF;

    -- Project Manager
    IF EXISTS (
        SELECT 1 FROM public.projects 
        WHERE id = ticket_project_id AND project_manager_id = cur_user_id
    ) THEN
        RETURN TRUE;
    END IF;

    -- Project Member
    IF EXISTS (
        SELECT 1 FROM public.project_members 
        WHERE project_id = ticket_project_id AND user_id = cur_user_id
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- project_tickets policies
DROP POLICY IF EXISTS "Users can view project tickets they have access to" ON public.project_tickets;
CREATE POLICY "Users can view project tickets they have access to"
    ON public.project_tickets FOR SELECT
    USING (public.can_access_ticket(project_id, raised_by, assigned_to));

DROP POLICY IF EXISTS "Authorized members can create tickets" ON public.project_tickets;
CREATE POLICY "Authorized members can create tickets"
    ON public.project_tickets FOR INSERT
    WITH CHECK (
        auth.uid() = raised_by AND
        (
            EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'Admin' OR is_hod = TRUE))
            OR EXISTS (SELECT 1 FROM public.projects WHERE id = project_id AND project_manager_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.project_members WHERE project_id = project_id AND user_id = auth.uid())
        )
    );

DROP POLICY IF EXISTS "Participants and managers can update tickets" ON public.project_tickets;
CREATE POLICY "Participants and managers can update tickets"
    ON public.project_tickets FOR UPDATE
    USING (public.can_access_ticket(project_id, raised_by, assigned_to));

-- project_ticket_comments policies
DROP POLICY IF EXISTS "Users can view comments for accessible tickets" ON public.project_ticket_comments;
CREATE POLICY "Users can view comments for accessible tickets"
    ON public.project_ticket_comments FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

DROP POLICY IF EXISTS "Ticket participants can add comments" ON public.project_ticket_comments;
CREATE POLICY "Ticket participants can add comments"
    ON public.project_ticket_comments FOR INSERT
    WITH CHECK (
        auth.uid() = sender_id AND
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

-- project_ticket_attachments policies
DROP POLICY IF EXISTS "Users can view attachments for accessible tickets" ON public.project_ticket_attachments;
CREATE POLICY "Users can view attachments for accessible tickets"
    ON public.project_ticket_attachments FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

DROP POLICY IF EXISTS "Ticket participants can upload attachments" ON public.project_ticket_attachments;
CREATE POLICY "Ticket participants can upload attachments"
    ON public.project_ticket_attachments FOR INSERT
    WITH CHECK (
        auth.uid() = uploaded_by AND
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

-- project_ticket_history policies
DROP POLICY IF EXISTS "Users can view history for accessible tickets" ON public.project_ticket_history;
CREATE POLICY "Users can view history for accessible tickets"
    ON public.project_ticket_history FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

DROP POLICY IF EXISTS "System and participants can insert history" ON public.project_ticket_history;
CREATE POLICY "System and participants can insert history"
    ON public.project_ticket_history FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.project_tickets t
            WHERE t.id = ticket_id AND public.can_access_ticket(t.project_id, t.raised_by, t.assigned_to)
        )
    );

-- 9. Realtime Publication
DO $$
BEGIN
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.project_tickets;
    EXCEPTION WHEN duplicate_object THEN
        NULL;
    END;
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.project_ticket_comments;
    EXCEPTION WHEN duplicate_object THEN
        NULL;
    END;
END $$;
