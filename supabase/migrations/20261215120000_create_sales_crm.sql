-- ==============================================================================
-- 20261215120000_create_sales_crm.sql
-- TripleS ERP — Sales CRM Module (/sales)
-- Strictly Admin-only in initial release; normalized for future role expansion.
-- ==============================================================================

-- Sequence for human-readable lead codes (LD-0001, LD-0002, ...)
CREATE SEQUENCE IF NOT EXISTS public.sales_lead_code_seq START 1 INCREMENT 1;

-- ==============================================================================
-- 1. TABLE: public.sales_leads
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.sales_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_code TEXT UNIQUE NOT NULL DEFAULT ('LD-' || LPAD(nextval('public.sales_lead_code_seq')::TEXT, 4, '0')),

    -- Core Lead Profile (8 spec fields + social/source)
    name TEXT NOT NULL,
    business_name TEXT,
    contact_no TEXT,
    contact_no_normalized TEXT,
    email TEXT,
    whatsapp_no TEXT,
    whatsapp_same_as_contact BOOLEAN NOT NULL DEFAULT FALSE,
    location TEXT NOT NULL,
    requirements TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    extra_details TEXT,
    linkedin_url TEXT,

    -- Pipeline, Ownership & Follow-up Tracking
    source TEXT NOT NULL DEFAULT 'Other' CHECK (
        source IN (
            'LinkedIn',
            'Email',
            'Phone',
            'WhatsApp',
            'Google Meet',
            'In-person Meeting',
            'X',
            'Facebook',
            'Website Form',
            'Referral',
            'Other'
        )
    ),
    status TEXT NOT NULL DEFAULT 'New' CHECK (
        status IN (
            'New',
            'Contacted',
            'Verified',
            'Meeting Done',
            'Quote Sent',
            'Negotiation',
            'Won',
            'Lost'
        )
    ),
    owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    owner_name TEXT,
    next_follow_up_date DATE,
    last_contact_date TIMESTAMPTZ,
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Quote / Deal Fields (never mix currencies)
    latest_quote_amount NUMERIC(14, 2),
    latest_quote_currency TEXT CHECK (
        latest_quote_currency IS NULL OR latest_quote_currency IN ('INR', 'USD', 'EUR')
    ),
    final_deal_value NUMERIC(14, 2),
    final_deal_currency TEXT CHECK (
        final_deal_currency IS NULL OR final_deal_currency IN ('INR', 'USD', 'EUR')
    ),

    -- Won Onboarding Checklist & Client Link
    won_contract_sent BOOLEAN NOT NULL DEFAULT FALSE,
    won_payment_details_sent BOOLEAN NOT NULL DEFAULT FALSE,
    won_first_invoice_sent BOOLEAN NOT NULL DEFAULT FALSE,
    converted_client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,

    -- Lost Closure Fields
    lost_reason TEXT CHECK (
        lost_reason IS NULL OR lost_reason IN (
            'Price too high',
            'Chose another agency',
            'No budget',
            'No reply',
            'Not a good fit',
            'Other'
        )
    ),
    lost_reason_note TEXT,

    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Enforce at least one contact method (phone or email)
    CONSTRAINT chk_sales_leads_contact_or_email CHECK (
        (contact_no IS NOT NULL AND btrim(contact_no) <> '')
        OR (email IS NOT NULL AND btrim(email) <> '')
    ),
    -- Enforce at least one requirement
    CONSTRAINT chk_sales_leads_requirements_non_empty CHECK (
        array_length(requirements, 1) >= 1
    )
);

-- Indexes for duplicate detection, pipeline filtering, and follow-up queues
CREATE INDEX IF NOT EXISTS idx_sales_leads_contact_norm ON public.sales_leads (contact_no_normalized) WHERE contact_no_normalized IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_leads_email_lower ON public.sales_leads (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_leads_status ON public.sales_leads (status);
CREATE INDEX IF NOT EXISTS idx_sales_leads_source ON public.sales_leads (source);
CREATE INDEX IF NOT EXISTS idx_sales_leads_next_follow_up ON public.sales_leads (next_follow_up_date);
CREATE INDEX IF NOT EXISTS idx_sales_leads_owner_id ON public.sales_leads (owner_id);
CREATE INDEX IF NOT EXISTS idx_sales_leads_last_activity ON public.sales_leads (last_activity_at DESC);

-- ==============================================================================
-- 2. TABLE: public.sales_lead_quotes
-- Quote & Revised Quote History — old quotes are never overwritten
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.sales_lead_quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.sales_leads(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL CHECK (version_number >= 1),
    amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR')),
    quote_link TEXT,
    file_path TEXT,
    file_name TEXT,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_sales_lead_quotes_version UNIQUE (lead_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_sales_lead_quotes_lead_id ON public.sales_lead_quotes (lead_id, version_number DESC);

-- ==============================================================================
-- 3. TABLE: public.sales_lead_activities
-- Chronological Timeline (Newest First)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.sales_lead_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.sales_leads(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL CHECK (
        activity_type IN (
            'LEAD_CREATED',
            'NOTE',
            'CALL',
            'WHATSAPP',
            'LINKEDIN',
            'EMAIL_SENT',
            'EMAIL_RECEIVED',
            'MEETING_BOOKED',
            'MEETING_NOTES',
            'QUOTE_SENT',
            'QUOTE_REVISED',
            'STATUS_CHANGE',
            'WON_CHECKLIST',
            'DUPLICATE_OVERRIDE'
        )
    ),
    title TEXT NOT NULL,
    description TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_lead_activities_lead_created ON public.sales_lead_activities (lead_id, created_at DESC);

-- ==============================================================================
-- 4. Updated-at trigger for sales_leads
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.set_sales_leads_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sales_leads_updated_at ON public.sales_leads;
CREATE TRIGGER trg_sales_leads_updated_at
    BEFORE UPDATE ON public.sales_leads
    FOR EACH ROW
    EXECUTE FUNCTION public.set_sales_leads_updated_at();

-- ==============================================================================
-- 5. Row Level Security (RLS) — Strictly Admin-only
-- ==============================================================================
ALTER TABLE public.sales_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_lead_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_lead_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access on sales_leads" ON public.sales_leads;
CREATE POLICY "Admin full access on sales_leads"
    ON public.sales_leads
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    );

DROP POLICY IF EXISTS "Admin full access on sales_lead_quotes" ON public.sales_lead_quotes;
CREATE POLICY "Admin full access on sales_lead_quotes"
    ON public.sales_lead_quotes
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    );

DROP POLICY IF EXISTS "Admin full access on sales_lead_activities" ON public.sales_lead_activities;
CREATE POLICY "Admin full access on sales_lead_activities"
    ON public.sales_lead_activities
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND lower(p.role) IN ('admin', 'super admin', 'superadmin')
        )
    );
