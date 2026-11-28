-- ==============================================================================
-- Baseline Migration: Create Profiles Table
-- Description: Creates the core profiles table linking to auth.users.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    first_name TEXT,
    last_name TEXT,
    employee_id TEXT,
    branch_id UUID,
    role TEXT DEFAULT 'Employee',
    is_hod BOOLEAN DEFAULT FALSE,
    department TEXT,
    designation TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Allow read for authenticated users
CREATE POLICY "Allow authenticated read profiles" ON public.profiles
    FOR SELECT TO authenticated USING (true);

-- Allow service_role full access
CREATE POLICY "Allow service_role full access profiles" ON public.profiles
    FOR ALL TO service_role USING (true);

-- Allow users to update own profile
CREATE POLICY "Allow users to update own profile" ON public.profiles
    FOR UPDATE TO authenticated USING (auth.uid() = id);
